/**
 * Gan Thotiya — National Reservoir & Tank Monitoring Service
 * Orchestrates official Sri Lankan hydrological data adapters, deduplicates records,
 * manages freshness classifications, historical trends, official notices, and scheduled sync.
 */

const {
  getDb,
  saveDatabase,
  upsertDataSource,
  recordCollectionLog,
  upsertReservoirReading,
  upsertHistoricalPoints,
  recordAuditLog,
  hasSentAlertKey,
  markAlertKeySent,
  listSubscriptions
} = require('./reservoirDb');

function sanitizeArcGisTerm(value) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9\s\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48)
    .toUpperCase();
}

const {
  PROVINCE_DATA,
  canonicalReservoirKey,
  getProvinceForDistrict,
  sanitizeText,
  classifyFreshness
} = require('./utils/hydroUtils');

const { CATEGORY_LABELS, RESERVOIR_I18N_CATALOG } = require('./adapters/trilingualCatalog');
const {
  IRRIGATION_PAGE_URL,
  SCHEME_FS_BASE,
  fetchIrrigationLiveDaily,
  fetchIrrigationEngineeringRegistry,
  fetchIrrigationHistoricalSeries
} = require('./adapters/irrigationAdapter');
const { MAHAWELI_WMS_URL, fetchMahaweliReservoirs } = require('./adapters/mahaweliAdapter');
const { NSDI_LAYER11_URL, fetchNsdiInventoryBatch, queryNsdiTanks, fetchNsdiTotalCount } = require('./adapters/nsdiTankAdapter');
const { fetchDmcOfficialNotices } = require('./adapters/dmcNoticesAdapter');
const { HMIS_URL, fetchHmisTelemetry } = require('./adapters/hmisAdapter');
const { fetchAgrarianAndNtdbStatus } = require('./adapters/agrarianAdapter');

const REFRESH_INTERVALS_MS = {
  DAILY_RESERVOIRS: 30 * 60 * 1000,   // 30 minutes
  DMC_NOTICES: 10 * 60 * 1000,        // 10 minutes
  ENGINEERING_GIS: 12 * 3600 * 1000,  // 12 hours
  TANK_INVENTORY: 24 * 3600 * 1000,   // 24 hours
  HISTORICAL: 6 * 3600 * 1000         // 6 hours
};

let lastSyncTimes = {
  daily: 0,
  notices: 0,
  engineering: 0,
  tanks: 0,
  historical: 0
};
let syncInProgress = false;
let schedulerStarted = false;

function ensureReservoirProfile(canonicalKey, seed) {
  const db = getDb();
  const id = `RES_${canonicalKey}`;
  const existing = db.reservoirMaster[id];
  const catOverride = RESERVOIR_I18N_CATALOG[canonicalKey] || {};

  const displayName = catOverride.en || (existing && existing.name && existing.name.en) || seed.rawName || canonicalKey;
  const merged = {
    id,
    canonicalKey,
    name: {
      en: displayName,
      si: catOverride.si || (existing && existing.name && existing.name.si) || displayName,
      ta: catOverride.ta || (existing && existing.name && existing.name.ta) || displayName
    },
    category: catOverride.category || (existing && existing.category) || seed.category || 'medium',
    sourceIds: {
      ...(existing ? existing.sourceIds : {}),
      ...(seed.tankCode ? { irrigationCode: seed.tankCode } : {}),
      ...(seed.mahaweliRowNo ? { mahaweliRowNo: seed.mahaweliRowNo } : {})
    },
    district: seed.district || (existing && existing.district) || catOverride.district || null,
    province: seed.province || (existing && existing.province) || (catOverride.district ? getProvinceForDistrict(catOverride.district) : null),
    range: seed.range || (existing && existing.range) || null,
    division: seed.division || (existing && existing.division) || null,
    riverBasin: seed.basin || (existing && existing.basin) || catOverride.basin || null,
    managingAuthority: catOverride.authority || seed.authority || (existing && existing.managingAuthority) || 'Department of Irrigation',
    coords: seed.coords || (existing && existing.coords) || (catOverride.lat ? { lat: catOverride.lat, lng: catOverride.lng } : null),
    engineering: {
      ...(existing ? existing.engineering : {}),
      ...(seed.engineering || {})
    },
    updatedAt: new Date().toISOString()
  };

  // Preserve non-null nested engineering properties cleanly
  if (existing && existing.engineering && seed.engineering) {
    for (const [k, v] of Object.entries(existing.engineering)) {
      if ((merged.engineering[k] === null || merged.engineering[k] === undefined) && v !== null && v !== undefined) {
        merged.engineering[k] = v;
      }
    }
  }

  db.reservoirMaster[id] = merged;
  return merged;
}

