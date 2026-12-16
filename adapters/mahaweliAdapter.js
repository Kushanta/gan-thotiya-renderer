/**
 * Source 02 Adapter — Mahaweli Authority of Sri Lanka (Water Management Secretariat)
 * Fetches & parses daily Mahaweli, Hydropower & System Reservoir PDF reports:
 *  - https://mahaweli.gov.lk/WMS%20DATA/Menue-WMS%20-%20E.pdf
 *  - https://mahaweli.gov.lk/wms.html
 */

const zlib = require('zlib');
const { fetchWithRetry } = require('../utils/httpClient');
const {
  canonicalReservoirKey,
  getProvinceForDistrict,
  parseNum,
  round2,
  cumecsToCusecs,
  acftToMcm,
  sanitizeText,
  classifyFreshness
} = require('../utils/hydroUtils');
const { RESERVOIR_I18N_CATALOG } = require('./trilingualCatalog');

let pdfParse = null;
try { pdfParse = require('pdf-parse'); } catch (e) {}

const MAHAWELI_WMS_URL = 'https://mahaweli.gov.lk/wms.html';
const MAHAWELI_DAILY_PDF_URL = 'https://mahaweli.gov.lk/WMS%20DATA/Menue-WMS%20-%20E.pdf';
const MAHAWELI_WEEKLY_PDF_URL = 'https://mahaweli.gov.lk/WMS%20DATA/Weekly%20Operational%20Meeting.pdf';

function extractPdfStringsFallback(buf) {
  const s = buf.toString('latin1');
  const out = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    try {
      const d = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
      // Join TJ fragments directly so split characters (e.g. "15-Dec", "275.51") stay intact,
      // while adding spaces around column boundaries after letters/symbols/%
      const parts = (d.match(/\((?:\\.|[^()])*\)/g) || []).map(x => x.slice(1, -1).replace(/\\(.)/g, '$1'));
      const joined = parts.join('');
      if (joined.trim()) out.push(joined);
    } catch (e) {}
  }
  return out
    .join('\n')
    .replace(/([A-Za-z%])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z]{2,})/g, '$1 $2')
    .replace(/\s+/g, ' ');
}

function parseMahaweliDateToken(token, reportYear = new Date().getUTCFullYear()) {
  const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const m = String(token || '').match(/^(\d{1,2})-([A-Za-z]{3})$/);
  if (!m || !months[m[2].toLowerCase()]) return null;
  return `${reportYear}-${months[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}T08:00:00+05:30`;
}

