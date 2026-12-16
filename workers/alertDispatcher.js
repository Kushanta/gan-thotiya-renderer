/**
 * Gan Thotiya — Alert Detection, Trilingual Message Generation & Cost-Controlled Notification Worker
 *
 * IMPORTANT COST CONTROL:
 * When WHATSAPP_SENDING_ENABLED !== 'true' (default: false), ALL outgoing Meta Graph API
 * requests are strictly disabled at the backend. Alerts are still detected across flood,
 * landslide, heavy rainfall, and reservoir spill feeds, formatted in Sinhala/English/Tamil,
 * saved to the database, and exposed on the Web Dashboard & Admin Preview for review/copy.
 * No frontend setting can bypass WHATSAPP_SENDING_ENABLED.
 */

const {
  getPendingSubscriberAlerts,
  markAlertKeySent
} = require('../reservoirService');
const {
  getDb,
  recordDeliveryAttempt,
  getDeliveryHistory,
  updateSubscriberLanguage,
  saveGeneratedNotifications,
  listGeneratedNotifications
} = require('../reservoirDb');
const { upsertGeneratedNotificationsPostgres } = require('../db/postgresStore');
const { t, normalizeLang } = require('../utils/i18n');

function isWhatsAppSendingEnabled() {
  return String(process.env.WHATSAPP_SENDING_ENABLED || 'false').trim().toLowerCase() === 'true';
}

function buildTrilingualMessagesForType(payload) {
  const messages = {};
  for (const lang of ['si', 'en', 'ta']) {
    messages[lang] = formatLocalizedAlertMessage({
      ...payload,
      subscription: { lang }
    });
  }
  return messages;
}

