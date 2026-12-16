const puppeteer = require('puppeteer-core');
const { getStationTelemetry } = require('./dataService');
const { generateDashboardHTML } = require('./templateEngine');
const { generateWaterLevelA4HTML, generateDataSourcesA4HTML } = require('./a4ReportEngine');
const { generateAdvisoryHTML } = require('./advisoryEngine');
const { getDistrictLandslideStatus } = require('./landslideService');
const { generateCustomAdvisoryHTML } = require('./landslideTemplateEngine');
const { getWaterbodyById } = require('./reservoirService');
const { generateReservoirCardHTML, generateTankCardHTML } = require('./reservoirCardEngine');
const path = require('path');
const fs = require('fs');

const CACHE_TTL_MS = 120 * 1000;
const MAX_CACHE_ENTRIES = 250;
let browserInstance = null;
let sharedPage = null;
let renderQueue = Promise.resolve();
const memoryCache = new Map();

const perfStats = {
  durationsMs: [],
  cacheHits: 0,
  cacheMisses: 0,
  lastRenderMs: null
};

function recordRenderDuration(ms) {
  perfStats.lastRenderMs = ms;
  perfStats.durationsMs.push(ms);
  if (perfStats.durationsMs.length > 200) {
    perfStats.durationsMs.shift();
  }
}

function getRenderPerformanceStats() {
  const sorted = [...perfStats.durationsMs].sort((a, b) => a - b);
  const pickPercentile = (p) => {
    if (!sorted.length) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Math.round(sorted[idx] * 100) / 100;
  };
  return {
    totalRenders: sorted.length,
    cacheHits: perfStats.cacheHits,
    cacheMisses: perfStats.cacheMisses,
    p50Ms: pickPercentile(50),
    p95Ms: pickPercentile(95),
    maxMs: sorted.length ? Math.round(sorted[sorted.length - 1] * 100) / 100 : 0,
    lastRenderMs: perfStats.lastRenderMs
  };
}

function enqueueRender(fn) {
  const run = renderQueue.then(fn, fn);
  renderQueue = run.catch(() => {});
  return run;
}

function getCachedEntry(key, forceRefresh) {
  if (forceRefresh || !memoryCache.has(key)) {
    perfStats.cacheMisses++;
    return null;
  }
  const entry = memoryCache.get(key);
  if (Date.now() - entry.timestamp < CACHE_TTL_MS) {
    perfStats.cacheHits++;
    return entry.value;
  }
  memoryCache.delete(key);
  perfStats.cacheMisses++;
  return null;
}

function setCachedEntry(key, value) {
  if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { value, timestamp: Date.now() });
}

function buildStationImageCacheKey(prefix, telemetry, lang) {
  const stId = telemetry?.station?.id || 'unknown';
  const obsTs = telemetry?.waterLevel?.observationAtUtc || telemetry?.timestamp || 'no_ts';
  const bulletinId = telemetry?.landslide?.messageId || telemetry?.landslide?.statusState || 'no_bulletin';
  return `${prefix}::${stId}::${obsTs}::${lang}::${bulletinId}`;
}

async function getBrowser() {
  if (browserInstance && browserInstance.connected) {
    return browserInstance;
  }

  let chromePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (!chromePath) {
    const candidates = process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
        ]
      : [
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/google-chrome-stable',
          '/usr/bin/google-chrome'
        ];
    for (const p of candidates) {
      if (fs.existsSync(p)) { chromePath = p; break; }
    }
  }

  const launchOpts = {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--font-render-hinting=none',
      '--hide-scrollbars',
      '--disable-extensions',
      '--disable-background-networking'
    ]
  };
  if (chromePath) launchOpts.executablePath = chromePath;

  browserInstance = await puppeteer.launch(launchOpts);
  sharedPage = null;
  return browserInstance;
}

async function getWarmPage() {
  const browser = await getBrowser();
  if (sharedPage && !sharedPage.isClosed()) {
    return sharedPage;
  }
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = req.url();
    // Strictly block external HTTP requests during screenshot generation so fonts/tiles never stall rendering
    if (/^https?:\/\//i.test(u) && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::|\/|$)/i.test(u)) {
      req.abort().catch(() => {});
    } else {
      req.continue().catch(() => {});
    }
  });
  sharedPage = page;
  return sharedPage;
}

async function withSerializedPage(fn) {
  return enqueueRender(async () => {
    const page = await getWarmPage();
    try {
      return await fn(page);
    } catch (err) {
      if (sharedPage && !sharedPage.isClosed()) {
        await sharedPage.close().catch(() => {});
      }
      sharedPage = null;
      throw err;
    }
  });
}

async function closeRenderer() {
  if (sharedPage && !sharedPage.isClosed()) {
    await sharedPage.close().catch(() => {});
  }
  sharedPage = null;
  if (browserInstance) {
    await browserInstance.close().catch(() => {});
  }
  browserInstance = null;
}

