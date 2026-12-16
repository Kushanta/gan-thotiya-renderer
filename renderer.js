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
let browserInstance = null;
let renderQueue = Promise.resolve();
const memoryCache = new Map();

function enqueueRender(fn) {
  const run = renderQueue.then(fn, fn);
  renderQueue = run.catch(() => {});
  return run;
}

function getCachedEntry(key, forceRefresh) {
  if (forceRefresh || !memoryCache.has(key)) return null;
  const entry = memoryCache.get(key);
  if (Date.now() - entry.timestamp < CACHE_TTL_MS) return entry.value;
  memoryCache.delete(key);
  return null;
}

function setCachedEntry(key, value) {
  memoryCache.set(key, { value, timestamp: Date.now() });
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
      '--hide-scrollbars'
    ]
  };
  if (chromePath) launchOpts.executablePath = chromePath;

  browserInstance = await puppeteer.launch(launchOpts);
  return browserInstance;
}

async function withSerializedPage(fn) {
  return enqueueRender(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      return await fn(page);
    } finally {
      await page.close();
    }
  });
}

async function renderHtmlOnPage(page, html, width, height, scale = 1.5, waitFontsMs = 250) {
  await page.setViewport({ width, height, deviceScaleFactor: scale });
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  if (waitFontsMs > 0) {
    await Promise.race([
      page.evaluate(() => document.fonts && document.fonts.ready),
      new Promise(r => setTimeout(r, waitFontsMs))
    ]);
  }
  return page.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } });
}