function formatLocalizedAlertMessage(alertItem) {
  const sub = alertItem.subscription || {};
  const lang = normalizeLang(sub.lang || 'si');

  if (alertItem.alertType === 'OFFICIAL_NOTICE' && alertItem.notice) {
    const n = alertItem.notice;
    const header = lang === 'si' ? '🚨 *ගං තොටියා - නිල ආපදා නිවේදනය*'
      : (lang === 'ta' ? '🚨 *கன் தொட்டியா - அதிகாரப்பூர்வ எச்சரிக்கை*' : '🚨 *Gan Thotiya — Official Disaster Notice*');
    return `${header}\n\n📌 *${n.title}*\n🏛️ ${n.issuingAuthority || 'DMC'}\n📅 ${n.issuedDate || ''}\n\n${n.message || ''}\n\n☎️ ${t(lang, 'common.emergency117')}\n⚠️ ${t(lang, 'common.disclaimer')}`;
  }

  if (alertItem.alertType === 'SPILL_GATE' && alertItem.spillAlert) {
    const res = alertItem.reservoir || {};
    const name = (res.name && (res.name[lang] || res.name.en)) || res.id || sub.waterbodyId || '';
    const sp = alertItem.spillAlert;
    const header = lang === 'si' ? '🚧 *ගං තොටියා - වාන් දොරටු අනතුරු ඇඟවීම*'
      : (lang === 'ta' ? '🚧 *கன் தொட்டியா - வான் கதவு எச்சரிக்கை*' : '🚧 *Gan Thotiya — Spillway Gate Alert*');
    return `${header}\n\n🏞️ *${name}*\n🚧 ${t(lang, 'reservoirs.openGates')}: ${sp.openGates ?? '--'} / ${sp.totalGates ?? '--'}\n🌊 ${sp.spillwayStatus || t(lang, 'status.SPILLING')}\n\n☎️ ${t(lang, 'common.emergency117')}\n⚠️ ${t(lang, 'common.disclaimer')}`;
  }

  if (alertItem.alertType === 'RIVER_THRESHOLD' && alertItem.riverAlert) {
    const rv = alertItem.riverAlert;
    const header = lang === 'si' ? '🌊 *ගං තොටියා - ගංගා ජල මට්ටම් අනතුරු ඇඟවීම*'
      : (lang === 'ta' ? '🌊 *கன் தொட்டியா - ஆற்று நீர் மட்ட எச்சரிக்கை*' : '🌊 *Gan Thotiya — River Water Level Alert*');
    const lblLvl = lang === 'si' ? 'ජල මට්ටම' : (lang === 'ta' ? 'நீர் மட்டம்' : 'Water Level');
    return `${header}\n\n📍 *${rv.stationName || rv.stationId}*\n🌊 ${lblLvl}: ${rv.levelM} m (${rv.severity})\n\n☎️ ${t(lang, 'common.emergency117')}\n⚠️ ${t(lang, 'common.disclaimer')}`;
  }

  if (alertItem.alertType === 'LANDSLIDE_WARNING' && alertItem.landslideAlert) {
    const ls = alertItem.landslideAlert;
    const header = lang === 'si' ? '⛰️ *ගං තොටියා - NBRO නායයෑම් අනතුරු ඇඟවීම*'
      : (lang === 'ta' ? '⛰️ *கன் தொட்டியா - NBRO மண்சரிவு எச்சரிக்கை*' : '⛰️ *Gan Thotiya — NBRO Landslide Warning*');
    const lblLvl = lang === 'si' ? 'මට්ටම' : (lang === 'ta' ? 'நிலை' : 'Level');
    return `${header}\n\n📍 *${ls.district}* (${lblLvl} ${ls.levelNum})\n📌 ${ls.areasText || ''}\n\n☎️ ${t(lang, 'common.emergency117')}\n⚠️ ${t(lang, 'common.disclaimer')}`;
  }

  if (alertItem.alertType === 'HEAVY_RAIN' && alertItem.rainAlert) {
    const rn = alertItem.rainAlert;
    const header = lang === 'si' ? '⛈️ *ගං තොටියා - අධික වර්ෂාපතන අනතුරු ඇඟවීම*'
      : (lang === 'ta' ? '⛈️ *கன் தொட்டியா - கனமழை எச்சரிக்கை*' : '⛈️ *Gan Thotiya — Heavy Rainfall Advisory*');
    return `${header}\n\n📍 *${rn.district}*\n🌧️ ${t(lang, 'weather.rain24h')}: ${rn.rain24hMm} mm\n\n☎️ ${t(lang, 'common.emergency117')}\n⚠️ ${t(lang, 'common.disclaimer')}`;
  }

  return `⚠️ Gan Thotiya Alert\n${t(lang, 'common.emergency117')}`;
}

/**
 * Detect active Flood, Landslide, Heavy Rainfall, and Reservoir Spill alerts across
 * system data & optional live context, generate Sinhala/English/Tamil notification messages,
 * and persist them to DB (Simulation/Preview ready — zero WhatsApp API calls).
 */