async function syncEngineeringGis() {
  const db = getDb();
  try {
    const { reservoirs, poolingTanks } = await fetchIrrigationEngineeringRegistry();
    for (const r of reservoirs) {
      ensureReservoirProfile(r.canonicalKey, r);
    }
    for (const t of poolingTanks) {
      db.tankMaster[t.id] = {
        id: t.id,
        name: { en: t.name, si: t.name, ta: t.name },
        category: 'minor',
        sourceIds: { poolingId: t.id },
        district: t.district,
        province: t.province,
        dsd: t.division,
        gnd: null,
        asc: null,
        riverBasin: null,
        scheme: t.scheme,
        ownership: t.ownership,
        coords: t.coords,
        sourceId: 'irrigation_pooling_tanks',
        sourceName: 'Department of Irrigation (Scheme_Data_2 Pooling Tanks)'
      };
      if (!db.tankReadings[t.id]) {
        db.tankReadings[t.id] = {
          waterbodyId: t.id,
          sourceId: 'irrigation_pooling_tanks',
          classification: 'DATA_UNAVAILABLE',
          message: 'Live Water Level Data Not Available',
          retrievalTimestamp: new Date().toISOString()
        };
      }
    }
    lastSyncTimes.engineering = Date.now();
    upsertDataSource('irrigation_scheme_gis', {
      name: 'Department of Irrigation Engineering GIS (Scheme_Data_2)',
      agency: 'Department of Irrigation',
      url: SCHEME_FS_BASE,
      accessMode: 'PUBLIC_ARCGIS',
      authRequired: false,
      expectedRefreshMinutes: 720,
      lastSuccessAt: new Date().toISOString(),
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'OK',
      lastError: null,
      recordCount: reservoirs.length + poolingTanks.length
    });
    recordCollectionLog({ sourceId: 'irrigation_scheme_gis', status: 'OK', recordsProcessed: reservoirs.length + poolingTanks.length });
  } catch (err) {
    upsertDataSource('irrigation_scheme_gis', {
      name: 'Department of Irrigation Engineering GIS (Scheme_Data_2)',
      agency: 'Department of Irrigation',
      url: SCHEME_FS_BASE,
      accessMode: 'PUBLIC_ARCGIS',
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'ERROR',
      lastError: err.message
    });
    recordCollectionLog({ sourceId: 'irrigation_scheme_gis', status: 'ERROR', error: err.message });
  }
}

async function syncDailyReservoirs() {
  const db = getDb();
  let changes = 0;

  // 1. Irrigation Daily CSVs (Major & Medium)
  try {
    const irr = await fetchIrrigationLiveDaily();
    for (const item of irr.records) {
      const profile = ensureReservoirProfile(item.canonicalKey, item);
      const changed = upsertReservoirReading(profile.id, { ...item.reading, waterbodyId: profile.id });
      if (changed) changes++;

      // Merge spill gate count from Scheme_Data_2 engineering specs if available
      const totalGates = profile.engineering && profile.engineering.totalSpillGates ? profile.engineering.totalSpillGates : item.spillGate.totalGates;
      const openGates = item.spillGate.openGates;
      const closedGates = (totalGates !== null && openGates !== null && totalGates >= openGates) ? (totalGates - openGates) : item.spillGate.closedGates;

      db.spillGateInfo[profile.id] = {
        ...item.spillGate,
        waterbodyId: profile.id,
        sourceId: 'irrigation_daily_csv',
        sourceName: item.reading.sourceName,
        gateType: (profile.engineering && profile.engineering.gateType) || null,
        gateSize: (profile.engineering && profile.engineering.gateSizeM) || null,
        totalGates,
        closedGates,
        reportedAt: item.reading.readingTimestamp
      };
      db.waterDischargeRecords[profile.id] = {
        ...item.discharge,
        waterbodyId: profile.id
      };
    }

    upsertDataSource('irrigation_daily_csv', {
      name: 'Department of Irrigation — Daily Major & Medium Reservoir CSV',
      agency: 'Department of Irrigation (Water Management Branch)',
      url: IRRIGATION_PAGE_URL,
      accessMode: 'PUBLIC_CSV',
      authRequired: false,
      expectedRefreshMinutes: 30,
      lastSuccessAt: new Date().toISOString(),
      lastAttemptAt: new Date().toISOString(),
      lastStatus: irr.errors.length ? 'PARTIAL' : 'OK',
      lastError: irr.errors.join('; ') || null,
      recordCount: irr.records.length
    });
    recordCollectionLog({ sourceId: 'irrigation_daily_csv', status: 'OK', recordsProcessed: irr.records.length, changesDetected: changes });
  } catch (err) {
    upsertDataSource('irrigation_daily_csv', {
      name: 'Department of Irrigation — Daily Major & Medium Reservoir CSV',
      agency: 'Department of Irrigation',
      url: IRRIGATION_PAGE_URL,
      accessMode: 'PUBLIC_CSV',
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'ERROR',
      lastError: err.message
    });
    recordCollectionLog({ sourceId: 'irrigation_daily_csv', status: 'ERROR', error: err.message });
  }

  // 2. Mahaweli Authority Daily WMS PDF
  try {
    const mah = await fetchMahaweliReservoirs();
    for (const item of mah.records) {
      const profile = ensureReservoirProfile(item.canonicalKey, item);
      const existingReading = db.reservoirReadings[profile.id];

      // Preserve Irrigation ft depth if Mahaweli reports m MSL on same reservoir, or use Mahaweli as primary for MASL/Hydropower
      const isMaslOwned = ['hydropower', 'mahaweli'].includes(profile.category) || !existingReading;
      if (isMaslOwned) {
        const mergedReading = {
          ...(existingReading || {}),
          ...item.reading,
          waterDepthFt: existingReading ? existingReading.waterDepthFt : null,
          waterbodyId: profile.id
        };
        if (upsertReservoirReading(profile.id, mergedReading)) changes++;
        db.spillGateInfo[profile.id] = {
          ...(db.spillGateInfo[profile.id] || {}),
          ...item.spillGate,
          totalGates: (profile.engineering && profile.engineering.totalSpillGates) || (db.spillGateInfo[profile.id] && db.spillGateInfo[profile.id].totalGates) || null,
          waterbodyId: profile.id,
          sourceName: item.reading.sourceName,
          reportedAt: item.reading.readingTimestamp
        };
        db.waterDischargeRecords[profile.id] = {
          ...(db.waterDischargeRecords[profile.id] || {}),
          ...item.discharge,
          waterbodyId: profile.id
        };
      } else if (existingReading && existingReading.levelMsl === null && item.reading.levelMsl !== null) {
        // Enrich Irrigation reservoir reading with Mahaweli MSL elevation
        existingReading.levelMsl = item.reading.levelMsl;
        existingReading.secondarySourceName = item.reading.sourceName;
      }
    }

    upsertDataSource('mahaweli_wms_pdf', {
      name: 'Mahaweli Authority (WMS Daily Reservoir Status PDF)',
      agency: 'Mahaweli Authority of Sri Lanka',
      url: MAHAWELI_WMS_URL,
      accessMode: 'PUBLIC_PDF',
      authRequired: false,
      expectedRefreshMinutes: 30,
      lastSuccessAt: new Date().toISOString(),
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'OK',
      lastError: null,
      recordCount: mah.records.length,
      reportDateLabel: mah.reportDateLabel
    });
    recordCollectionLog({ sourceId: 'mahaweli_wms_pdf', status: 'OK', recordsProcessed: mah.records.length, changesDetected: changes });
  } catch (err) {
    upsertDataSource('mahaweli_wms_pdf', {
      name: 'Mahaweli Authority (WMS Daily Reservoir Status PDF)',
      agency: 'Mahaweli Authority of Sri Lanka',
      url: MAHAWELI_WMS_URL,
      accessMode: 'PUBLIC_PDF',
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'ERROR',
      lastError: err.message
    });
    recordCollectionLog({ sourceId: 'mahaweli_wms_pdf', status: 'ERROR', error: err.message });
  }

  lastSyncTimes.daily = Date.now();
}

