const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'waterbodies_db.json');
const DB_BAK_FILE = path.join(DATA_DIR, 'waterbodies_db.bak.json');
const HISTORY_LOG = path.join(DATA_DIR, 'readings_history.ndjson');
const COLLECTION_LOG = path.join(DATA_DIR, 'collection_logs.ndjson');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit_logs.ndjson');
const SUBSCRIPTIONS_FILE = path.join(DATA_DIR, 'subscriptions.json');
const GENERATED_NOTIFS_FILE = path.join(DATA_DIR, 'generated_notifications.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function createEmptyDb() {
  return {
    meta: { schemaVersion: 2, updatedAt: null },
    reservoirMaster: {},       // id -> reservoir master profile
    tankMaster: {},            // id -> minor/village tank profile
    reservoirReadings: {},     // waterbodyId -> latest reading
    tankReadings: {},          // waterbodyId -> latest reading or DATA_UNAVAILABLE
    manualOverrides: {},       // waterbodyId -> manually entered reading (explicitly tagged MANUALLY_ENTERED)
    spillGateInfo: {},         // waterbodyId -> spill gate record
    waterDischargeRecords: {}, // waterbodyId -> discharge record
    officialNotices: {},       // noticeId -> notice record
    dataSources: {},           // sourceId -> source health/config
    historicalRecords: {},     // waterbodyId -> array of { date, storageAcft, storageMcm, levelFt, levelMsl, pct, sourceId }
    geographicMeta: {},        // geo key metadata
    collectionLogs: [],        // recent 150 collection run logs
    auditLogs: []              // recent 300 administrative & manual-entry audit logs
  };
}