async function renderDashboardImage(stationId, lang = 'si', forceRefresh = false) {
  const cacheKey = `dashboard_${stationId}_${lang}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const telemetry = await getStationTelemetry(stationId, lang);
  const html = await generateDashboardHTML(telemetry, lang);
  const buffer = await withSerializedPage(page => renderHtmlOnPage(page, html, 1600, 920, 1.25, 250));

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderA4ReportImage(cachePrefix, stationId, lang, forceRefresh, htmlBuilder) {
  const cacheKey = `${cachePrefix}_${stationId}_${lang}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const telemetry = await getStationTelemetry(stationId, lang);
  const html = htmlBuilder(telemetry, lang);
  const buffer = await withSerializedPage(page => renderHtmlOnPage(page, html, 794, 1123, 1.5, 250));

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderWaterLevelA4Image(stationId, lang = 'si', forceRefresh = false) {
  return renderA4ReportImage('waterlevel_a4', stationId, lang, forceRefresh, generateWaterLevelA4HTML);
}

async function renderDataSourcesA4Image(stationId, lang = 'si', forceRefresh = false) {
  return renderA4ReportImage('datasources_a4', stationId, lang, forceRefresh, generateDataSourcesA4HTML);
}

/**
 * Render all 3 station images (Dashboard + A4 WaterLevel + A4 DataSources)
 * from a SINGLE telemetry fetch and ONE Chromium page to stay fast and OOM-safe.
 */
async function renderReportBundle(stationId, lang = 'si', forceRefresh = false) {
  const bundleKey = `bundle_${stationId}_${lang}`;
  const cached = getCachedEntry(bundleKey, forceRefresh);
  if (cached) return cached;

  const telemetry = await getStationTelemetry(stationId, lang);
  const dashHtml = await generateDashboardHTML(telemetry, lang);
  const wlHtml = generateWaterLevelA4HTML(telemetry, lang);
  const dsHtml = generateDataSourcesA4HTML(telemetry, lang);

  const { dashBuf, wlBuf, dsBuf } = await withSerializedPage(async (page) => {
    const dBuf = await renderHtmlOnPage(page, dashHtml, 1600, 920, 1.25, 300);
    const wBuf = await renderHtmlOnPage(page, wlHtml, 794, 1123, 1.5, 200);
    const sBuf = await renderHtmlOnPage(page, dsHtml, 794, 1123, 1.5, 100);
    return { dashBuf: dBuf, wlBuf: wBuf, dsBuf: sBuf };
  });

  setCachedEntry(`dashboard_${stationId}_${lang}`, dashBuf);
  setCachedEntry(`waterlevel_a4_${stationId}_${lang}`, wlBuf);
  setCachedEntry(`datasources_a4_${stationId}_${lang}`, dsBuf);

  const bundle = {
    telemetry: {
      stationId: telemetry.station.id,
      location: telemetry.station.location,
      district: telemetry.station.district,
      hasOfficialThresholds: telemetry.hasOfficialThresholds,
      thresholds: telemetry.thresholds,
      timestamp: telemetry.timestamp,
      waterLevel: {
        current: telemetry.waterLevel.current,
        updatedAt: telemetry.waterLevel.updatedAt,
        trend: telemetry.waterLevel.trend,
        status: telemetry.waterLevel.status,
        status_si: telemetry.waterLevel.status_si,
        status_ta: telemetry.waterLevel.status_ta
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
  const cacheKey = `advisory_${lang}_${level || 'auto'}_${district}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const html = await generateAdvisoryHTML(lang, level, district);
  const buffer = await withSerializedPage(page => renderHtmlOnPage(page, html, 1600, 900, 1.25, 250));

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderLandslideAdvisoryImage(district = 'Ratnapura', lang = 'si', forceRefresh = false) {
  const status = await getDistrictLandslideStatus(district, forceRefresh);
  const cacheKey = `landslide_adv_${status.district}_${lang}_${status.levelKey}_${status.issued.y}${status.issued.m}${status.issued.d}${status.issued.hour24}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const html = generateCustomAdvisoryHTML(status, lang);
  const buffer = await withSerializedPage(async (page) => {
    await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1.25 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    const tplDir = path.join(__dirname, 'advisory_template');
    await page.addScriptTag({ path: path.join(tplDir, 'vendor', 'react.js') });
    await page.addScriptTag({ path: path.join(tplDir, 'vendor', 'react-dom.js') });
    await page.addScriptTag({ path: path.join(tplDir, 'support.js') });
    await page.waitForSelector('#dc-root .root', { timeout: 6000 });
    await new Promise(r => setTimeout(r, 150));
    return page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1600, height: 900 } });
  });

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderWaterbodyCardImage(waterbodyId, lang = 'si', forceRefresh = false) {
  const cacheKey = `wb_card_${waterbodyId}_${lang}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const wb = await getWaterbodyById(waterbodyId);
  if (!wb) {
    const err = new Error(`Waterbody not found: ${waterbodyId}`);
    err.statusCode = 404;
    throw err;
  }

  const html = wb.id.startsWith('TNK_')
    ? await generateTankCardHTML(wb, lang, { forPrint: true })
    : await generateReservoirCardHTML(wb, lang, { forPrint: true });

  const buffer = await withSerializedPage(async (page) => {
    await page.setViewport({ width: 1080, height: 2160, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 180));
    return page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: 1080, height: 2160 }
    });
  });

  setCachedEntry(cacheKey, buffer);
  return buffer;
}

async function renderWaterbodyCardPdf(waterbodyId, lang = 'si', forceRefresh = false) {
  const cacheKey = `wb_card_pdf_${waterbodyId}_${lang}`;
  const cached = getCachedEntry(cacheKey, forceRefresh);
  if (cached) return cached;

  const wb = await getWaterbodyById(waterbodyId);
  if (!wb) {
    const err = new Error(`Waterbody not found: ${waterbodyId}`);
    err.statusCode = 404;
    throw err;
  }

  const html = wb.id.startsWith('TNK_')
    ? await generateTankCardHTML(wb, lang, { forPrint: true })
    : await generateReservoirCardHTML(wb, lang, { forPrint: true });

  const buffer = await withSerializedPage(async (page) => {
    await page.setViewport({ width: 1080, height: 2160, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 180));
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