async function syncHistoricalSeries() {
  try {
    const byKey = await fetchIrrigationHistoricalSeries();
    let count = 0;
    for (const [cKey, pts] of Object.entries(byKey)) {
      const id = `RES_${cKey}`;
      upsertHistoricalPoints(id, pts);
      count += pts.length;
    }
    lastSyncTimes.historical = Date.now();
    recordCollectionLog({ sourceId: 'irrigation_historical_csv', status: 'OK', recordsProcessed: count });
  } catch (err) {
    recordCollectionLog({ sourceId: 'irrigation_historical_csv', status: 'ERROR', error: err.message });
  }
}

async function syncNsdiTankInventory(maxRecords = 3000) {
  const db = getDb();
  try {
    const res = await fetchNsdiInventoryBatch(maxRecords);
    for (const t of res.tanks) {
      db.tankMaster[t.id] = t;
      db.tankReadings[t.id] = {
        waterbodyId: t.id,
        sourceId: t.sourceId,
        classification: 'DATA_UNAVAILABLE',
        message: 'Live Water Level Data Not Available',
        retrievalTimestamp: res.retrievedAt
      };
    }
    lastSyncTimes.tanks = Date.now();
    upsertDataSource('nsdi_minor_tanks_l11', {
      name: 'NSDI Agriculture Minor Tank Distribution (Layer 11)',
      agency: 'National Spatial Data Infrastructure (NSDI)',
      url: NSDI_LAYER11_URL,
      accessMode: 'PUBLIC_ARCGIS',
      authRequired: false,
      expectedRefreshMinutes: 1440,
      lastSuccessAt: new Date().toISOString(),
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'OK',
      lastError: null,
      recordCount: res.tanks.length,
      totalRemoteInventory: res.totalAvailable
    });
    recordCollectionLog({ sourceId: 'nsdi_minor_tanks_l11', status: 'OK', recordsProcessed: res.tanks.length, totalRemote: res.totalAvailable });
  } catch (err) {
    upsertDataSource('nsdi_minor_tanks_l11', {
      name: 'NSDI Agriculture Minor Tank Distribution (Layer 11)',
      agency: 'National Spatial Data Infrastructure (NSDI)',
      url: NSDI_LAYER11_URL,
      accessMode: 'PUBLIC_ARCGIS',
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'ERROR',
      lastError: err.message
    });
    recordCollectionLog({ sourceId: 'nsdi_minor_tanks_l11', status: 'ERROR', error: err.message });
  }
}

async function syncNoticesAndRestrictedSources() {
  const db = getDb();
  const resList = Object.values(db.reservoirMaster);

  try {
    const res = await fetchDmcOfficialNotices(resList);
    if (res.anyAvailable) {
      db.officialNotices = {};
      for (const n of res.notices) {
        db.officialNotices[n.noticeId] = n;
      }
    }
    const floodStatus = res.sourceStatus.find(s => s.sourceId === 'dmc_flood_warnings');
    const drrStatus = res.sourceStatus.find(s => s.sourceId === 'dmc_drrweb');

    upsertDataSource('dmc_official_notices', {
      name: 'Disaster Management Centre (Flood, Spill & Situation Reports)',
      agency: 'Disaster Management Centre (DMC)',
      url: 'https://www.dmc.gov.lk/',
      accessMode: 'PUBLIC_PDF',
      authRequired: false,
      expectedRefreshMinutes: 10,
      lastSuccessAt: res.anyAvailable ? new Date().toISOString() : undefined,
      lastAttemptAt: new Date().toISOString(),
      lastStatus: res.anyAvailable ? 'OK' : 'ERROR',
      lastError: res.anyAvailable ? (drrStatus && !drrStatus.ok ? `drrweb.dmc.gov.lk: ${drrStatus.error}` : null) : 'All DMC notice feeds unreachable',
      recordCount: res.notices.length,
      subSources: res.sourceStatus
    });
    lastSyncTimes.notices = Date.now();
    recordCollectionLog({ sourceId: 'dmc_official_notices', status: res.anyAvailable ? 'OK' : 'ERROR', recordsProcessed: res.notices.length });
  } catch (err) {
    upsertDataSource('dmc_official_notices', {
      name: 'Disaster Management Centre',
      agency: 'Disaster Management Centre (DMC)',
      url: 'https://www.dmc.gov.lk/',
      lastAttemptAt: new Date().toISOString(),
      lastStatus: 'ERROR',
      lastError: err.message
    });
  }

  // Record HMIS & DAD/NTDB governance/permission status
  const [hmis, ntdb] = await Promise.all([fetchHmisTelemetry(), fetchAgrarianAndNtdbStatus()]);
  upsertDataSource('hmis_gov_lk', {
    name: 'Hydro-Meteorological Information System (HMIS)',
    agency: 'Department of Irrigation (HMIS)',
    url: HMIS_URL,
    accessMode: 'AUTH_REQUIRED',
    authRequired: true,
    lastAttemptAt: hmis.checkedAt,
    lastStatus: hmis.status,
    lastError: hmis.requiredPermission || hmis.error || null,
    recordCount: hmis.records.length
  });
  upsertDataSource('agrarian_ntdb', {
    name: 'Dept. of Agrarian Development & National Tank Data Bank (NTDB)',
    agency: 'Department of Agrarian Development / Ministry of Agriculture',
    url: 'https://www.agrarian.lk/',
    accessMode: 'AUTH_REQUIRED',
    authRequired: true,
    lastAttemptAt: ntdb.checkedAt,
    lastStatus: ntdb.status,
    lastError: ntdb.requiredPermission || null,
    recordCount: ntdb.records.length
  });
}