async function prewarmRenderer() {
  try {
    await withSerializedPage(async (page) => {
      await page.setViewport({ width: 1600, height: 920, deviceScaleFactor: 1.25 });
      await page.setContent('<!doctype html><html><body style="font-family:Nirmala UI,Noto Sans Sinhala,sans-serif">ගං තොටියා warm</body></html>', { waitUntil: 'domcontentloaded' });
    });
    return true;
  } catch (e) {
    return false;
  }
}

async function renderHtmlOnPage(page, html, width, height, scale = 1.25) {
  await page.setViewport({ width, height, deviceScaleFactor: scale });
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  return page.screenshot({
    type: 'png',
    optimizeForSpeed: true,
    clip: { x: 0, y: 0, width, height }
  });
}

async function renderDashboardImageFromTelemetry(telemetry, lang = 'si', forceRefresh = false) {
  const cacheKey = buildStationImageCacheKey('dashboard', telemetry, lang);
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const t0 = performance.now();
  const html = await generateDashboardHTML(telemetry, lang);
  const buffer = await withSerializedPage(page => renderHtmlOnPage(page, html, 1600, 920, 1.25));
  recordRenderDuration(Math.round((performance.now() - t0) * 100) / 100);

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderDashboardImage(stationId, lang = 'si', forceRefresh = false, overrides = {}) {
  const telemetry = await getStationTelemetry(stationId, lang, overrides);
  return renderDashboardImageFromTelemetry(telemetry, lang, forceRefresh);
}

async function renderA4ReportImage(cachePrefix, stationId, lang, forceRefresh, htmlBuilder, overrides = {}) {
  const telemetry = await getStationTelemetry(stationId, lang, overrides);
  const cacheKey = buildStationImageCacheKey(cachePrefix, telemetry, lang);
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const t0 = performance.now();
  const html = htmlBuilder(telemetry, lang);
  const buffer = await withSerializedPage(page => renderHtmlOnPage(page, html, 794, 1123, 1.25));
  recordRenderDuration(Math.round((performance.now() - t0) * 100) / 100);

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderWaterLevelA4Image(stationId, lang = 'si', forceRefresh = false, overrides = {}) {
  return renderA4ReportImage('waterlevel_a4', stationId, lang, forceRefresh, generateWaterLevelA4HTML, overrides);
}

async function renderDataSourcesA4Image(stationId, lang = 'si', forceRefresh = false, overrides = {}) {
  return renderA4ReportImage('datasources_a4', stationId, lang, forceRefresh, generateDataSourcesA4HTML, overrides);
}

/**
 * Render all 3 station images (Dashboard + A4 WaterLevel + A4 DataSources)
 * from a SINGLE telemetry fetch and ONE warm Chromium page.
 */
async function renderReportBundle(stationId, lang = 'si', forceRefresh = false, overrides = {}) {
  const telemetry = await getStationTelemetry(stationId, lang, overrides);
  const bundleKey = buildStationImageCacheKey('bundle', telemetry, lang);
  const cached = getCachedEntry(bundleKey, forceRefresh);
  if (cached) return cached;

  const t0 = performance.now();
  const dashHtml = await generateDashboardHTML(telemetry, lang);
  const wlHtml = generateWaterLevelA4HTML(telemetry, lang);
  const dsHtml = generateDataSourcesA4HTML(telemetry, lang);

  const { dashBuf, wlBuf, dsBuf } = await withSerializedPage(async (page) => {
    const dBuf = await renderHtmlOnPage(page, dashHtml, 1600, 920, 1.25);
    const wBuf = await renderHtmlOnPage(page, wlHtml, 794, 1123, 1.25);
    const sBuf = await renderHtmlOnPage(page, dsHtml, 794, 1123, 1.25);
    return { dashBuf: dBuf, wlBuf: wBuf, dsBuf: sBuf };
  });
  recordRenderDuration(Math.round((performance.now() - t0) * 100) / 100);

  setCachedEntry(buildStationImageCacheKey('dashboard', telemetry, lang), dashBuf);
  setCachedEntry(buildStationImageCacheKey('waterlevel_a4', telemetry, lang), wlBuf);
  setCachedEntry(buildStationImageCacheKey('datasources_a4', telemetry, lang), dsBuf);

  const bundle = {
    telemetry: {
      stationId: telemetry.station.id,
      location: telemetry.station.location,
      district: telemetry.station.district,
      dsDivision: telemetry.station.dsDivision,
      hasOfficialThresholds: telemetry.hasOfficialThresholds,
      thresholds: telemetry.thresholds,
      timestamp: telemetry.timestamp,
      timestamps: telemetry.timestamps,
      waterLevel: {
        current: telemetry.waterLevel.current,
        displayValue: telemetry.waterLevel.displayValue,
        hasData: telemetry.waterLevel.hasData,
        isStale: telemetry.waterLevel.isStale,
        freshnessStatus: telemetry.waterLevel.freshnessStatus,
        sourceName: telemetry.waterLevel.sourceName,
        updatedAt: telemetry.waterLevel.updatedAt,
        observationAtUtc: telemetry.waterLevel.observationAtUtc,
        trend: telemetry.waterLevel.trend,
        status: telemetry.waterLevel.status,
        status_si: telemetry.waterLevel.status_si,
        status_ta: telemetry.waterLevel.status_ta
      },
      landslide: telemetry.landslide,
      weather: {
        rainfall24h: telemetry.weather.rainfall24h,
        sourceName: telemetry.weather.sourceName
      }
    },
    images: {
      dashboard: dashBuf.toString('base64'),
      waterlevel: wlBuf.toString('base64'),
      datasources: dsBuf.toString('base64')
    }
  };

  setCachedEntry(bundleKey, bundle);
  return bundle;
}

async function renderAdvisoryImage(lang = 'si', level = null, district = 'Ratnapura', forceRefresh = false) {
  const hourBucket = new Date().toISOString().slice(0, 13);
  const cacheKey = `advisory::${lang}::${level || 'auto'}::${district}::${hourBucket}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const t0 = performance.now();
  const html = await generateAdvisoryHTML(lang, level, district);
  const buffer = await withSerializedPage(page => renderHtmlOnPage(page, html, 1600, 900, 1.25));
  recordRenderDuration(Math.round((performance.now() - t0) * 100) / 100);

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderLandslideAdvisoryImage(district = 'Ratnapura', lang = 'si', forceRefresh = false) {
  const status = await getDistrictLandslideStatus(district, forceRefresh);
  const cacheKey = `landslide_adv::${status.district}::${lang}::${status.status}::${status.levelKey}::${status.messageId || 'none'}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const t0 = performance.now();
  const html = generateCustomAdvisoryHTML(status, lang);
  const buffer = await withSerializedPage(async (page) => {
    await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1.25 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    const tplDir = path.join(__dirname, 'advisory_template');
    await page.addScriptTag({ path: path.join(tplDir, 'vendor', 'react.js') });
    await page.addScriptTag({ path: path.join(tplDir, 'vendor', 'react-dom.js') });
    await page.addScriptTag({ path: path.join(tplDir, 'support.js') });
    await page.waitForSelector('#dc-root .root', { timeout: 6000 });
    return page.screenshot({ type: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: 1600, height: 900 } });
  });
  recordRenderDuration(Math.round((performance.now() - t0) * 100) / 100);

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderWaterbodyCardImage(waterbodyId, lang = 'si', forceRefresh = false) {
  const wb = await getWaterbodyById(waterbodyId);
  if (!wb) {
    const err = new Error(`Waterbody not found: ${waterbodyId}`);
    err.statusCode = 404;
    throw err;
  }
  const obsTs = wb.reading?.readingTimestamp || wb.reading?.publicationDate || 'no_ts';
  const cacheKey = `wb_card::${waterbodyId}::${obsTs}::${lang}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const t0 = performance.now();
  const html = wb.id.startsWith('TNK_')
    ? await generateTankCardHTML(wb, lang, { forPrint: true })
    : await generateReservoirCardHTML(wb, lang, { forPrint: true });

  const buffer = await withSerializedPage(async (page) => {
    await page.setViewport({ width: 1080, height: 2160, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    return page.screenshot({
      type: 'png',
      optimizeForSpeed: true,
      clip: { x: 0, y: 0, width: 1080, height: 2160 }
    });
  });
  recordRenderDuration(Math.round((performance.now() - t0) * 100) / 100);

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderWaterbodyCardPdf(waterbodyId, lang = 'si', forceRefresh = false) {
  const wb = await getWaterbodyById(waterbodyId);
  if (!wb) {
    const err = new Error(`Waterbody not found: ${waterbodyId}`);
    err.statusCode = 404;
    throw err;
  }
  const obsTs = wb.reading?.readingTimestamp || wb.reading?.publicationDate || 'no_ts';
  const cacheKey = `wb_card_pdf::${waterbodyId}::${obsTs}::${lang}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const html = wb.id.startsWith('TNK_')
    ? await generateTankCardHTML(wb, lang, { forPrint: true })
    : await generateReservoirCardHTML(wb, lang, { forPrint: true });

  const buffer = await withSerializedPage(async (page) => {
    await page.setViewport({ width: 1080, height: 2160, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    return page.pdf({
      width: '1080px',
      height: '2160px',
      printBackground: true,
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' }
    });
  });

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

module.exports = {
  buildStationImageCacheKey,
  getRenderPerformanceStats,
  prewarmRenderer,
  closeRenderer,
  renderDashboardImageFromTelemetry,
  renderDashboardImage,
  renderWaterLevelA4Image,
  renderDataSourcesA4Image,
  renderReportBundle,
  renderAdvisoryImage,
  renderLandslideAdvisoryImage,
  renderWaterbodyCardImage,
  renderWaterbodyCardPdf,
  getBrowser
};
