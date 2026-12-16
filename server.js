const http = require('http');
function parseRequestUrl(rawUrl) {
  const u = new URL(rawUrl || '/', 'http://localhost');
  return {
    pathname: u.pathname || '/',
    query: Object.fromEntries(u.searchParams.entries())
  };
}
const {
  getRenderPerformanceStats,
  prewarmRenderer,
  renderDashboardImage,
  renderWaterLevelA4Image,
  renderDataSourcesA4Image,
  renderReportBundle,
  renderAdvisoryImage,
  renderLandslideAdvisoryImage,
  renderWaterbodyCardImage,
  renderWaterbodyCardPdf
} = require('./renderer');
const { getStationTelemetry, formatRiverWhatsAppMessage } = require('./dataService');
const { getLatestLandslideReport, getDistrictLandslideStatus, getRecent24hLandslideSummary } = require('./landslideService');
const {
  startBackgroundScheduler,
  runSyncCycle,
  listReservoirs,
  listTanks,
  getWaterbodyById,
  saveManualWaterbodyReading,
  listNotices,
  getDataSourcesOverview,
  getPendingSubscriberAlerts,
  markAlertKeySent
} = require('./reservoirService');
const {
  getDb,
  saveDatabase,
  addSubscription,
  removeSubscription,
  listSubscriptions,
  updateSubscriberLanguage,
  recordAuditLog,
  listAuditLogs,
  maskPhone,
  getDeliveryHistory
} = require('./reservoirDb');
const { generateWebDashboardHTML } = require('./webDashboardEngine');
const { generateAdminDashboardHTML } = require('./adminDashboardEngine');
const { generateReservoirCardHTML, generateTankCardHTML } = require('./reservoirCardEngine');
const {
  verifyApiKey,
  createApiKey,
  listApiKeys,
  setApiKeyActive,
  revokeApiKey,
  rotateApiKey,
  authenticateAdmin,
  verifyAdminSession,
  destroyAdminSession,
  createOrUpdateAdminUser,
  listAdminUsers,
  createPasswordResetToken,
  consumePasswordResetToken,
  hasPermission,
  verifyMetaWebhookSignature,
  registerWebhookMessageId,
  getPlatformSettings,
  updatePlatformSettings,
  timingSafeStrEqual
} = require('./security/cryptoAuth');
const { checkPostgresHealth } = require('./db/postgresStore');
const { createEncryptedBackup } = require('./scripts/backup');
const {
  isWhatsAppSendingEnabled,
  detectAndGeneratePlatformAlerts,
  dispatchPendingAlerts,
  listGeneratedNotifications
} = require('./workers/alertDispatcher');
const { PROVINCE_DATA } = require('./utils/hydroUtils');
const stations = require('./stations.json');

const PORT = process.env.PORT || 5050;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_PER_MIN || 60);
const WA_PHONE_RATE_MAX = 20;
const MAX_BODY_BYTES = 64 * 1024;

const ipHits = new Map();
const waPhoneHits = new Map();
const weatherOverviewCache = { time: 0, data: null };

function applySecurityHeaders(res) {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://*.tile.openstreetmap.org https://tile.openstreetmap.org; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'"
  );
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function isRateLimited(map, key, maxHits) {
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > maxHits;
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const raw = await readRawBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch (e) {
    throw Object.assign(new Error('Malformed JSON payload'), { statusCode: 400 });
  }
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
  res.end(body);
}

// Fail-closed service authentication: header x-api-key OR active admin session (NEVER query strings)
function authenticateBotOrAdmin(req, parsedUrl, requiredScope = null) {
  if (parsedUrl.query && parsedUrl.query.api_key) {
    return { ok: false, statusCode: 401, error: 'Private API keys must not be passed in URL query parameters; use x-api-key header' };
  }
  const cookies = parseCookies(req);
  const adminSess = verifyAdminSession(cookies.gt_admin_session);
  if (adminSess) {
    return { ok: true, mode: 'admin_session', session: adminSess };
  }
  const headerKey = req.headers['x-api-key'];
  const keyCheck = verifyApiKey(headerKey, requiredScope);
  if (keyCheck.valid) {
    return { ok: true, mode: 'api_key', keyInfo: keyCheck };
  }
  return { ok: false, statusCode: 401, error: 'Unauthorized: missing or invalid x-api-key header or admin session' };
}

