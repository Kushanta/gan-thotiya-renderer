const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'waterbodies_db.json');
const DB_BAK_FILE = path.join(DATA_DIR, 'waterbodies_db.bak.json');
const HISTORY_LOG = path.join(DATA_DIR, 'readings_history.ndjson');
const COLLECTION_LOG = path.join(DATA_DIR, 'collection_logs.ndjson');
const SUBSCRIPTIONS_FILE = path.join(DATA_DIR, 'subscriptions.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function createEmptyDb() {
  return {
    meta: { schemaVersion: 1, updatedAt: null },
    reservoirMaster: {},       // id -> reservoir master profile
    tankMaster: {},            // id -> minor/village tank profile
    reservoirReadings: {},     // waterbodyId -> latest reading
    tankReadings: {},          // waterbodyId -> latest reading or DATA_UNAVAILABLE
    spillGateInfo: {},         // waterbodyId -> spill gate record
    waterDischargeRecords: {}, // waterbodyId -> discharge record
    officialNotices: {},       // noticeId -> notice record
    dataSources: {},           // sourceId -> source health/config
    historicalRecords: {},     // waterbodyId -> array of { date, storageAcft, storageMcm, levelFt, levelMsl, pct, sourceId }
    geographicMeta: {},        // geo key metadata
    collectionLogs: []         // recent 150 collection run logs
  };
}

let dbState = createEmptyDb();
let subscriptionsState = { items: {}, sentAlertKeys: {} }; // items[subKey] = {...}, sentAlertKeys[hash] = timestamp

function loadDatabase() {
  ensureDataDir();
  for (const candidate of [DB_FILE, DB_BAK_FILE]) {
    if (fs.existsSync(candidate)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.reservoirMaster) {
          dbState = { ...createEmptyDb(), ...parsed };
          break;
        }
      } catch (err) {
        console.warn(`⚠️ Failed to parse ${path.basename(candidate)}, trying fallback:`, err.message);
      }
    }
  }
  if (fs.existsSync(SUBSCRIPTIONS_FILE)) {
    try {
      const sParsed = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, 'utf8'));
      if (sParsed && typeof sParsed === 'object') {
        subscriptionsState = {
          items: sParsed.items || {},
          sentAlertKeys: sParsed.sentAlertKeys || {}
        };
      }
    } catch (e) {
      console.warn('⚠️ Failed to parse subscriptions.json:', e.message);
    }
  }
  return dbState;
}

function atomicWriteJson(targetPath, backupPath, obj) {
  ensureDataDir();
  const tmpPath = targetPath + '.tmp';
  const payload = JSON.stringify(obj);
  fs.writeFileSync(tmpPath, payload, 'utf8');
  if (backupPath && fs.existsSync(targetPath)) {
    try {
      fs.copyFileSync(targetPath, backupPath);
    } catch (e) {}
  }
  fs.renameSync(tmpPath, targetPath);
}

function saveDatabase() {
  try {
    dbState.meta.updatedAt = new Date().toISOString();
    // Keep only bounded in-memory logs
    if (Array.isArray(dbState.collectionLogs) && dbState.collectionLogs.length > 150) {
      dbState.collectionLogs = dbState.collectionLogs.slice(-150);
    }
    atomicWriteJson(DB_FILE, DB_BAK_FILE, dbState);
  } catch (err) {
    console.error('❌ saveDatabase error:', err.message);
  }
}

function appendNdjson(filePath, record) {
  try {
    ensureDataDir();
    fs.appendFileSync(filePath, JSON.stringify(record) + '\n', 'utf8');
  } catch (e) {}
}

function getDb() {
  return dbState;
}

function upsertDataSource(sourceId, patch) {
  const prev = dbState.dataSources[sourceId] || { id: sourceId };
  dbState.dataSources[sourceId] = { ...prev, ...patch, id: sourceId };
}

function recordCollectionLog(entry) {
  const full = {
    runId: `${entry.sourceId}_${Date.now()}`,
    timestamp: new Date().toISOString(),
    ...entry
  };
  dbState.collectionLogs.push(full);
  if (dbState.collectionLogs.length > 150) {
    dbState.collectionLogs = dbState.collectionLogs.slice(-150);
  }
  appendNdjson(COLLECTION_LOG, full);
}

// Record live reading snapshot and append audit entry when reading values change
function upsertReservoirReading(waterbodyId, reading) {
  const prev = dbState.reservoirReadings[waterbodyId];
  const changed = !prev ||
    prev.waterDepthFt !== reading.waterDepthFt ||
    prev.levelMsl !== reading.levelMsl ||
    prev.effectiveStorageAcft !== reading.effectiveStorageAcft ||
    prev.grossStorageMcm !== reading.grossStorageMcm ||
    prev.publicationDate !== reading.publicationDate;

  dbState.reservoirReadings[waterbodyId] = reading;

  if (changed && (reading.waterDepthFt !== null || reading.levelMsl !== null || reading.grossStorageMcm !== null)) {
    appendNdjson(HISTORY_LOG, {
      type: 'reservoir_reading',
      waterbodyId,
      ...reading
    });
  }
  return changed;
}

function upsertHistoricalPoints(waterbodyId, points) {
  if (!Array.isArray(points) || points.length === 0) return;
  const existing = dbState.historicalRecords[waterbodyId] || [];
  const byKey = new Map();
  for (const p of existing) byKey.set(`${p.date}_${p.sourceId || ''}`, p);
  for (const p of points) byKey.set(`${p.date}_${p.sourceId || ''}`, p);
  const merged = [...byKey.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  dbState.historicalRecords[waterbodyId] = merged.slice(-90);
}

// Subscription & duplicate alert prevention helpers
function addSubscription({ phone, waterbodyId, district, lang = 'si' }) {
  if (!phone) throw new Error('Phone is required');
  const key = `${phone}::${waterbodyId || district || 'ALL'}`;
  subscriptionsState.items[key] = {
    key,
    phone: String(phone),
    waterbodyId: waterbodyId || null,
    district: district || null,
    lang,
    createdAt: new Date().toISOString()
  };
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
  return subscriptionsState.items[key];
}

function removeSubscription({ phone, waterbodyId, district }) {
  const key = `${phone}::${waterbodyId || district || 'ALL'}`;
  const existed = Boolean(subscriptionsState.items[key]);
  delete subscriptionsState.items[key];
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
  return existed;
}

function listSubscriptions(phone = null) {
  const all = Object.values(subscriptionsState.items);
  return phone ? all.filter(s => s.phone === String(phone)) : all;
}

function hasSentAlertKey(alertKey) {
  return Boolean(subscriptionsState.sentAlertKeys[alertKey]);
}

function markAlertKeySent(alertKey) {
  subscriptionsState.sentAlertKeys[alertKey] = new Date().toISOString();
  // Prune keys older than 14 days
  const cutoff = Date.now() - 14 * 86400000;
  for (const [k, iso] of Object.entries(subscriptionsState.sentAlertKeys)) {
    if (Date.parse(iso) < cutoff) delete subscriptionsState.sentAlertKeys[k];
  }
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
}

loadDatabase();

module.exports = {
  getDb,
  loadDatabase,
  saveDatabase,
  upsertDataSource,
  recordCollectionLog,
  upsertReservoirReading,
  upsertHistoricalPoints,
  addSubscription,
  removeSubscription,
  listSubscriptions,
  hasSentAlertKey,
  markAlertKeySent
};