async function runSyncCycle(forceAll = false) {
  if (syncInProgress) return;
  syncInProgress = true;
  try {
    const now = Date.now();
    const tasks = [];
    if (forceAll || now - lastSyncTimes.engineering > REFRESH_INTERVALS_MS.ENGINEERING_GIS) {
      await syncEngineeringGis();
    }
    if (forceAll || now - lastSyncTimes.daily > REFRESH_INTERVALS_MS.DAILY_RESERVOIRS) {
      tasks.push(syncDailyReservoirs());
    }
    if (forceAll || now - lastSyncTimes.notices > REFRESH_INTERVALS_MS.DMC_NOTICES) {
      tasks.push(syncNoticesAndRestrictedSources());
    }
    if (forceAll || now - lastSyncTimes.historical > REFRESH_INTERVALS_MS.HISTORICAL) {
      tasks.push(syncHistoricalSeries());
    }
    if (forceAll || now - lastSyncTimes.tanks > REFRESH_INTERVALS_MS.TANK_INVENTORY) {
      tasks.push(syncNsdiTankInventory(3000));
    }
    await Promise.allSettled(tasks);
    saveDatabase();
  } finally {
    syncInProgress = false;
  }
}

let onSyncCompleteHook = null;

function startBackgroundScheduler(onAfterSync = null) {
  if (typeof onAfterSync === 'function') onSyncCompleteHook = onAfterSync;
  if (schedulerStarted) return;
  schedulerStarted = true;
  // Stagger initial sync cleanly 1.5s after HTTP server binds so /health passes instantly
  setTimeout(async () => {
    try {
      await runSyncCycle(false);
      if (onSyncCompleteHook) await onSyncCompleteHook();
    } catch (err) { console.error('Initial reservoir sync error:', err.message); }
  }, 1500);
  setInterval(async () => {
    try {
      await runSyncCycle(false);
      if (onSyncCompleteHook) await onSyncCompleteHook();
    } catch (err) { console.error('Scheduled reservoir sync error:', err.message); }
  }, 10 * 60 * 1000).unref();
}

// Re-evaluate classification dynamically based on current wall clock
function computeLiveReadingStatus(reading, manualOverride = null) {
  if (manualOverride && (!reading || !reading.readingTimestamp || Date.parse(manualOverride.readingTimestamp || 0) >= Date.parse(reading.readingTimestamp || 0))) {
    return {
      ...manualOverride,
      classification: 'MANUALLY_ENTERED',
      isManualEntry: true,
      verificationStatus: 'MANUAL_ADMIN_ENTRY',
      sourceName: manualOverride.sourceName || 'Administrator Manual Entry (Audit Logged)'
    };
  }
  if (!reading) {
    return {
      classification: 'UNAVAILABLE',
      isManualEntry: false,
      verificationStatus: 'UNVERIFIED',
      waterDepthFt: null,
      levelMsl: null,
      grossStorageMcm: null,
      grossStorageAcft: null,
      effectiveStorageMcm: null,
      effectiveStorageAcft: null,
      storagePercent: null,
      rainfall24hMm: null,
      readingTimestamp: null,
      publicationDate: null,
      retrievalTimestamp: null,
      sourceName: 'No live source assigned'
    };
  }
  const freshness = classifyFreshness({
    readingIso: reading.readingTimestamp,
    isDailySource: true,
    sourceAvailable: true,
    maxAgeHours: 48
  });
  return {
    ...reading,
    classification: freshness,
    isManualEntry: false,
    verificationStatus: freshness === 'UNAVAILABLE' ? 'UNVERIFIED' : 'OFFICIAL_SOURCE'
  };
}

