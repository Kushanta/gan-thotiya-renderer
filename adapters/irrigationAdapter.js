/**
 * Source 01 Adapter — Department of Irrigation, Sri Lanka
 * Sources:
 *  - Live Daily Reservoir Storage & Spill CSVs (published for slirrigation.maps.arcgis.com)
 *  - Scheme_Data_2 ArcGIS REST FeatureServer (Layers 1=Spill, 2=Sluice, 3=Coords, 4=Pooling Tanks, 10=Reservoir Specs)
 */

const { fetchWithRetry } = require('../utils/httpClient');
const {
  normalizeDistrict,
  getProvinceForDistrict,
  canonicalReservoirKey,
  parseNum,
  round2,
  cusecsToCumecs,
  acftToMcm,
  ftToMeters,
  parseCsvText,
  sanitizeText,
  classifyFreshness
} = require('../utils/hydroUtils');
const { RESERVOIR_I18N_CATALOG } = require('./trilingualCatalog');

const SHEET_PUB_BASE = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTcSGhi9RESl7CMCl1TQnrKe07Gx5Q696YiSB9jneIHqIP9lifpqSErgI3D5k9KtQXSdW5JpycIIr5e/pub';
const GIDS = {
  MAJOR_DAILY: '1212294664',
  MEDIUM_DAILY: '562386515',
  MEDIUM_WITH_COORDS: '698704031',
  MEDIUM_SHEET3: '1461987010',
  MAJOR_MAHA_HIST: '673998835',
  MEDIUM_MAHA_HIST: '155979206'
};

const SCHEME_FS_BASE = 'https://services3.arcgis.com/J7ZFXmR8rSmQ3FGf/arcgis/rest/services/Scheme_Data_2/FeatureServer';
const IRRIGATION_PAGE_URL = 'https://www.irrigation.gov.lk/web/index.php?Itemid=201&id=84&lang=en&option=com_content&view=article';