async function detectAndGeneratePlatformAlerts({ extraContext = {} } = {}) {
  const db = getDb();
  const sendingEnabled = isWhatsAppSendingEnabled();
  const deliveryMode = sendingEnabled ? 'LIVE_ENABLED' : 'SIMULATION_PREVIEW';
  const nowMs = Date.now();
  const todayStr = new Date().toISOString().slice(0, 10);
  const generated = [];

  // 1. Active Official Flood / Disaster Notices
  const activeNotices = Object.values(db.officialNotices || {}).filter(
    n => n.category === 'ACTIVE' && (!n.expiryAt || Date.parse(n.expiryAt) >= nowMs)
  );
  for (const n of activeNotices) {
    const alertId = `GEN::NOTICE::${n.noticeId}`;
    generated.push({
      alertId,
      alertType: 'OFFICIAL_NOTICE',
      category: 'flood',
      severity: 'ACTIVE_NOTICE',
      targetType: 'NOTICE',
      targetId: n.noticeId,
      targetName: n.title || n.noticeId,
      district: Array.isArray(n.districts) && n.districts.length ? n.districts[0] : 'Sri Lanka',
      sourceName: n.issuingAuthority || 'DMC Sri Lanka',
      deliveryMode,
      whatsappSent: false,
      messages: buildTrilingualMessagesForType({ alertType: 'OFFICIAL_NOTICE', notice: n }),
      metadata: { districts: n.districts || [], pdfUrl: n.pdfUrl || null, issuedDate: n.issuedDate || todayStr }
    });
  }

  // 2. Spilling Reservoirs / Open Spillway Gates
  for (const [wbId, sp] of Object.entries(db.spillGateInfo || {})) {
    if (!sp || !sp.isSpilling) continue;
    const master = db.reservoirMaster[wbId] || {};
    const rd = db.reservoirReadings[wbId] || {};
    const dateStamp = String(sp.reportedAt || rd.publicationDate || todayStr).slice(0, 10);
    const alertId = `GEN::SPILL::${wbId}::${dateStamp}`;
    generated.push({
      alertId,
      alertType: 'SPILL_GATE',
      category: 'spill',
      severity: sp.openGates > 0 ? 'SPILL_GATES_OPEN' : 'SPILLING',
      targetType: 'RESERVOIR',
      targetId: wbId,
      targetName: (master.name && master.name.en) || wbId,
      district: master.district || 'Sri Lanka',
      sourceName: sp.sourceName || rd.sourceName || 'Department of Irrigation',
      deliveryMode,
      whatsappSent: false,
      messages: buildTrilingualMessagesForType({ alertType: 'SPILL_GATE', spillAlert: sp, reservoir: master }),
      metadata: { openGates: sp.openGates ?? null, totalGates: sp.totalGates ?? null, reportedAt: sp.reportedAt || null }
    });
  }

  // 3. River Station Flood / Alert Thresholds
  const riverReadings = Array.isArray(extraContext.riverReadings) ? extraContext.riverReadings : [];
  for (const rv of riverReadings) {
    if (!rv || !['ALERT', 'MINOR_FLOOD', 'MAJOR_FLOOD', 'CRITICAL'].includes(rv.severity)) continue;
    const alertId = `GEN::RIVER::${rv.stationId}::${rv.severity}::${todayStr}`;
    generated.push({
      alertId,
      alertType: 'RIVER_THRESHOLD',
      category: 'flood',
      severity: rv.severity,
      targetType: 'RIVER',
      targetId: String(rv.stationId),
      targetName: rv.stationName || String(rv.stationId),
      district: rv.district || 'Sri Lanka',
      sourceName: 'Department of Irrigation (RiverNet)',
      deliveryMode,
      whatsappSent: false,
      messages: buildTrilingualMessagesForType({ alertType: 'RIVER_THRESHOLD', riverAlert: rv }),
      metadata: { levelM: rv.levelM }
    });
  }

  // 4. NBRO / DMC Landslide Warnings
  const lsMap = extraContext.landslideByDistrict || {};
  for (const [key, ls] of Object.entries(lsMap)) {
    if (!ls || Number(ls.levelNum) < 1) continue;
    const dist = ls.district || key;
    const alertId = `GEN::LANDSLIDE::${dist}::L${ls.levelNum}::${todayStr}`;
    generated.push({
      alertId,
      alertType: 'LANDSLIDE_WARNING',
      category: 'landslide',
      severity: `LEVEL_${ls.levelNum}`,
      targetType: 'DISTRICT',
      targetId: dist,
      targetName: `${dist} Landslide Warning`,
      district: dist,
      sourceName: 'NBRO / DMC Sri Lanka',
      deliveryMode,
      whatsappSent: false,
      messages: buildTrilingualMessagesForType({ alertType: 'LANDSLIDE_WARNING', landslideAlert: { ...ls, district: dist } }),
      metadata: { levelNum: ls.levelNum, areasText: ls.areasText || '' }
    });
  }

  // 5. Heavy Rainfall Advisories (>= 50mm / 24h from context or verified reservoir rainfall gauges)
  const rainSeen = new Set();
  const rainMap = extraContext.districtRainMap || {};
  for (const [key, rn] of Object.entries(rainMap)) {
    if (!rn || Number(rn.rain24hMm) < 50) continue;
    const dist = rn.district || key;
    rainSeen.add(dist.toLowerCase());
    const alertId = `GEN::HEAVY_RAIN::${dist}::${todayStr}`;
    generated.push({
      alertId,
      alertType: 'HEAVY_RAIN',
      category: 'heavy_rain',
      severity: Number(rn.rain24hMm) >= 100 ? 'VERY_HEAVY_RAIN' : 'HEAVY_RAIN',
      targetType: 'DISTRICT',
      targetId: dist,
      targetName: `${dist} Rainfall Advisory`,
      district: dist,
      sourceName: 'Open-Meteo / District Telemetry',
      deliveryMode,
      whatsappSent: false,
      messages: buildTrilingualMessagesForType({ alertType: 'HEAVY_RAIN', rainAlert: { ...rn, district: dist } }),
      metadata: { rain24hMm: rn.rain24hMm }
    });
  }
  for (const [wbId, rd] of Object.entries(db.reservoirReadings || {})) {
    if (!rd || rd.rainfall24hMm == null || Number(rd.rainfall24hMm) < 50) continue;
    const master = db.reservoirMaster[wbId] || {};
    const dist = master.district || master.name?.en || wbId;
    if (rainSeen.has(String(dist).toLowerCase())) continue;
    rainSeen.add(String(dist).toLowerCase());
    const alertId = `GEN::HEAVY_RAIN::${dist}::${todayStr}`;
    generated.push({
      alertId,
      alertType: 'HEAVY_RAIN',
      category: 'heavy_rain',
      severity: Number(rd.rainfall24hMm) >= 100 ? 'VERY_HEAVY_RAIN' : 'HEAVY_RAIN',
      targetType: 'DISTRICT',
      targetId: dist,
      targetName: `${dist} Rainfall Advisory`,
      district: dist,
      sourceName: rd.sourceName || 'Department of Irrigation',
      deliveryMode,
      whatsappSent: false,
      messages: buildTrilingualMessagesForType({ alertType: 'HEAVY_RAIN', rainAlert: { district: dist, rain24hMm: rd.rainfall24hMm } }),
      metadata: { rain24hMm: rd.rainfall24hMm }
    });
  }

  const severityRank = {
    CRITICAL: 10, MAJOR_FLOOD: 9, LEVEL_3: 9,
    MINOR_FLOOD: 8, LEVEL_2: 8, VERY_HEAVY_RAIN: 7,
    ALERT: 6, LEVEL_1: 6, HEAVY_RAIN: 5,
    SPILL_GATES_OPEN: 4, SPILLING: 3, ACTIVE_NOTICE: 2
  };
  generated.sort((a, b) => (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0));

  saveGeneratedNotifications(generated);
  try {
    await upsertGeneratedNotificationsPostgres(generated);
  } catch (err) {
    // PostgreSQL optional in LOCAL_JSON_DEV mode
  }

  return {
    whatsappSendingEnabled: sendingEnabled,
    mode: deliveryMode,
    generatedCount: generated.length,
    items: generated
  };
}