function hasVerifiedMonitoringData(view) {
  if (!view || !view.reading) return false;
  const cls = String(view.reading.classification || '').toUpperCase();
  if (cls === 'UNAVAILABLE' || cls === 'DATA_UNAVAILABLE') return false;
  const r = view.reading;
  const hasLevelOrStorage = (
    (r.waterDepthFt !== null && r.waterDepthFt !== undefined) ||
    (r.levelMsl !== null && r.levelMsl !== undefined) ||
    (r.grossStorageMcm !== null && r.grossStorageMcm !== undefined) ||
    (r.grossStorageAcft !== null && r.grossStorageAcft !== undefined) ||
    (r.storagePercent !== null && r.storagePercent !== undefined)
  );
  const d = view.discharge;
  const hasDischarge = Boolean(d && (
    (d.spillDischargeCusecs !== null && d.spillDischargeCusecs !== undefined) ||
    (d.spillDischargeCumecs !== null && d.spillDischargeCumecs !== undefined) ||
    (d.sluiceDischargeCusecs !== null && d.sluiceDischargeCusecs !== undefined) ||
    (d.inflowRate !== null && d.inflowRate !== undefined)
  ));
  const sg = view.spillGate;
  const hasGateData = Boolean(sg && (
    (sg.openGates !== null && sg.openGates !== undefined) ||
    sg.isSpilling === true
  ));
  return hasLevelOrStorage || hasDischarge || hasGateData;
}

function buildReservoirView(id) {
  const db = getDb();
  const master = db.reservoirMaster[id];
  if (!master) return null;

  const manualOverride = (db.manualOverrides && db.manualOverrides[id]) || null;
  const reading = computeLiveReadingStatus(db.reservoirReadings[id], manualOverride);
  const rawSpill = db.spillGateInfo[id];
  const totalGates = rawSpill && rawSpill.totalGates != null
    ? Number(rawSpill.totalGates)
    : ((master.engineering && master.engineering.totalSpillGates != null) ? Number(master.engineering.totalSpillGates) : null);
  const openGates = rawSpill && rawSpill.openGates != null ? Number(rawSpill.openGates) : null;
  // Part 3.5: Calculate closed gates only when totalGates and openGates are both verified
  const closedGates = (totalGates !== null && openGates !== null && totalGates >= openGates)
    ? (totalGates - openGates)
    : null;

  const spillGate = rawSpill
    ? { ...rawSpill, totalGates, openGates, closedGates }
    : {
        totalGates,
        openGates: null,
        closedGates: null,
        gates: [],
        ungatedSpilling: false,
        isSpilling: false,
        spillwayStatus: 'Unavailable',
        detailsUnavailableReason: 'No live spill gate report available from official sources'
      };
  const discharge = db.waterDischargeRecords[id] || null;
  const history = db.historicalRecords[id] || [];

  const noticeSrc = db.dataSources['dmc_official_notices'];
  const noticesSourceAvailable = Boolean(noticeSrc && noticeSrc.lastStatus === 'OK');
  const nowMs = Date.now();
  const linkedNotices = Object.values(db.officialNotices).filter(n =>
    (n.waterbodyIds && n.waterbodyIds.includes(id)) ||
    (master.district && n.districts && n.districts.includes(master.district) && n.noticeType === 'FLOOD_OR_SPILL_WARNING')
  ).map(n => ({
    ...n,
    isExpired: Boolean(n.expiryAt && Date.parse(n.expiryAt) < nowMs)
  }));

  const view = {
    ...master,
    categoryLabel: CATEGORY_LABELS[master.category] || CATEGORY_LABELS.medium,
    reading,
    spillGate,
    discharge,
    history,
    notices: linkedNotices,
    noticesSourceAvailable,
    noticesUnavailableMessage: noticesSourceAvailable ? null : 'Notice source temporarily unavailable',
    disclaimer: 'GAN THOTIYA is an information and early-warning support platform. In emergencies, follow official DMC instructions and call 117.'
  };
  view.hasVerifiedData = hasVerifiedMonitoringData(view);
  view.registryType = view.hasVerifiedData ? 'PUBLIC_MONITORING' : 'INTERNAL_MASTER';
  return view;
}

function listReservoirs(filters = {}) {
  const db = getDb();
  const { category, province, district, basin, authority, status, spilling, registry = 'public', q, page = 1, limit = 50 } = filters;
  const allViews = Object.keys(db.reservoirMaster).map(buildReservoirView).filter(Boolean);
  // Part 3.1: Public Monitoring Registry strictly excludes waterbodies without verified monitoring data
  let items = registry === 'master' ? allViews : allViews.filter(r => r.hasVerifiedData);

  if (category && category !== 'all') items = items.filter(r => r.category === category);
  if (province && province !== 'all') items = items.filter(r => r.province && r.province.toLowerCase() === province.toLowerCase());
  if (district && district !== 'all') items = items.filter(r => r.district && r.district.toLowerCase() === district.toLowerCase());
  if (basin && basin !== 'all') items = items.filter(r => r.riverBasin && r.riverBasin.toLowerCase().includes(basin.toLowerCase()));
  if (authority && authority !== 'all') items = items.filter(r => r.managingAuthority && r.managingAuthority.toLowerCase().includes(authority.toLowerCase()));
  if (status && status !== 'all') items = items.filter(r => r.reading.classification === status);
  if (spilling === 'true' || spilling === '1') items = items.filter(r => r.spillGate && r.spillGate.isSpilling);
  if (q) {
    const term = q.trim().toLowerCase();
    items = items.filter(r =>
      r.name.en.toLowerCase().includes(term) ||
      r.name.si.toLowerCase().includes(term) ||
      r.name.ta.toLowerCase().includes(term) ||
      (r.district || '').toLowerCase().includes(term) ||
      (r.riverBasin || '').toLowerCase().includes(term)
    );
  }

  // Sort live/daily/spilling first, then alphabetically
  items.sort((a, b) => {
    const spDiff = (b.spillGate.isSpilling ? 1 : 0) - (a.spillGate.isSpilling ? 1 : 0);
    if (spDiff !== 0) return spDiff;
    const rdDiff = (b.reading.classification !== 'UNAVAILABLE' ? 1 : 0) - (a.reading.classification !== 'UNAVAILABLE' ? 1 : 0);
    if (rdDiff !== 0) return rdDiff;
    return a.name.en.localeCompare(b.name.en);
  });

  const p = Math.max(1, parseInt(page, 10) || 1);
  const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const verifiedViews = allViews.filter(r => r.hasVerifiedData);
  const summary = {
    registry: registry === 'master' ? 'INTERNAL_MASTER' : 'PUBLIC_MONITORING',
    totalRegistered: allViews.length,
    publicMonitoredCount: verifiedViews.length,
    excludedUnavailableCount: allViews.length - verifiedViews.length,
    withOfficialDailyOrLive: allViews.filter(r => ['LIVE', 'OFFICIAL_DAILY'].includes(r.reading.classification)).length,
    withManualEntries: allViews.filter(r => r.reading.classification === 'MANUALLY_ENTERED').length,
    withStale: allViews.filter(r => r.reading.classification === 'STALE').length,
    currentlySpilling: verifiedViews.filter(r => r.spillGate && r.spillGate.isSpilling).length,
    withActiveNotices: verifiedViews.filter(r => r.notices && r.notices.some(n => n.category === 'ACTIVE' && !n.isExpired)).length,
    unavailableData: allViews.filter(r => r.reading.classification === 'UNAVAILABLE').length
  };

  return {
    summary,
    totalFiltered: items.length,
    page: p,
    limit: lim,
    totalPages: Math.max(1, Math.ceil(items.length / lim)),
    items: items.slice((p - 1) * lim, p * lim)
  };
}

