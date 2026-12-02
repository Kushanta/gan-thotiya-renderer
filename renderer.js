const puppeteer = require('puppeteer-core');
const { getStationTelemetry } = require('./dataService');
const { generateDashboardHTML } = require('./templateEngine');
const { generateWaterLevelA4HTML, generateDataSourcesA4HTML } = require('./a4ReportEngine');
const { generateAdvisoryHTML } = require('./advisoryEngine');
const { getDistrictLandslideStatus } = require('./landslideService');
const { generateCustomAdvisoryHTML } = require('./landslideTemplateEngine');
const path = require('path');
const fs = require('fs');

let browserInstance = null;
const memoryCache = new Map(); // 5-minute memory cache: key -> { buffer, timestamp }

async function getBrowser() {
  if (browserInstance && browserInstance.connected) {
    return browserInstance;
  }

  let chromePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (!chromePath) {
    if (process.platform === 'win32') {
      const candidates = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) { chromePath = p; break; }
      }
    } else {
      const linuxCandidates = [
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/google-chrome'
      ];
      for (const p of linuxCandidates) {
        if (fs.existsSync(p)) { chromePath = p; break; }
      }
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
  if (chromePath) {
    launchOpts.executablePath = chromePath;
  }

  browserInstance = await puppeteer.launch(launchOpts);
  return browserInstance;
}

async function renderDashboardImage(stationId, lang = 'si', forceRefresh = false) {
  const cacheKey = `${stationId}_${lang}`;
  const now = Date.now();

  // Check 5-minute cache
  if (!forceRefresh && memoryCache.has(cacheKey)) {
    const cached = memoryCache.get(cacheKey);
    if (now - cached.timestamp < 300 * 1000) {
      return cached.buffer;
    }
  }

  // Fetch telemetry & generate HTML
  const telemetry = await getStationTelemetry(stationId, lang);
  const html = await generateDashboardHTML(telemetry, lang);

  const browser = await getBrowser();
  const page = await browser.newPage();
  
  try {
    await page.setViewport({ width: 1600, height: 920, deviceScaleFactor: 1.5 }); // Crisp HD
    await page.setContent(html, { waitUntil: 'domcontentloaded' });

    const buffer = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: 1600, height: 920 }
    });

    memoryCache.set(cacheKey, { buffer, timestamp: now });
    return buffer;
  } finally {
    await page.close();
  }
}

async function renderAdvisoryImage(lang = 'si', level = null, district = 'Ratnapura', forceRefresh = false) {
  const cacheKey = `advisory_${lang}_${level || 'auto'}_${district}`;
  const now = Date.now();

  if (!forceRefresh && memoryCache.has(cacheKey)) {
    const cached = memoryCache.get(cacheKey);
    if (now - cached.timestamp < 300 * 1000) {
      return cached.buffer;
    }
  }

  const html = await generateAdvisoryHTML(lang, level, district);
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1.5 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });

    const buffer = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: 1600, height: 900 }
    });

    memoryCache.set(cacheKey, { buffer, timestamp: now });
    return buffer;
  } finally {
    await page.close();
  }
}

async function renderLandslideAdvisoryImage(district = 'Ratnapura', lang = 'si', forceRefresh = false) {
  const status = await getDistrictLandslideStatus(district, forceRefresh);
  const cacheKey = `landslide_adv_${status.district}_${lang}_${status.levelKey}_${status.issued.y}${status.issued.m}${status.issued.d}${status.issued.hour24}`;
  const now = Date.now();

  if (!forceRefresh && memoryCache.has(cacheKey)) {
    const cached = memoryCache.get(cacheKey);
    if (now - cached.timestamp < 300 * 1000) {
      return cached.buffer;
    }
  }

  const html = generateCustomAdvisoryHTML(status, lang);
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1.5 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    const tplDir = path.join(__dirname, 'advisory_template');
    await page.addScriptTag({ path: path.join(tplDir, 'vendor', 'react.js') });
    await page.addScriptTag({ path: path.join(tplDir, 'vendor', 'react-dom.js') });
    await page.addScriptTag({ path: path.join(tplDir, 'support.js') });
    await page.waitForSelector('#dc-root .root', { timeout: 6000 });
    await new Promise(r => setTimeout(r, 150));

    const buffer = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: 1600, height: 900 }
    });

    memoryCache.set(cacheKey, { buffer, timestamp: now });
    return buffer;
  } finally {
    await page.close();
  }
}

async function renderA4ReportImage(cachePrefix, stationId, lang, forceRefresh, htmlBuilder) {
  const cacheKey = `${cachePrefix}_${stationId}_${lang}`;
  const now = Date.now();

  if (!forceRefresh && memoryCache.has(cacheKey)) {
    const cached = memoryCache.get(cacheKey);
    if (now - cached.timestamp < 300 * 1000) {
      return cached.buffer;
    }
  }

  const telemetry = await getStationTelemetry(stationId, lang);
  const html = htmlBuilder(telemetry, lang);
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await Promise.race([
      page.evaluate(() => document.fonts && document.fonts.ready),
      new Promise(r => setTimeout(r, 1500))
    ]);

    const buffer = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: 794, height: 1123 }
    });

    memoryCache.set(cacheKey, { buffer, timestamp: now });
    return buffer;
  } finally {
    await page.close();
  }
}

async function renderWaterLevelA4Image(stationId, lang = 'si', forceRefresh = false) {
  return renderA4ReportImage('waterlevel_a4', stationId, lang, forceRefresh, generateWaterLevelA4HTML);
}

async function renderDataSourcesA4Image(stationId, lang = 'si', forceRefresh = false) {
  return renderA4ReportImage('datasources_a4', stationId, lang, forceRefresh, generateDataSourcesA4HTML);
}

module.exports = {
  renderDashboardImage,
  renderWaterLevelA4Image,
  renderDataSourcesA4Image,
  renderAdvisoryImage,
  renderLandslideAdvisoryImage,
  getBrowser
};