function requireAdmin(req, res, permission, { mutating = false, bypassEditLock = false } = {}) {
  const cookies = parseCookies(req);
  const sess = verifyAdminSession(cookies.gt_admin_session);
  if (!sess) {
    sendJson(res, 401, { error: 'Administrator authentication required' });
    return null;
  }
  if (mutating) {
    const csrfHeader = String(req.headers['x-csrf-token'] || '');
    if (!timingSafeStrEqual(csrfHeader, sess.csrfToken)) {
      sendJson(res, 403, { error: 'Invalid or missing CSRF token' });
      return null;
    }
    const settings = getPlatformSettings();
    if (settings.editLocked && !bypassEditLock) {
      sendJson(res, 423, { error: 'System data editing is temporarily locked by Administrator' });
      return null;
    }
  }
  if (permission && !hasPermission(sess.role, permission)) {
    sendJson(res, 403, { error: `Insufficient RBAC permission (${permission} required)` });
    return null;
  }
  return sess;
}

async function handleStationRenderRoute(pathname, parsedUrl, res, prefix, label, renderFn) {
  const query = parsedUrl.query;
  let stationId = query.station || query.id;
  if (!stationId) {
    const match = pathname.match(new RegExp(`^${prefix}/([^/]+)\\.png$`));
    if (match) stationId = decodeURIComponent(match[1]);
  }
  if (!stationId) stationId = 'Galathura Oya (Ayagama)';

  const lang = String(query.lang || 'si').toLowerCase();
  const force = query.force === '1' || query.force === 'true';

  try {
    const start = Date.now();
    const imageBuffer = await renderFn(stationId, lang, force);
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': imageBuffer.length,
      'Cache-Control': 'public, max-age=120',
      'X-Render-Time-Ms': String(Date.now() - start)
    });
    res.end(imageBuffer);
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
}

async function getWeatherOverviewData() {
  if (weatherOverviewCache.data && Date.now() - weatherOverviewCache.time < 10 * 60 * 1000) {
    return weatherOverviewCache.data;
  }
  const allDistricts = Object.values(PROVINCE_DATA).flat();
  const db = getDb();
  const resByDistrict = new Map();
  for (const [id, master] of Object.entries(db.reservoirMaster)) {
    const rd = db.reservoirReadings[id];
    if (master.district && rd && rd.rainfall24hMm != null) {
      const prev = resByDistrict.get(master.district);
      if (prev == null || rd.rainfall24hMm > prev) resByDistrict.set(master.district, rd.rainfall24hMm);
    }
  }
  let landslides = [];
  try {
    const lsSummary = await getRecent24hLandslideSummary(false);
    if (lsSummary && Array.isArray(lsSummary.districts)) {
      landslides = lsSummary.districts;
    } else if (lsSummary && lsSummary.districtStatuses) {
      landslides = Object.values(lsSummary.districtStatuses);
    }
  } catch (e) {}

  const districts = allDistricts.map(d => ({
    district: d,
    rain24hMm: resByDistrict.has(d) ? resByDistrict.get(d) : null,
    tempC: null,
    humidityPct: null
  }));
  const result = {
    generatedAt: new Date().toISOString(),
    attribution: 'Open-Meteo (CC BY 4.0) & Department of Irrigation / NBRO / DMC',
    districts,
    landslides
  };
  weatherOverviewCache.data = result;
  weatherOverviewCache.time = Date.now();
  return result;
}