function buildTankView(tank) {
  if (!tank) return null;
  const db = getDb();
  const manualOverride = (db.manualOverrides && db.manualOverrides[tank.id]) || null;
  const rawReading = db.tankReadings[tank.id] || null;
  const reading = manualOverride
    ? computeLiveReadingStatus(rawReading, manualOverride)
    : (rawReading || {
        waterbodyId: tank.id,
        sourceId: tank.sourceId,
        classification: 'DATA_UNAVAILABLE',
        isManualEntry: false,
        verificationStatus: 'UNVERIFIED',
        message: 'Live Water Level Data Not Available',
        retrievalTimestamp: new Date().toISOString()
      });
  const noticeSrc = db.dataSources['dmc_official_notices'];
  const noticesSourceAvailable = Boolean(noticeSrc && noticeSrc.lastStatus === 'OK');
  const linkedNotices = Object.values(db.officialNotices).filter(n =>
    (n.waterbodyIds && n.waterbodyIds.includes(tank.id)) ||
    (tank.district && n.districts && n.districts.includes(tank.district) && n.noticeType === 'FLOOD_OR_SPILL_WARNING')
  );

  const view = {
    ...tank,
    categoryLabel: CATEGORY_LABELS[tank.category] || CATEGORY_LABELS.village,
    reading,
    notices: linkedNotices,
    noticesSourceAvailable,
    noticesUnavailableMessage: noticesSourceAvailable ? null : 'Notice source temporarily unavailable',
    disclaimer: 'GAN THOTIYA is an information and early-warning support platform. In emergencies, follow official DMC instructions and call 117.'
  };
  view.hasVerifiedData = hasVerifiedMonitoringData(view);
  view.registryType = view.hasVerifiedData ? 'PUBLIC_MONITORING' : 'INTERNAL_MASTER';
  return view;
}

async function listTanks(filters = {}) {
  const db = getDb();
  const { category, province, district, basin, dsd, ownership, registry = 'public', q, page = 1, limit = 50 } = filters;
  const allViews = Object.values(db.tankMaster).map(buildTankView).filter(Boolean);
  let items = registry === 'master' ? allViews : allViews.filter(t => t.hasVerifiedData);

  if (category && category !== 'all') items = items.filter(t => t.category === category);
  if (province && province !== 'all') items = items.filter(t => t.province && t.province.toLowerCase() === province.toLowerCase());
  if (district && district !== 'all') items = items.filter(t => t.district && t.district.toLowerCase() === district.toLowerCase());
  if (basin && basin !== 'all') items = items.filter(t => t.riverBasin && t.riverBasin.toLowerCase().includes(basin.toLowerCase()));
  if (dsd && dsd !== 'all') items = items.filter(t => t.dsd && t.dsd.toLowerCase().includes(dsd.toLowerCase()));
  if (ownership && ownership !== 'all') items = items.filter(t => t.ownership && t.ownership.toLowerCase().includes(ownership.toLowerCase()));
  if (q) {
    const term = q.trim().toLowerCase();
    items = items.filter(t =>
      (t.name && t.name.en.toLowerCase().includes(term)) ||
      (t.district || '').toLowerCase().includes(term) ||
      (t.dsd || '').toLowerCase().includes(term) ||
      (t.gnd || '').toLowerCase().includes(term) ||
      (t.riverBasin || '').toLowerCase().includes(term)
    );
  }

  // Only allow live NSDI query in internal master registry lookup with sanitized input
  if (registry === 'master' && items.length === 0 && (district || q)) {
    try {
      const clauses = [];
      const safeDistrict = district && district !== 'all' ? sanitizeArcGisTerm(district) : '';
      const safeQ = q ? sanitizeArcGisTerm(q) : '';
      if (safeDistrict) clauses.push(`UPPER(district) LIKE '%${safeDistrict}%'`);
      if (safeQ) clauses.push(`UPPER(tank_name) LIKE '%${safeQ}%'`);
      if (clauses.length > 0) {
        const remote = await queryNsdiTanks({ where: clauses.join(' AND '), offset: 0, limit: 200 });
        for (const rt of remote.tanks) {
          db.tankMaster[rt.id] = rt;
          db.tankReadings[rt.id] = {
            waterbodyId: rt.id,
            sourceId: rt.sourceId,
            classification: 'DATA_UNAVAILABLE',
            message: 'Live Water Level Data Not Available',
            retrievalTimestamp: new Date().toISOString()
          };
        }
        if (remote.tanks.length > 0) saveDatabase();
        items = remote.tanks.map(buildTankView).filter(Boolean);
      }
    } catch (e) {}
  }

  items.sort((a, b) => ((a.name && a.name.en) || '').localeCompare((b.name && b.name.en) || ''));

  const p = Math.max(1, parseInt(page, 10) || 1);
  const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const nsdiMeta = db.dataSources['nsdi_minor_tanks_l11'];
  const withLiveCount = allViews.filter(t => t.hasVerifiedData).length;

  return {
    summary: {
      registry: registry === 'master' ? 'INTERNAL_MASTER' : 'PUBLIC_MONITORING',
      cachedInventoryCount: Object.keys(db.tankMaster).length,
      totalOfficialNsdiTanks: (nsdiMeta && nsdiMeta.totalRemoteInventory) || 21742,
      withLiveSensors: withLiveCount,
      excludedUnavailableCount: Object.keys(db.tankMaster).length - withLiveCount
    },
    publicAvailabilityMessage: withLiveCount === 0 && registry !== 'master'
      ? 'No village or minor tanks currently have verified live water-level or storage data from official feeds. Registered tanks remain in the Internal Master Registry.'
      : null,
    totalFiltered: items.length,
    page: p,
    limit: lim,
    totalPages: Math.max(1, Math.ceil(items.length / lim)),
    items: items.slice((p - 1) * lim, p * lim)
  };
}