/**
 * HARD BACKEND GUARD:
 * Blocks ALL outgoing Meta Graph API requests unless WHATSAPP_SENDING_ENABLED === 'true'.
 */
async function sendWhatsAppCloudText(toPhone, bodyText, { phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID, accessToken = process.env.WHATSAPP_ACCESS_TOKEN, fetchImpl = fetch } = {}) {
  if (!isWhatsAppSendingEnabled()) {
    throw new Error('WHATSAPP_SENDING_DISABLED: Outgoing Meta Graph API delivery is blocked by backend configuration (WHATSAPP_SENDING_ENABLED=false)');
  }
  if (!phoneNumberId || !accessToken) {
    throw new Error('WhatsApp credentials (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN) are not configured');
  }
  const cleanTo = String(toPhone || '').replace(/[^\d]/g, '');
  if (!cleanTo) throw new Error('Invalid recipient phone number');

  const graphVersion = process.env.WHATSAPP_GRAPH_VERSION || 'v22.0';
  const url = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: cleanTo,
      type: 'text',
      text: { body: bodyText }
    })
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(`Meta API ${resp.status}: ${payload.error ? payload.error.message : 'Request failed'}`);
  }
  return payload;
}

async function dispatchPendingAlerts({ dryRun = false, extraContext = {}, maxRetries = 2, sendFn = null } = {}) {
  const genSummary = await detectAndGeneratePlatformAlerts({ extraContext });
  const pending = getPendingSubscriberAlerts(extraContext);
  const liveSendingEnabled = isWhatsAppSendingEnabled();

  // Backend cost control: ignore frontend dryRun=false if WHATSAPP_SENDING_ENABLED !== 'true'
  // (unless an explicit unit-test mock sendFn was injected in-process).
  const simulationOnly = !liveSendingEnabled && !sendFn;
  const effectiveDryRun = Boolean(dryRun) || simulationOnly;

  const results = {
    whatsappSendingEnabled: liveSendingEnabled,
    mode: liveSendingEnabled && !effectiveDryRun ? 'LIVE_ENABLED' : (sendFn ? 'MOCK_TEST_DISPATCH' : 'SIMULATION_PREVIEW'),
    generatedCount: genSummary.generatedCount,
    totalPending: pending.length,
    sent: 0,
    simulated: 0,
    realMessagesSent: 0,
    failed: 0,
    dryRun: effectiveDryRun,
    items: []
  };

  for (const item of pending) {
    const lang = normalizeLang(item.subscription && item.subscription.lang);
    const text = formatLocalizedAlertMessage(item);

    if (effectiveDryRun) {
      recordDeliveryAttempt({
        alertKey: item.alertKey,
        phone: item.subscription.phone,
        lang,
        channel: 'WHATSAPP_SIMULATION',
        status: 'SIMULATED_PREVIEW',
        attempts: 0,
        summary: `${item.alertType} (${lang}) [Preview — Not Sent]`
      });
      results.simulated++;
      results.items.push({
        alertKey: item.alertKey,
        phone: item.subscription.phone,
        lang,
        preview: text.slice(0, 140),
        messages: buildTrilingualMessagesForType(item),
        status: 'SIMULATED_PREVIEW'
      });
      continue;
    }

    const sender = sendFn || sendWhatsAppCloudText;
    let lastErr = null;
    let delivered = false;
    let attempts = 0;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      attempts = attempt;
      try {
        await sender(item.subscription.phone, text);
        delivered = true;
        break;
      } catch (err) {
        lastErr = err.message;
        if (attempt < maxRetries) {
          await new Promise(r => setTimeout(r, 150 * attempt));
        }
      }
    }

    if (delivered) {
      markAlertKeySent(item.alertKey, {
        phone: item.subscription.phone,
        lang,
        attempts,
        channel: sendFn ? 'WHATSAPP_MOCK_TEST' : 'WHATSAPP',
        summary: `${item.alertType} (${lang})`
      });
      results.sent++;
      if (!sendFn && liveSendingEnabled) results.realMessagesSent++;
      results.items.push({ alertKey: item.alertKey, status: sendFn ? 'MOCK_SENT' : 'SENT', attempts, lang });
    } else {
      recordDeliveryAttempt({
        alertKey: item.alertKey,
        phone: item.subscription.phone,
        lang,
        status: 'FAILED',
        attempts,
        lastError: lastErr,
        summary: `${item.alertType} (${lang})`
      });
      results.failed++;
      results.items.push({ alertKey: item.alertKey, status: 'FAILED', attempts, error: lastErr });
    }
  }

  return results;
}

module.exports = {
  isWhatsAppSendingEnabled,
  formatLocalizedAlertMessage,
  buildTrilingualMessagesForType,
  detectAndGeneratePlatformAlerts,
  sendWhatsAppCloudText,
  dispatchPendingAlerts,
  listGeneratedNotifications,
  getDeliveryHistory,
  updateSubscriberLanguage
};
