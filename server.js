const http = require('http');
const url = require('url');
const crypto = require('crypto');
const {
  renderDashboardImage,
  renderWaterLevelA4Image,
  renderDataSourcesA4Image,
  renderReportBundle,
  renderAdvisoryImage,
  renderLandslideAdvisoryImage,
  renderWaterbodyCardImage
} = require('./renderer');
const { getLatestLandslideReport, getDistrictLandslideStatus, getRecent24hLandslideSummary } = require('./landslideService');
const {
  startBackgroundScheduler,
  runSyncCycle,
  listReservoirs,
  listTanks,
  getWaterbodyById,
  listNotices,
  getDataSourcesOverview,
  getPendingSubscriberAlerts,
  markAlertKeySent
} = require('./reservoirService');
const { addSubscription, removeSubscription, listSubscriptions } = require('./reservoirDb');
const { generateWebDashboardHTML } = require('./webDashboardEngine');
const stations = require('./stations.json');

const PORT = process.env.PORT || 5050;
const RENDERER_API_KEY = process.env.RENDERER_API_KEY || '';
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_PER_MIN || 60);
const ipHits = new Map();

function applySecurityHeaders(res) {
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

function isRateLimited(ip) {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now > entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_MAX;
}

function isAuthorized(req, query) {
  if (!RENDERER_API_KEY) return true;
  const provided = String(req.headers['x-api-key'] || (query && query.api_key) || '');
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(RENDERER_API_KEY, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleStationRenderRoute(pathname, parsedUrl, res, prefix, label, renderFn) {
  const query = parsedUrl.query;
  let stationId = query.station || query.id;

  if (!stationId) {
    const match = pathname.match(new RegExp(`^${prefix}/([^/]+)\\.png$`));
    if (match) {
      stationId = decodeURIComponent(match[1]);
    }
  }
  if (!stationId) {
    stationId = 'Galathura Oya (Ayagama)';
  }

  const lang = (query.lang || 'si').toLowerCase();
  const force = query.force === '1' || query.force === 'true';

  console.log(`[${new Date().toISOString()}] ${label} request for station "${stationId}" (lang: ${lang})`);
  try {
    const start = Date.now();
    const imageBuffer = await renderFn(stationId, lang, force);
    const elapsed = Date.now() - start;

    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': imageBuffer.length,
      'Cache-Control': 'public, max-age=120',
      'X-Render-Time-Ms': elapsed.toString()
    });
    res.end(imageBuffer);
    console.log(`[${new Date().toISOString()}] ✅ ${label} rendered ${imageBuffer.length} bytes in ${elapsed}ms`);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] ❌ ${label} render error:`, err);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message }));
  }
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;

  // Security & CORS headers
  applySecurityHeaders(res);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  // Health check (public for Render uptime monitor)
  if (pathname === '/' || pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      service: 'Gan Thotiya Telemetry Renderer',
      status: 'online',
      authEnabled: Boolean(RENDERER_API_KEY),
      stationsAvailable: Object.keys(stations).length / 2,
      timestamp: new Date().toISOString()
    }));
    return;
  }

  // Rate limiting & API key check on /api/* routes
  if (pathname.startsWith('/api/')) {
    const clientIp = getClientIp(req);
    if (isRateLimited(clientIp)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
      res.end(JSON.stringify({ error: 'Too many requests. Please try again later.' }));
      return;
    }
    if (!isAuthorized(req, parsedUrl.query)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized: invalid or missing API key' }));
      return;
    }
  }

  // List stations
  if (pathname === '/api/stations') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      count: Object.keys(stations).length,
      stations: stations
    }));
    return;
  }

  // Render single-pass JSON bundle (telemetry + all 3 base64 PNGs): /api/report-bundle/:stationId.json?lang=si
  if (pathname.startsWith('/api/report-bundle')) {
    const query = parsedUrl.query;
    let stationId = query.station || query.id;
    if (!stationId) {
      const match = pathname.match(/^\/api\/report-bundle\/([^/]+)\.json$/);
      if (match) stationId = decodeURIComponent(match[1]);
    }
    if (!stationId) stationId = 'Galathura Oya (Ayagama)';

    const lang = (query.lang || 'si').toLowerCase();
    const force = query.force === '1' || query.force === 'true';

    console.log(`[${new Date().toISOString()}] Report bundle request for station "${stationId}" (lang: ${lang})`);
    try {
      const start = Date.now();
      const bundle = await renderReportBundle(stationId, lang, force);
      const bodyStr = JSON.stringify(bundle);
      const elapsed = Date.now() - start;

      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr, 'utf8'),
        'Cache-Control': 'public, max-age=120',
        'X-Render-Time-Ms': elapsed.toString()
      });
      res.end(bodyStr);
      console.log(`[${new Date().toISOString()}] ✅ Bundle rendered (${bodyStr.length} bytes in ${elapsed}ms)`);
    } catch (err) {
      console.error(`[${new Date().toISOString()}] ❌ Bundle render error:`, err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Render Dashboard Image: /api/dashboard.png?station=...&lang=si or /api/dashboard/:stationId.png
  if (pathname.startsWith('/api/dashboard')) {
    await handleStationRenderRoute(pathname, parsedUrl, res, '/api/dashboard', 'Dashboard', renderDashboardImage);
    return;
  }

  // Render Water Level A4 Report Image: /api/waterlevel.png?station=...&lang=si or /api/waterlevel/:stationId.png
  if (pathname.startsWith('/api/waterlevel')) {
    await handleStationRenderRoute(pathname, parsedUrl, res, '/api/waterlevel', 'WaterLevel A4', renderWaterLevelA4Image);
    return;
  }

  // Render Data Sources A4 Image: /api/datasources.png?station=...&lang=si or /api/datasources/:stationId.png
  if (pathname.startsWith('/api/datasources')) {
    await handleStationRenderRoute(pathname, parsedUrl, res, '/api/datasources', 'DataSources A4', renderDataSourcesA4Image);
    return;
  }

  // Render Heavy Rain Advisory Map: /api/advisory.png?lang=si&district=Ratnapura
  if (pathname === '/api/advisory.png' || pathname === '/api/advisory') {
    const query = parsedUrl.query;
    const lang = (query.lang || 'si').toLowerCase();
    const level = query.level || null;
    const district = query.district || 'Ratnapura';
    const force = query.force === '1' || query.force === 'true';

    console.log(`[${new Date().toISOString()}] Advisory map request (lang: ${lang}, district: ${district})`);
    try {
      const start = Date.now();
      const imageBuffer = await renderAdvisoryImage(lang, level, district, force);
      const elapsed = Date.now() - start;

      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': imageBuffer.length,
        'Cache-Control': 'public, max-age=120',
        'X-Render-Time-Ms': elapsed.toString()
      });
      res.end(imageBuffer);
      console.log(`[${new Date().toISOString()}] ✅ Advisory map rendered (${imageBuffer.length} bytes in ${elapsed}ms)`);
    } catch (err) {
      console.error(`[${new Date().toISOString()}] ❌ Advisory render error:`, err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Past 24h Landslide Bulletins & National Summary: /api/landslide/recent
  if (pathname === '/api/landslide/recent') {
    const query = parsedUrl.query;
    const force = query.force === '1' || query.force === 'true';
    try {
      const summary = await getRecent24hLandslideSummary(force);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      res.end(JSON.stringify(summary));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Official NBRO/DMC Landslide Warning JSON Status: /api/landslide/status?district=Ratnapura
  if (pathname === '/api/landslide/status') {
    const query = parsedUrl.query;
    const district = query.district || 'Ratnapura';
    const force = query.force === '1' || query.force === 'true';
    try {
      const status = await getDistrictLandslideStatus(district, force);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      res.end(JSON.stringify(status));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Official NBRO/DMC Landslide Warning PDF Stream: /api/landslide/report.pdf
  if (pathname === '/api/landslide/report.pdf') {
    const query = parsedUrl.query;
    const force = query.force === '1' || query.force === 'true';
    try {
      const report = await getLatestLandslideReport(force);
      if (!report.pdfBuffer) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Official PDF unavailable', pdfUrl: report.pdfUrl || null }));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Length': report.pdfBuffer.length,
        'Content-Disposition': `inline; filename="${report.pdfFilename}"`,
        'Cache-Control': 'public, max-age=300'
      });
      res.end(report.pdfBuffer);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Custom HTML/React NBRO/DMC Landslide Advisory Image: /api/landslide/advisory.png?district=Ratnapura&lang=si
  if (pathname === '/api/landslide/advisory.png') {
    const query = parsedUrl.query;
    const district = query.district || 'Ratnapura';
    const lang = (query.lang || 'si').toLowerCase();
    const force = query.force === '1' || query.force === 'true';
    console.log(`[${new Date().toISOString()}] Landslide advisory render (district: ${district}, lang: ${lang})`);
    try {
      const start = Date.now();
      const imageBuffer = await renderLandslideAdvisoryImage(district, lang, force);
      const elapsed = Date.now() - start;
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': imageBuffer.length,
        'Cache-Control': 'public, max-age=120',
        'X-Render-Time-Ms': elapsed.toString()
      });
      res.end(imageBuffer);
      console.log(`[${new Date().toISOString()}] ✅ Landslide advisory rendered (${imageBuffer.length} bytes in ${elapsed}ms)`);
    } catch (err) {
      console.error(`[${new Date().toISOString()}] ❌ Landslide render error:`, err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // ===== NATIONAL RESERVOIR & TANK MONITORING WEB DASHBOARD PAGES =====
  const dashboardTabMap = {
    '/dashboard': 'reservoirs',
    '/reservoirs': 'reservoirs',
    '/tanks': 'tanks',
    '/spill-gates': 'spill-gates',
    '/releases': 'releases',
    '/notices': 'notices',
    '/history': 'history',
    '/map': 'map'
  };
  if (dashboardTabMap[pathname]) {
    const lang = (parsedUrl.query.lang || 'si').toLowerCase();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=120' });
    res.end(generateWebDashboardHTML({ initialTab: dashboardTabMap[pathname], initialLang: lang }));
    return;
  }
  const profileMatch = pathname.match(/^\/(reservoirs|tanks)\/([^/]+)$/);
  if (profileMatch) {
    const lang = (parsedUrl.query.lang || 'si').toLowerCase();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(generateWebDashboardHTML({
      initialTab: profileMatch[1],
      initialWaterbodyId: decodeURIComponent(profileMatch[2]),
      initialLang: lang
    }));
    return;
  }

  // ===== RESERVOIR & TANK API ENDPOINTS =====
  if (pathname === '/api/reservoirs') {
    const data = listReservoirs(parsedUrl.query);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=180' });
    res.end(JSON.stringify(data));
    return;
  }

  if (pathname === '/api/tanks') {
    try {
      const data = await listTanks(parsedUrl.query);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  const cardMatch = pathname.match(/^\/api\/(?:reservoirs|tanks|waterbodies)\/([^/]+)\/card\.png$/);
  if (cardMatch) {
    const wbId = decodeURIComponent(cardMatch[1]);
    const lang = (parsedUrl.query.lang || 'si').toLowerCase();
    const force = parsedUrl.query.force === '1' || parsedUrl.query.force === 'true';
    try {
      const img = await renderWaterbodyCardImage(wbId, lang, force);
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': img.length, 'Cache-Control': 'public, max-age=300' });
      res.end(img);
    } catch (err) {
      res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  const detailMatch = pathname.match(/^\/api\/(?:reservoirs|tanks|waterbodies)\/([^/]+)$/);
  if (detailMatch) {
    const wbId = decodeURIComponent(detailMatch[1]);
    const wb = await getWaterbodyById(wbId);
    if (!wb) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Waterbody not found', id: wbId }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=180' });
    res.end(JSON.stringify(wb));
    return;
  }

  if (pathname === '/api/notices') {
    const data = listNotices(parsedUrl.query);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=180' });
    res.end(JSON.stringify(data));
    return;
  }

  if (pathname === '/api/water-sources') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(getDataSourcesOverview()));
    return;
  }

  if (pathname === '/api/water-sync' && req.method === 'POST') {
    runSyncCycle(true).catch(() => {});
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'sync_started' }));
    return;
  }

  if (pathname === '/api/subscriptions') {
    if (req.method === 'GET') {
      const items = listSubscriptions(parsedUrl.query.phone || null);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ count: items.length, items }));
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size <= 16384) chunks.push(c);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (req.method === 'POST') {
          const item = addSubscription(body);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'subscribed', item }));
        } else {
          const removed = removeSubscription(body);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: removed ? 'unsubscribed' : 'not_found' }));
        }
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (pathname === '/api/subscriptions/pending-alerts') {
    const pending = getPendingSubscriberAlerts();
    if (parsedUrl.query.markSent === '1') {
      pending.forEach(p => markAlertKeySent(p.alertKey));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ count: pending.length, alerts: pending }));
    return;
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(PORT, () => {
  console.log(`🚀 Gan Thotiya Telemetry Server running on port ${PORT}`);
  console.log(`   Endpoint: http://localhost:${PORT}/api/dashboard.png?station=Galathura%20Oya%20(Ayagama)&lang=si`);
  console.log(`   Web Dashboard: http://localhost:${PORT}/dashboard`);
  startBackgroundScheduler();
});