function saveManualWaterbodyReading({ waterbodyId, waterDepthFt = null, levelMsl = null, grossStorageMcm = null, storagePercent = null, notes = '', actor = 'admin', role = 'DATA_ADMIN', ipAddress = null }) {
  const db = getDb();
  if (!db.reservoirMaster[waterbodyId] && !db.tankMaster[waterbodyId]) {
    throw new Error(`Unknown waterbody ID: ${waterbodyId}`);
  }
  if (!db.manualOverrides) db.manualOverrides = {};
  const nowIso = new Date().toISOString();
  const entry = {
    waterbodyId,
    sourceId: 'manual_admin_entry',
    sourceName: `Manual Entry by ${actor}`,
    classification: 'MANUALLY_ENTERED',
    isManualEntry: true,
    verificationStatus: 'MANUAL_ADMIN_ENTRY',
    waterDepthFt: waterDepthFt !== null && waterDepthFt !== '' ? Number(waterDepthFt) : null,
    levelMsl: levelMsl !== null && levelMsl !== '' ? Number(levelMsl) : null,
    grossStorageMcm: grossStorageMcm !== null && grossStorageMcm !== '' ? Number(grossStorageMcm) : null,
    storagePercent: storagePercent !== null && storagePercent !== '' ? Number(storagePercent) : null,
    notes: sanitizeText(String(notes || '')).slice(0, 300),
    enteredBy: actor,
    readingTimestamp: nowIso,
    retrievalTimestamp: nowIso
  };
  db.manualOverrides[waterbodyId] = entry;
  recordAuditLog({
    actor,
    role,
    action: 'MANUAL_READING_ENTERED',
    entityType: db.reservoirMaster[waterbodyId] ? 'reservoir' : 'tank',
    entityId: waterbodyId,
    details: { waterDepthFt: entry.waterDepthFt, levelMsl: entry.levelMsl, grossStorageMcm: entry.grossStorageMcm, storagePercent: entry.storagePercent, notes: entry.notes },
    ipAddress
  });
  saveDatabase();
  return entry;
}

async function getWaterbodyById(id) {
  const db = getDb();
  if (db.reservoirMaster[id]) return buildReservoirView(id);
  if (db.tankMaster[id]) return buildTankView(db.tankMaster[id]);
  // Support lookup by raw NSDI map_id if user requests TNK_NSDI_...
  if (String(id).startsWith('TNK_NSDI_')) {
    const mapId = id.replace('TNK_NSDI_', '');
    try {
      const remote = await queryNsdiTanks({ where: `map_id=${Number(mapId) || -1}`, offset: 0, limit: 1 });
      if (remote.tanks[0]) {
        const rt = remote.tanks[0];
        db.tankMaster[rt.id] = rt;
        db.tankReadings[rt.id] = {
          waterbodyId: rt.id,
          sourceId: rt.sourceId,
          classification: 'DATA_UNAVAILABLE',
          message: 'Live Water Level Data Not Available',
          retrievalTimestamp: new Date().toISOString()
        };
        return buildTankView(rt);
      }
    } catch (e) {}
  }
  return null;
}

function listNotices(filters = {}) {
  const db = getDb();
  const { category, district, waterbodyId } = filters;
  const noticeSrc = db.dataSources['dmc_official_notices'];
  const sourceAvailable = Boolean(noticeSrc && noticeSrc.lastStatus === 'OK');

  let items = Object.values(db.officialNotices);
  if (category && category !== 'all') items = items.filter(n => n.category === category);
  if (district && district !== 'all') items = items.filter(n => n.districts && n.districts.some(d => d.toLowerCase() === district.toLowerCase()));
  if (waterbodyId) items = items.filter(n => n.waterbodyIds && n.waterbodyIds.includes(waterbodyId));

  items.sort((a, b) => String(b.effectiveAt || b.issuedDate || '').localeCompare(String(a.effectiveAt || a.issuedDate || '')));
  return {
    sourceAvailable,
    unavailableMessage: sourceAvailable ? null : 'Notice source temporarily unavailable',
    count: items.length,
    items
  };
}