function parseColomboSheetDate(dateToken, fallbackReportDateStr) {
  const yearMatch = String(fallbackReportDateStr || '').match(/\b(20\d{2})\b/);
  const defaultYear = yearMatch ? Number(yearMatch[1]) : new Date().getUTCFullYear();
  const s = String(dateToken || '').trim();
  if (!s || s === '#REF!' || s === '-') {
    if (fallbackReportDateStr) {
      const m = fallbackReportDateStr.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}T09:00:00+05:30`;
    }
    return null;
  }

  // MM/DD/YYYY
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    return `${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}T09:00:00+05:30`;
  }

  // "15-Dec" or "15-Dec-2026"
  const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const dMon = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})(?:[-\s](\d{4}))?$/);
  if (dMon && months[dMon[2].toLowerCase()]) {
    const yr = dMon[3] || defaultYear;
    return `${yr}-${months[dMon[2].toLowerCase()]}-${dMon[1].padStart(2, '0')}T09:00:00+05:30`;
  }
  return null;
}

/**
 * Parse official Irrigation Department REMARKS notation such as:
 *  - GO=5431(36"@4,24"@4) -> gated spill openings (4 gates @ 36", 4 gates @ 24")
 *  - Spill=1077(12"@2)    -> 2 gates @ 12"
 *  - Spill=877(11")       -> ungated spill overflow 11", 877 cusec
 *  - SD=(0''@2)           -> sluice closed (2 sluice gates at 0")
 */
function parseSpillRemarks(remarksRaw, spillingRaw, totalGatesFromArcGis = null) {
  const remarks = sanitizeText(remarksRaw || '', 260);
  const spillFlag = String(spillingRaw || '').trim().toLowerCase();
  const isSpilling = spillFlag === 'yes' || spillFlag.startsWith('yes') || /\d/.test(spillFlag);

  const gates = [];
  let openGates = null;
  let closedGates = null;
  let ungatedSpilling = false;
  let ungatedDepthInches = null;
  let parsedSpillCusecs = null;

  // Match GO=<cusecs>(36"@4, 24"@4) or Spill=<cusecs>(12"@2)
  const goBlockMatch = remarks.match(/\b(?:GO|Gate\s*Open(?:ing)?)\s*=\s*([0-9.]+)?\s*\(([^)]+)\)/i);
  const spillAtMatch = remarks.match(/\bSpill(?:ing)?\s*=\s*([0-9.]+)?\s*\(([^)]+)\)/i);

  const gateClause = goBlockMatch ? goBlockMatch[2] : (spillAtMatch && spillAtMatch[2].includes('@') ? spillAtMatch[2] : null);
  if (goBlockMatch && goBlockMatch[1]) parsedSpillCusecs = parseNum(goBlockMatch[1]);
  else if (spillAtMatch && spillAtMatch[1]) parsedSpillCusecs = parseNum(spillAtMatch[1]);

  if (gateClause) {
    // Parse segments like 36"@4 or 1.5'@2 or 12''@2
    const segs = gateClause.split(/[,;]+/);
    let gateIdx = 1;
    let totalOpen = 0;
    for (const seg of segs) {
      const m = seg.match(/([0-9.]+)\s*(''|["']|ft)?\s*@\s*(\d+)/i);
      if (m) {
        const val = parseFloat(m[1]);
        const isFeet = m[2] === "'";
        const count = parseInt(m[3], 10);
        const openingInches = isFeet ? round2(val * 12) : val;
        const openingFeet = isFeet ? val : round2(val / 12);
        for (let i = 0; i < count; i++) {
          gates.push({
            gateNo: gateIdx++,
            status: openingInches > 0 ? 'Open' : 'Closed',
            openingInches,
            openingFeet,
            openingRaw: isFeet ? `${val}'` : `${val}"`
          });
          if (openingInches > 0) totalOpen++;
        }
      }
    }
    if (gates.length > 0) {
      openGates = totalOpen;
      if (totalGatesFromArcGis && totalGatesFromArcGis >= totalOpen) {
        closedGates = totalGatesFromArcGis - totalOpen;
      }
    }
  } else if (spillAtMatch && !spillAtMatch[2].includes('@')) {
    // e.g. Spill=877(11") -> ungated overflow over crest
    const hm = spillAtMatch[2].match(/([0-9.]+)\s*(?:''|"|'|ft|cm)?/i);
    if (hm) {
      ungatedDepthInches = parseFloat(hm[1]);
      ungatedSpilling = isSpilling;
    }
  } else {
    const simpleSpill = remarks.match(/\bSpill(?:ing)?\s*=?\s*([0-9.]+)\s*(?:''|"|inch)/i);
    if (simpleSpill) {
      ungatedDepthInches = parseFloat(simpleSpill[1]);
      ungatedSpilling = true;
    } else if (isSpilling) {
      ungatedSpilling = true;
    }
  }

  let spillwayStatus = 'Not Spilling';
  if (openGates && openGates > 0) spillwayStatus = `Spill Gates Open (${openGates})`;
  else if (ungatedSpilling) spillwayStatus = ungatedDepthInches !== null ? `Ungated Spilling (${ungatedDepthInches}")` : 'Spilling Reported';
  else if (isSpilling) spillwayStatus = 'Spilling';

  const sluiceMatch = remarks.match(/(?:SD|LBMC|RBMC|LB|RB)\s*=[^;\n]*/i);

  return {
    totalGates: totalGatesFromArcGis || null,
    openGates,
    closedGates,
    gates,
    ungatedSpilling,
    ungatedDepthInches,
    isSpilling,
    spillwayStatus,
    parsedSpillCusecs,
    sluiceNotes: sluiceMatch ? sluiceMatch[0].trim() : null,
    rawRemarks: remarks || null,
    detailsUnavailableReason: (isSpilling && gates.length === 0 && !ungatedSpilling)
      ? 'Individual gate opening breakdown not published in official Irrigation CSV'
      : (!totalGatesFromArcGis && gates.length === 0 ? 'Spill gate count and individual openings not published for this structure' : null)
  };
}

function findHeaderIndex(rows) {
  for (let i = 0; i < Math.min(12, rows.length); i++) {
    const line = rows[i].map(c => c.toUpperCase());
    if (line.includes('RESERVOIR') && (line.includes('NO') || line.includes('RANGE'))) {
      return i;
    }
  }
  return -1;
}

function buildColMap(headerRow) {
  const map = {};
  headerRow.forEach((col, idx) => {
    const norm = col.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!(norm in map)) map[norm] = idx;
  });
  return map;
}

function getCol(row, colMap, candidates) {
  for (const c of candidates) {
    if (c in colMap && row[colMap[c]] !== undefined) return row[colMap[c]];
  }
  return null;
}

async function fetchCsvSheet(gid) {
  const url = `${SHEET_PUB_BASE}?gid=${gid}&single=true&output=csv`;
  const res = await fetchWithRetry(url, { retries: 2, timeoutMs: 25000 });
  return parseCsvText(res.text);
}

function parseDailyCsvRows(rows, defaultCategory, sourceName) {
  const hdrIdx = findHeaderIndex(rows);
  if (hdrIdx < 0) return [];
  const reportDateHint = rows.slice(0, hdrIdx).flat().find(c => /\d{1,2}\/\d{1,2}\/20\d{2}|\d{1,2}-[A-Za-z]{3}-20\d{2}/.test(c)) || '';
  const colMap = buildColMap(rows[hdrIdx]);
  const out = [];

  for (let i = hdrIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    const name = sanitizeText(getCol(row, colMap, ['reservoir']), 120);
    if (!name || /^(total|sub\s*total|note|no)$/i.test(name)) continue;

    const rangeRaw = sanitizeText(getCol(row, colMap, ['range']), 80);
    const distRaw = sanitizeText(getCol(row, colMap, ['district']), 80);
    const divisionRaw = sanitizeText(getCol(row, colMap, ['division']), 80);
    const district = normalizeDistrict(distRaw, rangeRaw) || normalizeDistrict(rangeRaw, divisionRaw);
    const province = district ? getProvinceForDistrict(district) : null;

    const lat = parseNum(getCol(row, colMap, ['latitude']));
    const lng = parseNum(getCol(row, colMap, ['longitude']));

    const fsdFt = parseNum(getCol(row, colMap, ['fsd_ft']));
    const grossCapAcft = parseNum(getCol(row, colMap, ['gross_capacity_acft']));
    const deadAcft = parseNum(getCol(row, colMap, ['dead_storage_acft']));
    const activeCapAcft = parseNum(getCol(row, colMap, ['active_storage_acft'])) ??
      (grossCapAcft !== null && deadAcft !== null ? Math.max(0, grossCapAcft - deadAcft) : null);

    const depthFt = parseNum(getCol(row, colMap, ['water_depth_ft']));
    const grossStorageAcft = parseNum(getCol(row, colMap, ['gross_storage_acft']));
    const effectiveStorageAcft = parseNum(getCol(row, colMap, ['effective_storage_acft']));
    const reportedPct = parseNum(getCol(row, colMap, ['effective_storage_per', 'effective_storage']));

    // Compute storage % strictly from compatible official capacities when not explicitly given or to cross-check
    let storagePct = reportedPct;
    let percentageBasis = 'effective_capacity';
    if (storagePct === null && effectiveStorageAcft !== null && activeCapAcft && activeCapAcft > 0) {
      storagePct = round2((effectiveStorageAcft / activeCapAcft) * 100);
    } else if (storagePct === null && grossStorageAcft !== null && grossCapAcft && grossCapAcft > 0) {
      storagePct = round2((grossStorageAcft / grossCapAcft) * 100);
      percentageBasis = 'gross_capacity';
    }

    const rainMm = parseNum(getCol(row, colMap, ['rain_fall_preceding_day_mm', 'rainfall_preceding_day_mm']));
    const spillingRaw = getCol(row, colMap, ['spilling']);
    const remarksRaw = getCol(row, colMap, ['remarks']);
    const dsImpact = sanitizeText(getCol(row, colMap, ['ds_impact']), 120) || null;
    const sluiceCusec = parseNum(getCol(row, colMap, ['total_sluice_discharge_cusec']));
    const spillCusecCol = parseNum(getCol(row, colMap, ['spilling_cusec']));
    const diversionCusec = parseNum(getCol(row, colMap, ['diversion_cusec']));
    const dateToken = getCol(row, colMap, ['date']);
    const readingIso = parseColomboSheetDate(dateToken, reportDateHint);

    const parsedSpill = parseSpillRemarks(remarksRaw, spillingRaw, null);
    const spillCusec = spillCusecCol !== null ? spillCusecCol : parsedSpill.parsedSpillCusecs;

    const catalogOverride = RESERVOIR_I18N_CATALOG[canonicalReservoirKey(name)] || {};
    const category = catalogOverride.category || defaultCategory;

    out.push({
      canonicalKey: canonicalReservoirKey(name),
      rawName: name,
      category,
      district: district || catalogOverride.district || null,
      province: province || (catalogOverride.district ? getProvinceForDistrict(catalogOverride.district) : null),
      range: rangeRaw || null,
      division: divisionRaw || null,
      basin: catalogOverride.basin || null,
      authority: catalogOverride.authority || 'Department of Irrigation',
      coords: (lat && lng && lat > 5 && lat < 10 && lng > 79 && lng < 82)
        ? { lat, lng }
        : (catalogOverride.lat ? { lat: catalogOverride.lat, lng: catalogOverride.lng } : null),
      engineering: {
        fsdFt,
        grossCapAcft,
        grossCapMcm: acftToMcm(grossCapAcft),
        deadAcft,
        deadMcm: acftToMcm(deadAcft),
        liveAcft: activeCapAcft,
        liveMcm: acftToMcm(activeCapAcft)
      },
      reading: {
        sourceId: 'irrigation_daily_csv',
        sourceName,
        rawValue: depthFt !== null ? String(depthFt) : (grossStorageAcft !== null ? String(grossStorageAcft) : null),
        rawUnit: depthFt !== null ? 'ft (Water Depth)' : 'Acft',
        waterDepthFt: depthFt,
        waterDepthM: ftToMeters(depthFt),
        levelMsl: null,
        grossStorageAcft,
        grossStorageMcm: acftToMcm(grossStorageAcft),
        effectiveStorageAcft,
        effectiveStorageMcm: acftToMcm(effectiveStorageAcft),
        storagePercent: storagePct,
        percentageBasis,
        rainfall24hMm: rainMm,
        dsImpact,
        publicationDate: dateToken || reportDateHint || null,
        readingTimestamp: readingIso,
        retrievalTimestamp: new Date().toISOString(),
        classification: classifyFreshness({ readingIso, isDailySource: true, sourceAvailable: true, maxAgeHours: 48 }),
        verificationStatus: 'VERIFIED'
      },
      spillGate: parsedSpill,
      discharge: {
        sourceId: 'irrigation_daily_csv',
        spillDischargeCusecs: spillCusec,
        spillDischargeCumecs: cusecsToCumecs(spillCusec),
        sluiceDischargeCusecs: sluiceCusec,
        sluiceDischargeCumecs: cusecsToCumecs(sluiceCusec),
        diversionCusecs: diversionCusec,
        diversionCumecs: cusecsToCumecs(diversionCusec),
        downstreamDischargeCumecs: null,
        downstreamDischargeCusecs: null,
        totalDischargeCumecs: null,
        originalUnit: 'Cusec (ft³/s)',
        reportedAt: readingIso
      }
    });
  }
  return out;
}

async function fetchArcGisAllFeatures(layerId, maxPages = 5) {
  const all = [];
  for (let page = 0; page < maxPages; page++) {
    const offset = page * 1000;
    const url = `${SCHEME_FS_BASE}/${layerId}/query?where=1%3D1&outFields=*&outSR=4326&resultOffset=${offset}&resultRecordCount=1000&f=json`;
    const res = await fetchWithRetry(url, { retries: 1, timeoutMs: 25000 });
    const data = JSON.parse(res.text);
    const feats = data.features || [];
    all.push(...feats);
    if (!data.exceededTransferLimit || feats.length < 1000) break;
  }
  return all;
}

async function fetchIrrigationLiveDaily() {
  const [majorRows, mediumRows, mediumCoordsRows] = await Promise.allSettled([
    fetchCsvSheet(GIDS.MAJOR_DAILY),
    fetchCsvSheet(GIDS.MEDIUM_DAILY),
    fetchCsvSheet(GIDS.MEDIUM_WITH_COORDS)
  ]);

  const records = [];
  const errors = [];

  if (majorRows.status === 'fulfilled') {
    records.push(...parseDailyCsvRows(majorRows.value, 'major', 'Dept. of Irrigation — Major Reservoirs Daily Report'));
  } else {
    errors.push(`Major CSV: ${majorRows.reason.message}`);
  }

  // Merge Medium + MediumWithCoords (prefer coordinates from MediumWithCoords, keep all unique)
  const medByKey = new Map();
  if (mediumRows.status === 'fulfilled') {
    for (const r of parseDailyCsvRows(mediumRows.value, 'medium', 'Dept. of Irrigation — Medium Reservoirs Daily Report')) {
      medByKey.set(r.canonicalKey, r);
    }
  } else {
    errors.push(`Medium CSV: ${mediumRows.reason.message}`);
  }
  if (mediumCoordsRows.status === 'fulfilled') {
    for (const r of parseDailyCsvRows(mediumCoordsRows.value, 'medium', 'Dept. of Irrigation — Medium Reservoirs Daily Report')) {
      const prev = medByKey.get(r.canonicalKey);
      if (prev) {
        if (!prev.coords && r.coords) prev.coords = r.coords;
        if (!prev.district && r.district) {
          prev.district = r.district;
          prev.province = r.province;
        }
      } else {
        medByKey.set(r.canonicalKey, r);
      }
    }
  }
  records.push(...medByKey.values());

  if (records.length === 0 && errors.length > 0) {
    throw new Error(`Irrigation CSVs failed: ${errors.join('; ')}`);
  }

  return {
    sourceUrl: IRRIGATION_PAGE_URL,
    records,
    errors,
    retrievedAt: new Date().toISOString()
  };
}

async function fetchIrrigationEngineeringRegistry() {
  const settled = await Promise.allSettled([
    fetchArcGisAllFeatures(10),
    fetchArcGisAllFeatures(3),
    fetchArcGisAllFeatures(1),
    fetchArcGisAllFeatures(2),
    fetchArcGisAllFeatures(4)
  ]);
  const [resFeatures, coordFeatures, spillFeatures, sluiceFeatures, poolingFeatures] = settled;
  if (settled.every(r => r.status === 'rejected')) {
    throw new Error(`All Scheme_Data_2 queries failed: ${settled[0].reason.message}`);
  }

  const coordsByTankCode = new Map();
  if (coordFeatures.status === 'fulfilled') {
    for (const f of coordFeatures.value) {
      const a = f.attributes || {};
      const lat = parseNum(a.Latitude) ?? (f.geometry && f.geometry.y);
      const lng = parseNum(a.Longitude) ?? (f.geometry && f.geometry.x);
      if (a.Tank_Code && lat && lng) coordsByTankCode.set(a.Tank_Code, { lat, lng });
      if (a.Res_Name && lat && lng) coordsByTankCode.set(canonicalReservoirKey(a.Res_Name), { lat, lng });
    }
  }

  const spillsByKey = new Map();
  if (spillFeatures.status === 'fulfilled') {
    for (const f of spillFeatures.value) {
      const a = f.attributes || {};
      const k = a.Tank_Code || canonicalReservoirKey(a.Res_Name);
      if (!k) continue;
      if (!spillsByKey.has(k)) spillsByKey.set(k, []);
      spillsByKey.get(k).push({
        location: sanitizeText(a.Location, 40),
        spillType: sanitizeText(a.Spill_Type, 40),
        spillLengthM: parseNum(a.Spill_Length_m),
        noOfGates: parseNum(a.No_of_Gates),
        typeOfGate: sanitizeText(a.Type_of_Gate, 40),
        sizeOfGateM: sanitizeText(a.Size_of_Gate_m__W_x_H_, 40),
        crestLevelMsl: parseNum(a.Spill_Crest_Level_mMSL)
      });
    }
  }

  const sluicesByKey = new Map();
  if (sluiceFeatures.status === 'fulfilled') {
    for (const f of sluiceFeatures.value) {
      const a = f.attributes || {};
      const k = a.Tank_Code || canonicalReservoirKey(a.Res_Name);
      if (!k) continue;
      if (!sluicesByKey.has(k)) sluicesByKey.set(k, []);
      sluicesByKey.get(k).push({
        location: sanitizeText(a.Location, 40),
        sillLevel: parseNum(a.Sluice_Sil),
        barrels: parseNum(a.Number_of_),
        barrelSize: sanitizeText(a.Size_of_Ba, 40)
      });
    }
  }

  const reservoirs = [];
  if (resFeatures.status === 'fulfilled') {
    for (const f of resFeatures.value) {
      const a = f.attributes || {};
      const name = sanitizeText(a.Res_Name, 120);
      if (!name) continue;
      const canonicalKey = canonicalReservoirKey(name);
      const district = normalizeDistrict(a.Range, a.Division);
      const province = district ? getProvinceForDistrict(district) : null;
      const coords = coordsByTankCode.get(a.Tank_Code) || coordsByTankCode.get(canonicalKey) || null;
      const spills = spillsByKey.get(a.Tank_Code) || spillsByKey.get(canonicalKey) || [];
      const sluices = sluicesByKey.get(a.Tank_Code) || sluicesByKey.get(canonicalKey) || [];

      let totalGates = 0;
      let hasGateNumeric = false;
      for (const s of spills) {
        if (s.noOfGates !== null && s.noOfGates > 0) {
          totalGates += s.noOfGates;
          hasGateNumeric = true;
        }
      }

      reservoirs.push({
        canonicalKey,
        tankCode: sanitizeText(a.Tank_Code, 30),
        rawName: name,
        category: /major/i.test(a.Type || '') ? 'major' : 'medium',
        district,
        province,
        range: sanitizeText(a.Range, 80),
        division: sanitizeText(a.Division, 80),
        basin: sanitizeText(a.Rivr_Basin, 80) || null,
        coords,
        engineering: {
          hflMsl: parseNum(a.HFL_m_MSL),
          fslMsl: parseNum(a.FSL_m_MSL),
          btlMsl: parseNum(a.BTL_m_MSL),
          catchmentHa: parseNum(a.Catch_ha),
          grossCapMcm: parseNum(a.Cap_FSL_MCM),
          deadMcm: parseNum(a.Dead_MCM),
          liveMcm: parseNum(a.Live_MCM),
          grossCapAcft: parseNum(a.Cap_FSL_Acft),
          deadAcft: parseNum(a.Dead_Acft),
          liveAcft: parseNum(a.Live_Acft),
          spillCrestMsl: spills[0] ? spills[0].crestLevelMsl : null,
          spillType: spills[0] ? spills[0].spillType : null,
          spillLengthM: spills[0] ? spills[0].spillLengthM : null,
          totalSpillGates: hasGateNumeric ? totalGates : null,
          gateType: spills[0] && spills[0].typeOfGate !== 'N/A' ? spills[0].typeOfGate : null,
          gateSizeM: spills[0] && spills[0].sizeOfGateM !== 'N/A' ? spills[0].sizeOfGateM : null,
          spills,
          sluices
        }
      });
    }
  }

  const poolingTanks = [];
  if (poolingFeatures.status === 'fulfilled') {
    for (const f of poolingFeatures.value) {
      const a = f.attributes || {};
      const name = sanitizeText(a.Tank_Name, 120);
      if (!name) continue;
      const lat = f.geometry && f.geometry.y;
      const lng = f.geometry && f.geometry.x;
      const district = normalizeDistrict(a.Range, a.Division);
      poolingTanks.push({
        id: `TNK_POOL_${a.OBJECTID}`,
        name,
        scheme: sanitizeText(a.Scheme, 100),
        district,
        province: district ? getProvinceForDistrict(district) : null,
        division: sanitizeText(a.Division, 80),
        category: 'minor',
        ownership: sanitizeText(a.Remarks, 100) || 'Department of Agrarian Development / Irrigation Scheme',
        coords: (lat && lng) ? { lat, lng } : null
      });
    }
  }

  return { reservoirs, poolingTanks };
}

async function fetchIrrigationHistoricalSeries() {
  const byKey = {};
  for (const gid of [GIDS.MAJOR_MAHA_HIST, GIDS.MEDIUM_MAHA_HIST]) {
    try {
      const rows = await fetchCsvSheet(gid);
      if (rows.length < 2) continue;
      const colMap = buildColMap(rows[0]);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const name = sanitizeText(getCol(r, colMap, ['reservoir']), 120);
        const dateStr = sanitizeText(getCol(r, colMap, ['update_date', 'updated_date']), 30);
        if (!name || !dateStr) continue;
        const key = canonicalReservoirKey(name);
        const activeCap = parseNum(getCol(r, colMap, ['active_storage_acft']));
        const curEs = parseNum(getCol(r, colMap, ['es_26_27_acft', 'es_25_26_acft']));
        if (curEs === null) continue;
        const isoDate = parseColomboSheetDate(dateStr, dateStr);
        if (!isoDate) continue;
        if (!byKey[key]) byKey[key] = [];
        byKey[key].push({
          date: isoDate.slice(0, 10),
          storageAcft: curEs,
          storageMcm: acftToMcm(curEs),
          pct: activeCap && activeCap > 0 ? round2((curEs / activeCap) * 100) : null,
          sourceId: 'irrigation_historical_csv'
        });
      }
    } catch (e) {
      console.warn(`⚠️ Historical CSV gid=${gid} fetch warning:`, e.message);
    }
  }
  return byKey;
}

module.exports = {
  IRRIGATION_PAGE_URL,
  SCHEME_FS_BASE,
  parseSpillRemarks,
  fetchIrrigationLiveDaily,
  fetchIrrigationEngineeringRegistry,
  fetchIrrigationHistoricalSeries
};
