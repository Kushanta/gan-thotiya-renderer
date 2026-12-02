const http = require('http');
const url = require('url');
const { renderDashboardImage, renderAdvisoryImage, renderLandslideAdvisoryImage } = require('./renderer');
const { getLatestLandslideReport, getDistrictLandslideStatus, getRecent24hLandslideSummary } = require('./landslideService');
const stations = require('./stations.json');

const PORT = process.env.PORT || 5050;

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Health check
  if (pathname === '/' || pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      service: 'Gan Thotiya Telemetry Renderer',
      status: 'online',
      stationsAvailable: Object.keys(stations).length / 2,
      timestamp: new Date().toISOString()
    }));
    return;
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

  // Render Dashboard Image: /api/dashboard.png?station=...&lang=si
  // Or /api/dashboard/:stationId.png
  if (pathname.startsWith('/api/dashboard')) {
    const query = parsedUrl.query;
    let stationId = query.station || query.id;

    if (!stationId) {
      // Check pathname regex: /api/dashboard/:stationId.png
      const match = pathname.match(/\/api\/dashboard\/([^/]+)\.png/);
      if (match) {
        stationId = decodeURIComponent(match[1]);
      }
    }

    if (!stationId) {
      stationId = 'Galathura Oya (Ayagama)'; // default
    }

    const lang = (query.lang || 'si').toLowerCase();
    const force = query.force === '1' || query.force === 'true';

    console.log(`[${new Date().toISOString()}] Render request for station "${stationId}" (lang: ${lang})`);

    try {
      const start = Date.now();
      const imageBuffer = await renderDashboardImage(stationId, lang, force);
      const elapsed = Date.now() - start;

      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': imageBuffer.length,
        'Cache-Control': 'public, max-age=300', // 5-minute CDN caching
        'X-Render-Time-Ms': elapsed.toString()
      });
      res.end(imageBuffer);
      console.log(`[${new Date().toISOString()}] ✅ Rendered ${imageBuffer.length} bytes in ${elapsed}ms`);
    } catch (err) {
      console.error(`[${new Date().toISOString()}] ❌ Render error:`, err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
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
        'Cache-Control': 'public, max-age=300',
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
        'Cache-Control': 'public, max-age=300',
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

  // 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(PORT, () => {
  console.log(`🚀 Gan Thotiya Telemetry Server running on port ${PORT}`);
  console.log(`   Endpoint: http://localhost:${PORT}/api/dashboard.png?station=Galathura%20Oya%20(Ayagama)&lang=si`);
});