function getDataSourcesOverview() {
  const db = getDb();
  return {
    sources: Object.values(db.dataSources),
    recentCollectionLogs: (db.collectionLogs || []).slice(-30).reverse(),
    provinces: PROVINCE_DATA
  };
}

// Compute pending WhatsApp alert notifications for opted-in subscribers (duplicate-protected)
// Supports reservoirs, rivers, districts, heavy rain, flood notices, and landslide warnings
function getPendingSubscriberAlerts(extraContext = {}) {
  const db = getDb();
  const subs = listSubscriptions().filter(s => s.isActive !== false);
  const pending = [];
  const nowMs = Date.now();
  const todayStr = new Date().toISOString().slice(0, 10);

  const riverReadings = Array.isArray(extraContext.riverReadings) ? extraContext.riverReadings : [];
  const landslideByDistrict = extraContext.landslideByDistrict || {};
  const districtRainMap = extraContext.districtRainMap || {};

  for (const sub of subs) {
    const cats = Array.isArray(sub.categories) ? sub.categories : ['flood', 'landslide', 'heavy_rain', 'spill'];
    const targetWaterbody = sub.waterbodyId || (sub.targetType === 'RESERVOIR' ? sub.targetId : null);
    const targetStation = sub.stationId || (sub.targetType === 'RIVER' ? sub.targetId : null);
    const targetDistrict = sub.district || (sub.targetType === 'DISTRICT' ? sub.targetId : null);

    // 1. Official Notices (Flood / Spill / General)
    if (cats.includes('flood') || cats.includes('spill')) {
      const notices = Object.values(db.officialNotices).filter(n =>
        n.category === 'ACTIVE' &&
        (!n.expiryAt || Date.parse(n.expiryAt) >= nowMs) && (
          sub.targetType === 'NATIONAL' ||
          (targetWaterbody && n.waterbodyIds && n.waterbodyIds.includes(targetWaterbody)) ||
          (targetDistrict && n.districts && n.districts.some(d => d.toLowerCase() === targetDistrict.toLowerCase()))
        )
      );
      for (const n of notices) {
        const alertKey = `${sub.phone}::NOTICE::${n.noticeId}`;
        if (!hasSentAlertKey(alertKey)) {
          pending.push({ alertKey, alertType: 'OFFICIAL_NOTICE', subscription: sub, notice: n });
        }
      }
    }

    // 2. Reservoir Spill Gate Alerts
    if (cats.includes('spill') && targetWaterbody && db.spillGateInfo[targetWaterbody] && db.spillGateInfo[targetWaterbody].isSpilling) {
      const sp = db.spillGateInfo[targetWaterbody];
      const alertKey = `${sub.phone}::SPILL::${targetWaterbody}::${String(sp.reportedAt || todayStr).slice(0, 10)}`;
      if (!hasSentAlertKey(alertKey)) {
        pending.push({ alertKey, alertType: 'SPILL_GATE', subscription: sub, spillAlert: sp, reservoir: buildReservoirView(targetWaterbody) });
      }
    }

    // 3. River Station Flood / Alert Threshold Alerts
    if (cats.includes('flood') && targetStation && riverReadings.length > 0) {
      const rItem = riverReadings.find(r => String(r.stationId) === String(targetStation));
      if (rItem && rItem.severity && ['ALERT', 'MINOR_FLOOD', 'MAJOR_FLOOD', 'CRITICAL'].includes(rItem.severity)) {
        const alertKey = `${sub.phone}::RIVER::${targetStation}::${rItem.severity}::${todayStr}`;
        if (!hasSentAlertKey(alertKey)) {
          pending.push({ alertKey, alertType: 'RIVER_THRESHOLD', subscription: sub, riverAlert: rItem });
        }
      }
    }

    // 4. District NBRO Landslide Alerts
    if (cats.includes('landslide') && targetDistrict) {
      const ls = landslideByDistrict[targetDistrict] || landslideByDistrict[targetDistrict.toLowerCase()];
      if (ls && Number(ls.levelNum) >= 1) {
        const alertKey = `${sub.phone}::LANDSLIDE::${targetDistrict}::L${ls.levelNum}::${todayStr}`;
        if (!hasSentAlertKey(alertKey)) {
          pending.push({ alertKey, alertType: 'LANDSLIDE_WARNING', subscription: sub, landslideAlert: ls });
        }
      }
    }

    // 5. District Heavy Rainfall Alerts (>= 50mm / 24h)
    if (cats.includes('heavy_rain') && targetDistrict) {
      const rain = districtRainMap[targetDistrict] || districtRainMap[targetDistrict.toLowerCase()];
      if (rain && Number(rain.rain24hMm) >= 50) {
        const alertKey = `${sub.phone}::HEAVY_RAIN::${targetDistrict}::${todayStr}`;
        if (!hasSentAlertKey(alertKey)) {
          pending.push({ alertKey, alertType: 'HEAVY_RAIN', subscription: sub, rainAlert: rain });
        }
      }
    }
  }
  return pending;
}

module.exports = {
  startBackgroundScheduler,
  runSyncCycle,
  syncDailyReservoirs,
  syncEngineeringGis,
  syncNsdiTankInventory,
  syncNoticesAndRestrictedSources,
  syncHistoricalSeries,
  hasVerifiedMonitoringData,
  listReservoirs,
  listTanks,
  getWaterbodyById,
  saveManualWaterbodyReading,
  listNotices,
  getDataSourcesOverview,
  getPendingSubscriberAlerts,
  markAlertKeySent
};