function parseMahaweliDailyText(rawText) {
  const clean = String(rawText || '')
    .replace(/\\\s*/g, ' ')
    .replace(/([A-Za-z%])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z]{2,})/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();

  const yrMatch = clean.match(/\b(20\d{2})\s*\/\s*\d{1,2}\s*\/\s*\d{1,2}\b/);
  const reportYear = yrMatch ? Number(yrMatch[1]) : new Date().getUTCFullYear();
  const reportDateMatch = clean.match(/\b(20\d{2}\s*\/\s*\d{1,2}\s*\/\s*\d{1,2})\b/);
  const reportDateLabel = reportDateMatch ? reportDateMatch[1].replace(/\s+/g, '') : null;

  // Match each numbered reservoir row: No Name GrossCapMcm GrossCapAcft Date WaterLevelMsl StorageMcm StorageAcft Pct% [tail]
  const rowRegex = /\b(\d{1,2})\s*([A-Za-z][A-Za-z\s.\-/]{1,28}?)\s*([0-9,]+\.\d{2})\s+([0-9,]+)\s*(\d{1,2}\s*-\s*[A-Za-z]{3})\s*([0-9,]+\.\d{2})\s+([0-9,]+\.\d{2})\s+([0-9,]+)\s*(\d{1,3}%)/g;
  const matches = [];
  let m;
  while ((m = rowRegex.exec(clean)) !== null) {
    matches.push({
      index: m.index,
      endIndex: m.index + m[0].length,
      rowNo: Number(m[1]),
      rawName: sanitizeText(m[2], 60),
      grossCapMcm: parseNum(m[3]),
      grossCapAcft: parseNum(m[4]),
      dateToken: m[5].replace(/\s+/g, ''),
      levelMsl: parseNum(m[6]),
      storageMcm: parseNum(m[7]),
      storageAcft: parseNum(m[8]),
      storagePct: parseNum(m[9])
    });
  }

  const records = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    if (/^(sub\s*total|total|grand)/i.test(cur.rawName)) continue;

    const tailEnd = i + 1 < matches.length ? matches[i + 1].index : Math.min(clean.length, cur.endIndex + 120);
    const tail = clean.slice(cur.endIndex, tailEnd)
      .replace(/Sub\s*Total[\s\S]*/i, '')
      .replace(/(?:Power Stations|Mini Hydro|Mahaweli System|Irrigation System)[\s\S]*/i, '')
      .trim();

    // Parse numbers from tail to identify optional rainfall (mm) & spilling/downstream discharge (m³/s + ft³/s)
    const nums = (tail.match(/\b\d[\d,]*(?:\.\d+)?\b/g) || []).map(parseNum).filter(v => v !== null);
    let spillCumecs = null;
    let spillCusecs = null;
    let rainfall24hMm = null;

    // Look for matched (m³/s, ft³/s) pair where cusecs ≈ cumecs * 35.3147
    for (let j = 0; j < nums.length - 1; j++) {
      const a = nums[j];
      const b = nums[j + 1];
      if (a > 0 && b > 0 && Math.abs(a * 35.3146667 - b) <= Math.max(6, b * 0.04)) {
        spillCumecs = round2(a);
        spillCusecs = Math.round(b);
        nums.splice(j, 2);
        break;
      }
    }

    // Remaining small decimal (<350) that is not paired as commandArea ha/acs (~2.471x) is 24h rainfall mm
    for (let j = 0; j < nums.length; j++) {
      const a = nums[j];
      const next = nums[j + 1];
      if (next && Math.abs(a * 2.47105 - next) <= Math.max(5, next * 0.03)) {
        j++; // skip command area (ha, acs) pair
        continue;
      }
      if (a >= 0 && a <= 400 && rainfall24hMm === null) {
        rainfall24hMm = a;
      }
    }

    const cKey = canonicalReservoirKey(cur.rawName);
    const catInfo = RESERVOIR_I18N_CATALOG[cKey] || {};
    const category = catInfo.category || (cur.rowNo <= 11 ? 'hydropower' : (cur.rowNo <= 25 ? 'mahaweli' : 'major'));
    const readingIso = parseMahaweliDateToken(cur.dateToken, reportYear);
    const computedPct = (cur.storageMcm !== null && cur.grossCapMcm && cur.grossCapMcm > 0)
      ? round2((cur.storageMcm / cur.grossCapMcm) * 100)
      : cur.storagePct;

    records.push({
      canonicalKey: cKey,
      mahaweliRowNo: cur.rowNo,
      rawName: catInfo.en || cur.rawName,
      category,
      district: catInfo.district || null,
      province: catInfo.district ? getProvinceForDistrict(catInfo.district) : null,
      basin: catInfo.basin || 'Mahaweli System',
      authority: catInfo.authority || 'Mahaweli Authority of Sri Lanka (MASL)',
      coords: catInfo.lat ? { lat: catInfo.lat, lng: catInfo.lng } : null,
      engineering: {
        grossCapMcm: cur.grossCapMcm,
        grossCapAcft: cur.grossCapAcft,
        deadMcm: null,
        liveMcm: null
      },
      reading: {
        sourceId: 'mahaweli_wms_pdf',
        sourceName: 'Mahaweli Authority (WMS Daily Reservoir Status PDF)',
        rawValue: cur.levelMsl !== null ? String(cur.levelMsl) : null,
        rawUnit: 'm MSL',
        levelMsl: cur.levelMsl,
        waterDepthFt: null,
        grossStorageMcm: cur.storageMcm,
        grossStorageAcft: cur.storageAcft,
        effectiveStorageMcm: null,
        effectiveStorageAcft: null,
        storagePercent: cur.storagePct !== null ? cur.storagePct : computedPct,
        percentageBasis: 'gross_capacity',
        rainfall24hMm,
        publicationDate: cur.dateToken || reportDateLabel,
        readingTimestamp: readingIso,
        retrievalTimestamp: new Date().toISOString(),
        classification: classifyFreshness({ readingIso, isDailySource: true, sourceAvailable: true, maxAgeHours: 48 }),
        verificationStatus: 'VERIFIED'
      },
      spillGate: {
        totalGates: null,
        openGates: null,
        closedGates: null,
        gates: [],
        ungatedSpilling: false,
        isSpilling: spillCumecs !== null && spillCumecs > 0,
        spillwayStatus: (spillCumecs !== null && spillCumecs > 0)
          ? `Spilling / Release (${spillCumecs} m³/s)`
          : 'Not Reported as Spilling',
        detailsUnavailableReason: 'Mahaweli WMS daily PDF reports discharge rates (m³/s, ft³/s) without individual gate counts/heights'
      },
      discharge: {
        sourceId: 'mahaweli_wms_pdf',
        spillDischargeCumecs: spillCumecs,
        spillDischargeCusecs: spillCusecs ?? cumecsToCusecs(spillCumecs),
        downstreamDischargeCumecs: spillCumecs,
        downstreamDischargeCusecs: spillCusecs ?? cumecsToCusecs(spillCumecs),
        sluiceDischargeCumecs: null,
        sluiceDischargeCusecs: null,
        originalUnit: spillCumecs !== null ? 'm³/s & ft³/s' : null,
        reportedAt: readingIso
      }
    });
  }

  return { reportDateLabel, records };
}

async function fetchMahaweliReservoirs() {
  const res = await fetchWithRetry(MAHAWELI_DAILY_PDF_URL, { retries: 2, timeoutMs: 30000 });
  let parsed = { reportDateLabel: null, records: [] };
  if (pdfParse) {
    try {
      const pdfObj = await pdfParse(res.buffer);
      parsed = parseMahaweliDailyText(pdfObj.text || '');
    } catch (e) {}
  }
  if (!parsed.records || parsed.records.length === 0) {
    const streamText = extractPdfStringsFallback(res.buffer);
    parsed = parseMahaweliDailyText(streamText);
  }
  return {
    sourceUrl: MAHAWELI_WMS_URL,
    pdfUrl: MAHAWELI_DAILY_PDF_URL,
    weeklyPdfUrl: MAHAWELI_WEEKLY_PDF_URL,
    reportDateLabel: parsed.reportDateLabel,
    records: parsed.records,
    retrievedAt: new Date().toISOString()
  };
}

module.exports = {
  MAHAWELI_WMS_URL,
  MAHAWELI_DAILY_PDF_URL,
  parseMahaweliDailyText,
  fetchMahaweliReservoirs
};