let dbState = createEmptyDb();
let subscriptionsState = { items: {}, sentAlertKeys: {}, deliveries: [] }; // items[subKey] = {...}
let generatedNotificationsState = { updatedAt: null, items: {} }; // alertId -> trilingual notification record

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
          sentAlertKeys: sParsed.sentAlertKeys || {},
          deliveries: Array.isArray(sParsed.deliveries) ? sParsed.deliveries : []
        };
      }
    } catch (e) {
      console.warn('⚠️ Failed to parse subscriptions.json:', e.message);
    }
  }
  if (fs.existsSync(GENERATED_NOTIFS_FILE)) {
    try {
      const nParsed = JSON.parse(fs.readFileSync(GENERATED_NOTIFS_FILE, 'utf8'));
      if (nParsed && typeof nParsed === 'object') {
        generatedNotificationsState = {
          updatedAt: nParsed.updatedAt || null,
          items: nParsed.items || {}
        };
      }
    } catch (e) {
      console.warn('⚠️ Failed to parse generated_notifications.json:', e.message);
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

// Audit Trail helper (append-only NDJSON + bounded memory list)
function recordAuditLog({ actor = 'system', role = null, action, entityType = null, entityId = null, details = {}, ipAddress = null }) {
  const entry = {
    id: `AUD_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    actor: String(actor || 'system'),
    role: role ? String(role) : null,
    action: String(action || 'UNKNOWN'),
    entityType: entityType ? String(entityType) : null,
    entityId: entityId ? String(entityId) : null,
    details: details && typeof details === 'object' ? details : {},
    ipAddress: ipAddress ? String(ipAddress) : null
  };
  if (!Array.isArray(dbState.auditLogs)) dbState.auditLogs = [];
  dbState.auditLogs.push(entry);
  if (dbState.auditLogs.length > 300) {
    dbState.auditLogs = dbState.auditLogs.slice(-300);
  }
  appendNdjson(AUDIT_LOG_FILE, entry);
  return entry;
}

function listAuditLogs(limit = 100) {
  const logs = Array.isArray(dbState.auditLogs) ? dbState.auditLogs : [];
  return logs.slice(-Math.max(1, Math.min(300, Number(limit) || 100))).reverse();
}

// Subscription & duplicate alert prevention helpers
function normalizeSubscriptionCategories(categories) {
  const allowed = ['flood', 'landslide', 'heavy_rain', 'spill'];
  if (!Array.isArray(categories) || categories.length === 0) return ['flood', 'landslide', 'heavy_rain', 'spill'];
  const cleaned = categories.map(c => String(c).trim().toLowerCase()).filter(c => allowed.includes(c));
  return cleaned.length ? [...new Set(cleaned)] : ['flood', 'landslide', 'heavy_rain', 'spill'];
}

function addSubscription({ phone, waterbodyId, stationId, district, targetType, targetId, categories, lang = 'si' }) {
  if (!phone) throw new Error('Phone is required');
  const resolvedType = targetType
    ? String(targetType).toUpperCase()
    : (stationId ? 'RIVER' : (waterbodyId ? 'RESERVOIR' : (district ? 'DISTRICT' : 'NATIONAL')));
  const resolvedTargetId = targetId || stationId || waterbodyId || district || 'ALL';
  const key = `${phone}::${resolvedType}::${resolvedTargetId}`;
  const now = new Date().toISOString();
  const prev = subscriptionsState.items[key];
  subscriptionsState.items[key] = {
    key,
    phone: String(phone),
    targetType: resolvedType,
    targetId: resolvedTargetId,
    waterbodyId: waterbodyId || (resolvedType === 'RESERVOIR' ? resolvedTargetId : null),
    stationId: stationId || (resolvedType === 'RIVER' ? resolvedTargetId : null),
    district: district || (resolvedType === 'DISTRICT' ? resolvedTargetId : null),
    categories: normalizeSubscriptionCategories(categories),
    lang: ['si', 'en', 'ta'].includes(String(lang).toLowerCase()) ? String(lang).toLowerCase() : 'si',
    isActive: true,
    createdAt: prev ? prev.createdAt : now,
    updatedAt: now
  };
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
  return subscriptionsState.items[key];
}

function updateSubscriberLanguage(phone, lang) {
  const normLang = ['si', 'en', 'ta'].includes(String(lang).toLowerCase()) ? String(lang).toLowerCase() : 'si';
  let updated = 0;
  for (const sub of Object.values(subscriptionsState.items)) {
    if (sub.phone === String(phone)) {
      sub.lang = normLang;
      sub.updatedAt = new Date().toISOString();
      updated++;
    }
  }
  if (updated > 0) atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
  return updated;
}

function removeSubscription({ phone, waterbodyId, stationId, district, targetType, targetId, key }) {
  let targetKey = key;
  if (!targetKey) {
    if (targetType && targetId) {
      targetKey = `${phone}::${String(targetType).toUpperCase()}::${targetId}`;
    } else if (stationId) {
      targetKey = `${phone}::RIVER::${stationId}`;
    } else if (waterbodyId) {
      targetKey = `${phone}::RESERVOIR::${waterbodyId}`;
    } else if (district) {
      targetKey = `${phone}::DISTRICT::${district}`;
    } else {
      targetKey = `${phone}::NATIONAL::ALL`;
    }
  }
  let existed = Boolean(subscriptionsState.items[targetKey]);
  if (existed) delete subscriptionsState.items[targetKey];
  // Legacy key fallback cleanup
  const legacyKey = `${phone}::${waterbodyId || stationId || district || 'ALL'}`;
  if (subscriptionsState.items[legacyKey]) {
    delete subscriptionsState.items[legacyKey];
    existed = true;
  }
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
  return existed;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return '***';
  if (digits.length <= 4) return '*'.repeat(digits.length);
  if (digits.length <= 7) return digits.slice(0, 2) + '***' + digits.slice(-2);
  return digits.slice(0, 4) + '***' + digits.slice(-4);
}

function listSubscriptions(phone = null, { maskPii = false } = {}) {
  const all = Object.values(subscriptionsState.items);
  const filtered = phone ? all.filter(s => s.phone === String(phone)) : all;
  if (!maskPii) return filtered;
  return filtered.map(s => {
    const masked = maskPhone(s.phone);
    return {
      ...s,
      key: `${masked}::${s.targetType || 'ALL'}::${s.targetId || 'ALL'}`,
      phone: masked
    };
  });
}

function hasSentAlertKey(alertKey) {
  return Boolean(subscriptionsState.sentAlertKeys[alertKey]);
}

function markAlertKeySent(alertKey, deliveryMeta = null) {
  subscriptionsState.sentAlertKeys[alertKey] = new Date().toISOString();
  if (deliveryMeta) recordDeliveryAttempt({ alertKey, status: 'SENT', ...deliveryMeta });
  // Prune keys older than 14 days
  const cutoff = Date.now() - 14 * 86400000;
  for (const [k, iso] of Object.entries(subscriptionsState.sentAlertKeys)) {
    if (Date.parse(iso) < cutoff) delete subscriptionsState.sentAlertKeys[k];
  }
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
}

function recordDeliveryAttempt({ alertKey, phone = null, lang = 'si', channel = 'WHATSAPP', status = 'PENDING', attempts = 1, lastError = null, summary = null }) {
  if (!Array.isArray(subscriptionsState.deliveries)) subscriptionsState.deliveries = [];
  const existingIdx = subscriptionsState.deliveries.findIndex(d => d.alertKey === alertKey);
  const record = {
    alertKey,
    phone,
    lang,
    channel,
    status,
    attempts,
    lastError: lastError ? String(lastError).slice(0, 300) : null,
    summary: summary ? String(summary).slice(0, 200) : null,
    updatedAt: new Date().toISOString()
  };
  if (existingIdx >= 0) {
    subscriptionsState.deliveries[existingIdx] = { ...subscriptionsState.deliveries[existingIdx], ...record };
  } else {
    subscriptionsState.deliveries.push(record);
    if (subscriptionsState.deliveries.length > 500) {
      subscriptionsState.deliveries = subscriptionsState.deliveries.slice(-500);
    }
  }
  atomicWriteJson(SUBSCRIPTIONS_FILE, null, subscriptionsState);
  return record;
}

function getDeliveryHistory(limit = 100, { maskPii = false } = {}) {
  const list = Array.isArray(subscriptionsState.deliveries) ? subscriptionsState.deliveries : [];
  const sliced = list.slice(-Math.max(1, Math.min(500, Number(limit) || 100))).reverse();
  if (!maskPii) return sliced;
  return sliced.map(d => ({ ...d, phone: d.phone ? maskPhone(d.phone) : null }));
}

function saveGeneratedNotifications(records = []) {
  if (!Array.isArray(records)) return [];
  const nowIso = new Date().toISOString();
  for (const r of records) {
    if (!r || !r.alertId) continue;
    const prev = generatedNotificationsState.items[r.alertId];
    generatedNotificationsState.items[r.alertId] = {
      ...prev,
      ...r,
      detectedAt: (prev && prev.detectedAt) || r.detectedAt || nowIso,
      updatedAt: nowIso
    };
  }
  // Keep latest 300 generated notifications sorted newest-first
  const entries = Object.values(generatedNotificationsState.items)
    .sort((a, b) => String(b.updatedAt || b.detectedAt || '').localeCompare(String(a.updatedAt || a.detectedAt || '')))
    .slice(0, 300);
  generatedNotificationsState.items = {};
  for (const item of entries) generatedNotificationsState.items[item.alertId] = item;
  generatedNotificationsState.updatedAt = nowIso;
  atomicWriteJson(GENERATED_NOTIFS_FILE, null, generatedNotificationsState);
  return entries;
}

function listGeneratedNotifications({ category = 'all', severity = 'all', limit = 100 } = {}) {
  let list = Object.values(generatedNotificationsState.items || {});
  if (category && category !== 'all') {
    list = list.filter(x => String(x.category).toLowerCase() === String(category).toLowerCase());
  }
  if (severity && severity !== 'all') {
    list = list.filter(x => String(x.severity).toLowerCase() === String(severity).toLowerCase());
  }
  list.sort((a, b) => String(b.updatedAt || b.detectedAt || '').localeCompare(String(a.updatedAt || a.detectedAt || '')));
  return list.slice(0, Math.max(1, Math.min(300, Number(limit) || 100)));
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
  recordAuditLog,
  listAuditLogs,
  addSubscription,
  updateSubscriberLanguage,
  removeSubscription,
  maskPhone,
  listSubscriptions,
  hasSentAlertKey,
  markAlertKeySent,
  recordDeliveryAttempt,
  getDeliveryHistory,
  saveGeneratedNotifications,
  listGeneratedNotifications
};