function applyCorsHeaders(req, res) {
  const configured = String(process.env.CORS_ALLOW_ORIGIN || '').trim();
  const origin = req.headers.origin;
  const allowList = configured
    ? configured.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  let allowedOrigin = null;
  if (allowList.includes('*')) {
    allowedOrigin = process.env.NODE_ENV === 'production' ? null : '*';
  } else if (origin && allowList.includes(origin)) {
    allowedOrigin = origin;
  } else if (allowList.length === 1 && process.env.NODE_ENV !== 'production') {
    allowedOrigin = allowList[0];
  }

  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
    if (allowedOrigin !== '*') {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key, x-csrf-token');
}

async function handleRequest(req, res) {
  const parsedUrl = parseRequestUrl(req.url);
  const pathname = parsedUrl.pathname || '/';
  const clientIp = getClientIp(req);

  applySecurityHeaders(res);
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    const reqOrigin = req.headers.origin;
    const configured = String(process.env.CORS_ALLOW_ORIGIN || '').trim();
    const allowList = configured ? configured.split(',').map(s => s.trim()).filter(Boolean) : [];
    if (reqOrigin && (!allowList.length || (!allowList.includes(reqOrigin) && (!allowList.includes('*') || process.env.NODE_ENV === 'production')))) {
      res.writeHead(403);
      res.end();
      return;
    }
    res.writeHead(204);
    res.end();
    return;
  }

  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  if (pathname === '/' || pathname === '/health') {
    const settings = getPlatformSettings();
    const pgHealth = await checkPostgresHealth();
    sendJson(res, 200, {
      service: 'Gan Thotiya National Water & Early Warning Platform',
      status: settings.maintenanceMode ? 'maintenance' : 'online',
      maintenanceMode: settings.maintenanceMode,
      editLocked: settings.editLocked,
      whatsappSendingEnabled: isWhatsAppSendingEnabled(),
      notificationMode: isWhatsAppSendingEnabled() ? 'LIVE_ENABLED' : 'SIMULATION_PREVIEW',
      renderPerformance: getRenderPerformanceStats(),
      storageBackend: pgHealth,
      stationsAvailable: Object.keys(stations).length / 2,
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      timestamp: new Date().toISOString()
    });
    return;
  }

  // Global IP Rate Limiting on /api/*
  if (pathname.startsWith('/api/')) {
    if (isRateLimited(ipHits, clientIp, RATE_LIMIT_MAX)) {
      sendJson(res, 429, { error: 'Too many requests. Please try again later.' }, { 'Retry-After': '60' });
      return;
    }
  }

  // Reject any URL with private API key leaked in query params immediately
  if (parsedUrl.query && parsedUrl.query.api_key) {
    sendJson(res, 401, { error: 'Private API keys are forbidden in query strings; pass via x-api-key header' });
    return;
  }

  // ===== WHATSAPP CLOUD API WEBHOOK =====
  if (pathname === '/api/whatsapp/webhook') {
    if (req.method === 'GET') {
      const mode = parsedUrl.query['hub.mode'];
      const token = parsedUrl.query['hub.verify_token'];
      const challenge = parsedUrl.query['hub.challenge'];
      const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;
      if (!expectedToken) {
        sendJson(res, 503, { error: 'Webhook verification token not configured' });
        return;
      }
      if (mode === 'subscribe' && timingSafeStrEqual(token, expectedToken)) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(String(challenge || ''));
        return;
      }
      sendJson(res, 403, { error: 'Webhook verification failed' });
      return;
    }

    if (req.method === 'POST') {
      try {
        const rawBody = await readRawBody(req);
        const sigCheck = verifyMetaWebhookSignature(rawBody, req.headers['x-hub-signature-256']);
        if (!sigCheck.valid) {
          recordAuditLog({ actor: 'whatsapp_webhook', action: 'WEBHOOK_SIGNATURE_REJECTED', details: { reason: sigCheck.reason }, ipAddress: clientIp });
          sendJson(res, 401, { error: 'Invalid webhook signature', reason: sigCheck.reason });
          return;
        }
        let payload;
        try {
          payload = JSON.parse(rawBody.toString('utf8'));
        } catch (parseErr) {
          sendJson(res, 400, { error: 'Malformed webhook JSON payload' });
          return;
        }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          sendJson(res, 400, { error: 'Webhook JSON body must be an object' });
          return;
        }
        const entries = Array.isArray(payload.entry) ? payload.entry : [];
        const expectedPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

        for (const entry of entries) {
          if (!entry || typeof entry !== 'object') continue;
          const changes = Array.isArray(entry.changes) ? entry.changes : [];
          for (const ch of changes) {
            if (!ch || typeof ch !== 'object') continue;
            const val = (ch.value && typeof ch.value === 'object') ? ch.value : {};
            const incomingPhoneId = val.metadata && val.metadata.phone_number_id;
            if (expectedPhoneId && incomingPhoneId && !timingSafeStrEqual(String(incomingPhoneId), String(expectedPhoneId))) {
              sendJson(res, 403, { error: 'Mismatched phone_number_id' });
              return;
            }
            const messages = Array.isArray(val.messages) ? val.messages : [];
            for (const msg of messages) {
              if (!msg || typeof msg !== 'object') continue;
              if (registerWebhookMessageId(msg.id)) {
                sendJson(res, 200, { status: 'duplicate_ignored' });
                return;
              }
              if (msg.from && isRateLimited(waPhoneHits, String(msg.from), WA_PHONE_RATE_MAX)) {
                sendJson(res, 429, { error: 'WhatsApp sender rate limit exceeded (20/60s)' }, { 'Retry-After': '60' });
                return;
              }
            }
          }
        }
        sendJson(res, 200, { status: 'accepted' });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
      }
      return;
    }
  }

  // ===== ADMIN LOGIN, LOGOUT & ACCOUNT ROUTES =====
  if (pathname === '/admin') {
    const lang = String(parsedUrl.query.lang || 'si').toLowerCase();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(generateAdminDashboardHTML(lang));
    return;
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const auth = authenticateAdmin({
        username: body.username,
        password: body.password,
        totpCode: body.totpCode,
        ipAddress: clientIp
      });
      if (!auth.ok) {
        sendJson(res, auth.statusCode || 401, { error: auth.error, requiresTotp: Boolean(auth.requiresTotp) });
        return;
      }
      const isHttps = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted;
      const cookieFlags = `Path=/; HttpOnly; SameSite=Strict; Max-Age=14400${isHttps ? '; Secure' : ''}`;
      sendJson(res, 200, { user: auth.user, csrfToken: auth.csrfToken, expiresAt: auth.expiresAt }, {
        'Set-Cookie': `gt_admin_session=${encodeURIComponent(auth.sessionToken)}; ${cookieFlags}`
      });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/me' && req.method === 'GET') {
    const sess = requireAdmin(req, res, null, { mutating: false });
    if (!sess) return;
    sendJson(res, 200, { user: { username: sess.username, role: sess.role }, csrfToken: sess.csrfToken, expiresAt: sess.expiresAt });
    return;
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    destroyAdminSession(cookies.gt_admin_session, clientIp);
    sendJson(res, 200, { status: 'logged_out' }, {
      'Set-Cookie': 'gt_admin_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'
    });
    return;
  }

  if (pathname === '/api/admin/password-reset/confirm' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const out = consumePasswordResetToken({ resetToken: body.resetToken, newPassword: body.newPassword, ipAddress: clientIp });
      sendJson(res, 200, { status: 'password_updated', username: out.username });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  // Protected Admin Endpoints
  if (pathname === '/api/admin/overview' && req.method === 'GET') {
    const sess = requireAdmin(req, res, 'data:read');
    if (!sess) return;
    const rList = listReservoirs({ registry: 'master', limit: 1 });
    const db = getDb();
    const pg = await checkPostgresHealth();
    sendJson(res, 200, {
      storageMode: pg.configured ? 'postgresql' : 'local_json_dev',
      postgres: pg,
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      reservoirSummary: rList.summary,
      tankCount: Object.keys(db.tankMaster).length,
      whatsappSendingEnabled: isWhatsAppSendingEnabled(),
      notificationMode: isWhatsAppSendingEnabled() ? 'LIVE_ENABLED' : 'SIMULATION_PREVIEW',
      settings: getPlatformSettings()
    });
    return;
  }

  if (pathname === '/api/admin/master-registry' && req.method === 'GET') {
    const sess = requireAdmin(req, res, 'data:read');
    if (!sess) return;
    const reservoirs = listReservoirs({ ...parsedUrl.query, registry: 'master' });
    const tanks = await listTanks({ ...parsedUrl.query, registry: 'master' });
    sendJson(res, 200, { reservoirs, tanks });
    return;
  }

  if (pathname === '/api/admin/manual-reading' && req.method === 'POST') {
    const sess = requireAdmin(req, res, 'data:write', { mutating: true });
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const entry = saveManualWaterbodyReading({
        ...body,
        actor: sess.username,
        role: sess.role,
        ipAddress: clientIp
      });
      sendJson(res, 200, { status: 'saved', entry });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/notices' && req.method === 'POST') {
    const sess = requireAdmin(req, res, 'notices:write', { mutating: true });
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const db = getDb();
      const noticeId = body.noticeId || `ADM_${Date.now()}`;
      db.officialNotices[noticeId] = {
        noticeId,
        title: String(body.title || '').slice(0, 200),
        message: String(body.message || '').slice(0, 1500),
        issuingAuthority: String(body.issuingAuthority || 'Gan Thotiya Admin Notice').slice(0, 120),
        category: ['ACTIVE', 'EXPIRED', 'CANCELLED'].includes(body.category) ? body.category : 'ACTIVE',
        districts: Array.isArray(body.districts) ? body.districts : [],
        waterbodyIds: Array.isArray(body.waterbodyIds) ? body.waterbodyIds : [],
        issuedDate: new Date().toISOString().slice(0, 10),
        expiryAt: body.expiryAt || null
      };
      saveDatabase();
      recordAuditLog({ actor: sess.username, role: sess.role, action: 'ADMIN_NOTICE_SAVED', entityType: 'notice', entityId: noticeId, ipAddress: clientIp });
      sendJson(res, 200, { status: 'saved', notice: db.officialNotices[noticeId] });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/api-keys') {
    if (req.method === 'GET') {
      const sess = requireAdmin(req, res, '*');
      if (!sess) return;
      sendJson(res, 200, { keys: listApiKeys() });
      return;
    }
    if (req.method === 'POST') {
      const sess = requireAdmin(req, res, '*', { mutating: true });
      if (!sess) return;
      try {
        const body = await readJsonBody(req);
        const key = createApiKey({ name: body.name, env: body.env, scopes: body.scopes, actor: sess.username, ipAddress: clientIp });
        sendJson(res, 201, { status: 'created', key });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }
  }

  const keyActionMatch = pathname.match(/^\/api\/admin\/api-keys\/([^/]+)\/(activate|deactivate|rotate|revoke)$/);
  if (keyActionMatch && req.method === 'POST') {
    const sess = requireAdmin(req, res, '*', { mutating: true });
    if (!sess) return;
    const [, keyId, action] = keyActionMatch;
    try {
      if (action === 'activate') sendJson(res, 200, setApiKeyActive(keyId, true, sess.username, clientIp));
      else if (action === 'deactivate') sendJson(res, 200, setApiKeyActive(keyId, false, sess.username, clientIp));
      else if (action === 'revoke') sendJson(res, 200, revokeApiKey(keyId, sess.username, clientIp));
      else if (action === 'rotate') sendJson(res, 200, { status: 'rotated', key: rotateApiKey(keyId, sess.username, clientIp) });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/users') {
    if (req.method === 'GET') {
      const sess = requireAdmin(req, res, '*');
      if (!sess) return;
      sendJson(res, 200, { users: listAdminUsers() });
      return;
    }
    if (req.method === 'POST') {
      const sess = requireAdmin(req, res, '*', { mutating: true });
      if (!sess) return;
      try {
        const body = await readJsonBody(req);
        const out = createOrUpdateAdminUser({ ...body, actor: sess.username, ipAddress: clientIp });
        sendJson(res, 200, { status: 'saved', user: out });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }
  }

  if (pathname === '/api/admin/password-reset/request' && req.method === 'POST') {
    const sess = requireAdmin(req, res, '*', { mutating: true });
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      sendJson(res, 200, createPasswordResetToken(body.username, sess.username));
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/subscriptions' && req.method === 'GET') {
    const sess = requireAdmin(req, res, 'data:read');
    if (!sess) return;
    sendJson(res, 200, {
      whatsappSendingEnabled: isWhatsAppSendingEnabled(),
      mode: isWhatsAppSendingEnabled() ? 'LIVE_ENABLED' : 'SIMULATION_PREVIEW',
      subscriptions: listSubscriptions(null, { maskPii: true }),
      deliveries: getDeliveryHistory(100, { maskPii: true })
    });
    return;
  }

  if (pathname === '/api/admin/notifications/preview' && req.method === 'GET') {
    const sess = requireAdmin(req, res, 'data:read');
    if (!sess) return;
    let items = listGeneratedNotifications({
      category: parsedUrl.query.category || 'all',
      severity: parsedUrl.query.severity || 'all',
      limit: Number(parsedUrl.query.limit || 100)
    });
    if (items.length === 0) {
      await detectAndGeneratePlatformAlerts();
      items = listGeneratedNotifications({
        category: parsedUrl.query.category || 'all',
        severity: parsedUrl.query.severity || 'all',
        limit: Number(parsedUrl.query.limit || 100)
      });
    }
    sendJson(res, 200, {
      whatsappSendingEnabled: isWhatsAppSendingEnabled(),
      mode: isWhatsAppSendingEnabled() ? 'LIVE_ENABLED' : 'SIMULATION_PREVIEW',
      envConfigKey: 'WHATSAPP_SENDING_ENABLED',
      frontendBypassAllowed: false,
      count: items.length,
      items,
      subscriberDeliveries: getDeliveryHistory(100, { maskPii: true })
    });
    return;
  }

  if (pathname === '/api/admin/notifications/generate' && req.method === 'POST') {
    const sess = requireAdmin(req, res, 'notices:write', { mutating: true });
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const gen = await detectAndGeneratePlatformAlerts({ extraContext: body.extraContext || {} });
      recordAuditLog({
        actor: sess.username,
        role: sess.role,
        action: 'NOTIFICATIONS_PREVIEW_GENERATED',
        details: { generatedCount: gen.generatedCount, mode: gen.mode },
        ipAddress: clientIp
      });
      sendJson(res, 200, { ...gen, frontendBypassAllowed: false });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
    const sess = requireAdmin(req, res, 'logs:read');
    if (!sess) return;
    sendJson(res, 200, { logs: listAuditLogs(Number(parsedUrl.query.limit || 100)) });
    return;
  }

  if (pathname === '/api/admin/settings' && req.method === 'POST') {
    const sess = requireAdmin(req, res, '*', { mutating: true, bypassEditLock: true });
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const updated = updatePlatformSettings(body, sess.username, clientIp);
      sendJson(res, 200, { status: 'updated', settings: updated });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/admin/backup' && req.method === 'POST') {
    const sess = requireAdmin(req, res, 'backup:run', { mutating: true });
    if (!sess) return;
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const outPath = require('path').join(__dirname, 'backups', `gan_thotiya_${stamp}.gtbak`);
      const bak = await createEncryptedBackup(outPath);
      recordAuditLog({ actor: sess.username, role: sess.role, action: 'ENCRYPTED_BACKUP_CREATED', details: { filename: bak.filename, sha256: bak.sha256 }, ipAddress: clientIp });
      sendJson(res, 200, { status: 'created', filename: bak.filename, bytes: bak.bytes, sha256: bak.sha256 });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  // ===== PROTECTED BOT / SERVICE APIs (STRICT x-api-key HEADER OR ADMIN SESSION) =====
  if (pathname.startsWith('/api/report-bundle')) {
    const auth = authenticateBotOrAdmin(req, parsedUrl, 'bot');
    if (!auth.ok) { sendJson(res, auth.statusCode, { error: auth.error }); return; }
    const query = parsedUrl.query;
    let stationId = query.station || query.id;
    if (!stationId) {
      const match = pathname.match(/^\/api\/report-bundle\/([^/]+)\.json$/);
      if (match) stationId = decodeURIComponent(match[1]);
    }
    if (!stationId) stationId = 'Galathura Oya (Ayagama)';
    try {
      const bundle = await renderReportBundle(stationId, String(query.lang || 'si').toLowerCase(), query.force === '1');
      sendJson(res, 200, bundle, { 'Cache-Control': 'private, max-age=120' });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/water-sync' && req.method === 'POST') {
    const auth = authenticateBotOrAdmin(req, parsedUrl, 'sync');
    if (!auth.ok) { sendJson(res, auth.statusCode, { error: auth.error }); return; }
    const settings = getPlatformSettings();
    if (settings.editLocked) {
      sendJson(res, 423, { error: 'Data editing is currently locked by Administrator' });
      return;
    }
    const result = await runSyncCycle(true);
    sendJson(res, 200, { status: 'sync_completed', result });
    return;
  }

  if (pathname === '/api/subscriptions') {
    const auth = authenticateBotOrAdmin(req, parsedUrl, 'bot');
    if (!auth.ok) { sendJson(res, auth.statusCode, { error: auth.error }); return; }
    if (req.method === 'GET') {
      const targetPhone = parsedUrl.query.phone ? String(parsedUrl.query.phone) : null;
      const items = listSubscriptions(targetPhone, { maskPii: !targetPhone });
      sendJson(res, 200, { count: items.length, items });
      return;
    }
    try {
      const body = await readJsonBody(req);
      if (req.method === 'POST') {
        if (body.action === 'set_language' && body.phone && body.lang) {
          const updated = updateSubscriberLanguage(body.phone, body.lang);
          sendJson(res, 200, { status: 'language_updated', updated });
        } else {
          const item = addSubscription(body);
          sendJson(res, 200, { status: 'subscribed', item: { ...item, phone: maskPhone(item.phone), key: undefined } });
        }
      } else {
        const removed = removeSubscription(body);
        sendJson(res, 200, { status: removed ? 'unsubscribed' : 'not_found' });
      }
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/subscriptions/pending-alerts') {
    const auth = authenticateBotOrAdmin(req, parsedUrl, 'bot');
    if (!auth.ok) { sendJson(res, auth.statusCode, { error: auth.error }); return; }
    const pending = getPendingSubscriberAlerts();
    if (parsedUrl.query.markSent === '1') {
      pending.forEach(p => markAlertKeySent(p.alertKey));
    }
    const sanitized = pending.map(p => ({
      ...p,
      subscription: p.subscription ? { ...p.subscription, phone: maskPhone(p.subscription.phone) } : null
    }));
    sendJson(res, 200, { count: sanitized.length, alerts: sanitized });
    return;
  }

  if (pathname === '/api/alerts/dispatch' && req.method === 'POST') {
    const auth = authenticateBotOrAdmin(req, parsedUrl, 'bot');
    if (!auth.ok) { sendJson(res, auth.statusCode, { error: auth.error }); return; }
    try {
      const body = await readJsonBody(req);
      // Backend enforces WHATSAPP_SENDING_ENABLED=false regardless of frontend/caller dryRun flag
      const out = await dispatchPendingAlerts({ dryRun: isWhatsAppSendingEnabled() ? Boolean(body.dryRun) : true, extraContext: body.extraContext || {} });
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  // ===== PUBLIC READ & RENDER ROUTES =====
  if (pathname === '/api/stations') {
    sendJson(res, 200, { count: Object.keys(stations).length, stations });
    return;
  }

  if (pathname === '/api/telemetry') {
    const q = parsedUrl.query;
    const stationId = q.station || q.id || 'Galathura Oya (Ayagama)';
    const lang = String(q.lang || 'si').toLowerCase();
    try {
      const telemetry = await getStationTelemetry(stationId, lang);
      const whatsappMessage = formatRiverWhatsAppMessage(telemetry, lang);
      sendJson(res, 200, { ...telemetry, whatsappMessage }, { 'Cache-Control': 'public, max-age=60' });
    } catch (err) {
      sendJson(res, 404, { error: err.message });
    }
    return;
  }

  if (pathname.startsWith('/api/dashboard')) {
    await handleStationRenderRoute(pathname, parsedUrl, res, '/api/dashboard', 'Dashboard', renderDashboardImage);
    return;
  }
  if (pathname.startsWith('/api/waterlevel')) {
    await handleStationRenderRoute(pathname, parsedUrl, res, '/api/waterlevel', 'WaterLevel A4', renderWaterLevelA4Image);
    return;
  }
  if (pathname.startsWith('/api/datasources')) {
    await handleStationRenderRoute(pathname, parsedUrl, res, '/api/datasources', 'DataSources A4', renderDataSourcesA4Image);
    return;
  }

  if (pathname === '/api/advisory.png' || pathname === '/api/advisory') {
    const q = parsedUrl.query;
    try {
      const buf = await renderAdvisoryImage(String(q.lang || 'si').toLowerCase(), q.level || null, q.district || 'Ratnapura', q.force === '1');
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=120' });
      res.end(buf);
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  if (pathname === '/api/landslide/recent') {
    try {
      const summary = await getRecent24hLandslideSummary(parsedUrl.query.force === '1');
      sendJson(res, 200, summary, { 'Cache-Control': 'public, max-age=300' });
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  if (pathname === '/api/landslide/status') {
    try {
      const status = await getDistrictLandslideStatus(parsedUrl.query.district || 'Ratnapura', {
        dsDivision: parsedUrl.query.dsDivision || null,
        forceRefresh: parsedUrl.query.force === '1'
      });
      sendJson(res, 200, status, { 'Cache-Control': 'public, max-age=300' });
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  if (pathname === '/api/landslide/report.pdf') {
    try {
      const report = await getLatestLandslideReport(parsedUrl.query.force === '1');
      if (!report.pdfBuffer) { sendJson(res, 404, { error: 'Official PDF unavailable', pdfUrl: report.pdfUrl || null }); return; }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': report.pdfBuffer.length, 'Content-Disposition': `inline; filename="${report.pdfFilename}"` });
      res.end(report.pdfBuffer);
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  if (pathname === '/api/landslide/advisory.png') {
    const q = parsedUrl.query;
    try {
      const buf = await renderLandslideAdvisoryImage(q.district || 'Ratnapura', String(q.lang || 'si').toLowerCase(), q.force === '1');
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=120' });
      res.end(buf);
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  if (pathname === '/api/weather/overview') {
    try {
      const overview = await getWeatherOverviewData();
      sendJson(res, 200, overview, { 'Cache-Control': 'public, max-age=300' });
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  // Public Web Dashboard SPA Pages
  const dashboardTabMap = {
    '/dashboard': 'reservoirs',
    '/reservoirs': 'reservoirs',
    '/tanks': 'tanks',
    '/spill-gates': 'spill-gates',
    '/releases': 'releases',
    '/weather': 'weather',
    '/notices': 'notices',
    '/alerts': 'alerts',
    '/history': 'history',
    '/map': 'map'
  };
  if (dashboardTabMap[pathname]) {
    const lang = String(parsedUrl.query.lang || 'si').toLowerCase();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=120' });
    res.end(generateWebDashboardHTML({ initialTab: dashboardTabMap[pathname], initialLang: lang }));
    return;
  }

  const cardPreviewMatch = pathname.match(/^\/(reservoirs|tanks)\/([^/]+)\/card$/);
  if (cardPreviewMatch) {
    const wbId = decodeURIComponent(cardPreviewMatch[2]);
    const lang = String(parsedUrl.query.lang || 'si').toLowerCase();
    const wb = await getWaterbodyById(wbId);
    if (!wb) { res.writeHead(404); res.end('Waterbody not found'); return; }
    const html = wb.id.startsWith('TNK_') ? await generateTankCardHTML(wb, lang) : await generateReservoirCardHTML(wb, lang);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  const profileMatch = pathname.match(/^\/(reservoirs|tanks)\/([^/]+)$/);
  if (profileMatch) {
    const lang = String(parsedUrl.query.lang || 'si').toLowerCase();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(generateWebDashboardHTML({ initialTab: profileMatch[1], initialWaterbodyId: decodeURIComponent(profileMatch[2]), initialLang: lang }));
    return;
  }

  // Reservoir & Tank Public APIs (strict registry filter: master only with auth)
  if (pathname === '/api/reservoirs') {
    const wantMaster = parsedUrl.query.registry === 'master';
    if (wantMaster) {
      const auth = authenticateBotOrAdmin(req, parsedUrl, 'read');
      if (!auth.ok) { sendJson(res, 403, { error: 'Internal Master Registry requires API key or Admin authentication' }); return; }
    }
    sendJson(res, 200, listReservoirs({ ...parsedUrl.query, registry: wantMaster ? 'master' : 'public' }), { 'Cache-Control': 'public, max-age=180' });
    return;
  }

  if (pathname === '/api/tanks') {
    const wantMaster = parsedUrl.query.registry === 'master';
    if (wantMaster) {
      const auth = authenticateBotOrAdmin(req, parsedUrl, 'read');
      if (!auth.ok) { sendJson(res, 403, { error: 'Internal Master Registry requires API key or Admin authentication' }); return; }
    }
    try {
      const data = await listTanks({ ...parsedUrl.query, registry: wantMaster ? 'master' : 'public' });
      sendJson(res, 200, data, { 'Cache-Control': 'public, max-age=300' });
    } catch (err) { sendJson(res, 500, { error: err.message }); }
    return;
  }

  const cardPngMatch = pathname.match(/^\/api\/(?:reservoirs|tanks|waterbodies)\/([^/]+)\/card\.png$/);
  if (cardPngMatch) {
    try {
      const img = await renderWaterbodyCardImage(decodeURIComponent(cardPngMatch[1]), String(parsedUrl.query.lang || 'si').toLowerCase(), parsedUrl.query.force === '1');
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': img.length, 'Cache-Control': 'public, max-age=300' });
      res.end(img);
    } catch (err) { sendJson(res, err.statusCode || 500, { error: err.message }); }
    return;
  }

  const cardPdfMatch = pathname.match(/^\/api\/(?:reservoirs|tanks|waterbodies)\/([^/]+)\/card\.pdf$/);
  if (cardPdfMatch) {
    try {
      const wbId = decodeURIComponent(cardPdfMatch[1]);
      const pdf = await renderWaterbodyCardPdf(wbId, String(parsedUrl.query.lang || 'si').toLowerCase(), parsedUrl.query.force === '1');
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Content-Disposition': `inline; filename="${wbId}_card.pdf"` });
      res.end(pdf);
    } catch (err) { sendJson(res, err.statusCode || 500, { error: err.message }); }
    return;
  }

  const detailMatch = pathname.match(/^\/api\/(?:reservoirs|tanks|waterbodies)\/([^/]+)$/);
  if (detailMatch) {
    const wbId = decodeURIComponent(detailMatch[1]);
    const wb = await getWaterbodyById(wbId);
    if (!wb) { sendJson(res, 404, { error: 'Waterbody not found', id: wbId }); return; }
    if (!wb.hasVerifiedData) {
      const auth = authenticateBotOrAdmin(req, parsedUrl, 'read');
      if (!auth.ok) {
        sendJson(res, 404, { error: 'Waterbody does not have verified monitoring data for Public Monitoring Registry', id: wbId });
        return;
      }
    }
    sendJson(res, 200, wb, { 'Cache-Control': 'public, max-age=180' });
    return;
  }

  if (pathname === '/api/notices') {
    sendJson(res, 200, listNotices(parsedUrl.query), { 'Cache-Control': 'public, max-age=180' });
    return;
  }

  if (pathname === '/api/alerts/feed') {
    let items = listGeneratedNotifications({
      category: parsedUrl.query.category || 'all',
      severity: parsedUrl.query.severity || 'all',
      limit: Number(parsedUrl.query.limit || 80)
    });
    if (items.length === 0) {
      await detectAndGeneratePlatformAlerts();
      items = listGeneratedNotifications({
        category: parsedUrl.query.category || 'all',
        severity: parsedUrl.query.severity || 'all',
        limit: Number(parsedUrl.query.limit || 80)
      });
    }
    // Public endpoint: return sanitized notification cards with ZERO subscriber phones or PII
    sendJson(res, 200, {
      whatsappSendingEnabled: isWhatsAppSendingEnabled(),
      mode: isWhatsAppSendingEnabled() ? 'LIVE_ENABLED' : 'SIMULATION_PREVIEW',
      count: items.length,
      items: items.map(it => ({
        alertId: it.alertId,
        alertType: it.alertType,
        category: it.category,
        severity: it.severity,
        targetType: it.targetType,
        targetId: it.targetId,
        targetName: it.targetName,
        district: it.district,
        sourceName: it.sourceName,
        deliveryMode: it.deliveryMode,
        whatsappSent: Boolean(it.whatsappSent),
        messages: it.messages,
        metadata: it.metadata,
        detectedAt: it.detectedAt,
        updatedAt: it.updatedAt
      }))
    }, { 'Cache-Control': 'public, max-age=60' });
    return;
  }

  if (pathname === '/api/water-sources') {
    sendJson(res, 200, getDataSourcesOverview());
    return;
  }

  sendJson(res, 404, { error: 'Not Found' });
}

const server = http.createServer(handleRequest);
server.requestTimeout = 60000;
server.headersTimeout = 20000;

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`🚀 Gan Thotiya Platform Server running on port ${PORT}`);
    console.log(`   Dashboard: http://localhost:${PORT}/dashboard`);
    console.log(`   Admin UI:  http://localhost:${PORT}/admin`);
    console.log(`   WhatsApp Sending: ${isWhatsAppSendingEnabled() ? 'ENABLED' : 'DISABLED (Simulation / Preview Mode Only)'}`);
    startBackgroundScheduler(() => detectAndGeneratePlatformAlerts());
    prewarmRenderer().catch(() => {});
  });
}

module.exports = { server, handleRequest };
