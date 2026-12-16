const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CACHE_DIR = path.join(__dirname, 'cache', 'maps');

function getTileCoords(lat, lon, zoom = 13) {
  const latRad = lat * Math.PI / 180;
  const n = Math.pow(2, zoom);
  const xExact = (lon + 180) / 360 * n;
  const yExact = (1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2 * n;
  const xTile = Math.floor(xExact);
  const yTile = Math.floor(yExact);

  return { zoom, xExact, yExact, xTile, yTile };
}

function escapeMapText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isAuthorizedTileTemplate(template) {
  if (!template || typeof template !== 'string') return false;
  const trimmed = template.trim();
  if (!trimmed.includes('{z}') || !trimmed.includes('{x}') || !trimmed.includes('{y}')) return false;
  // Compliance safeguard (AUDIT-007): never bulk-scrape public tile.openstreetmap.org
  if (/\/\/([a-z]\.)?tile\.openstreetmap\.org\b/i.test(trimmed)) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function downloadAuthorizedTile(z, x, y) {
  return new Promise((resolve) => {
    const template = process.env.MAP_TILE_URL_TEMPLATE;
    if (!isAuthorizedTileTemplate(template)) {
      return resolve(null);
    }

    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    const cacheFile = path.join(CACHE_DIR, `${z}_${x}_${y}.png`);
    if (fs.existsSync(cacheFile)) {
      try {
        const buf = fs.readFileSync(cacheFile);
        return resolve(`data:image/png;base64,${buf.toString('base64')}`);
      } catch (e) {}
    }

    const tileUrl = template
      .replace('{z}', String(z))
      .replace('{x}', String(x))
      .replace('{y}', String(y))
      .replace('{apiKey}', encodeURIComponent(process.env.MAP_TILE_API_KEY || ''));
    const client = tileUrl.startsWith('https://') ? https : http;
    const ua = process.env.MAP_TILE_USER_AGENT || 'GanThotiyaMonitor/2.1 (+https://gan-thotiya-renderer.onrender.com)';

    const req = client.get(tileUrl, { headers: { 'User-Agent': ua } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(null);
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        try {
          fs.writeFileSync(cacheFile, buf);
        } catch (e) {}
        resolve(`data:image/png;base64,${buf.toString('base64')}`);
      });
    });

    req.on('error', () => resolve(null));
    req.setTimeout(5000, () => {
      req.destroy();
      resolve(null);
    });
  });
}

function buildVectorLocatorHTML(lat, lon, stationName, district, containerW = 400, containerH = 452) {
  const safeName = escapeMapText(stationName);
  const safeDistrict = escapeMapText(district);
  // Rough Sri Lanka bounding box [5.9..9.85 N, 79.5..81.9 E] mapped onto SVG frame
  const normX = Math.max(0.08, Math.min(0.92, (lon - 79.4) / (82.0 - 79.4)));
  const normY = Math.max(0.08, Math.min(0.86, 1 - (lat - 5.8) / (9.95 - 5.8)));
  const px = Math.round(normX * containerW);
  const py = Math.round(normY * (containerH - 60));

  return `
    <div style="position:relative;width:${containerW}px;height:${containerH}px;overflow:hidden;background:linear-gradient(160deg,#F0F9FF 0%,#E0F2FE 55%,#DCFCE7 100%);border-radius:0 0 18px 18px">
      <svg viewBox="0 0 ${containerW} ${containerH}" width="${containerW}" height="${containerH}" style="position:absolute;inset:0">
        <defs>
          <pattern id="grid24" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(14,116,144,0.14)" stroke-width="1"/>
          </pattern>
        </defs>
        <rect width="${containerW}" height="${containerH}" fill="url(#grid24)"/>
        <path d="M168,26 L214,34 L256,88 L286,162 L292,238 L266,304 L212,356 L154,364 L120,318 L112,248 L108,168 L132,96 Z"
              fill="rgba(255,255,255,0.72)" stroke="#0284C7" stroke-width="1.8" stroke-linejoin="round"/>
        <line x1="${px}" y1="0" x2="${px}" y2="${containerH}" stroke="rgba(220,38,38,0.28)" stroke-dasharray="4 4"/>
        <line x1="0" y1="${py}" x2="${containerW}" y2="${py}" stroke="rgba(220,38,38,0.28)" stroke-dasharray="4 4"/>
        <circle cx="${px}" cy="${py}" r="18" fill="rgba(220,38,38,0.18)" stroke="#DC2626" stroke-width="1.5"/>
        <circle cx="${px}" cy="${py}" r="6" fill="#DC2626" stroke="#FFFFFF" stroke-width="2"/>
      </svg>
      <div style="position:absolute;bottom:10px;left:10px;right:10px;background:rgba(255,255,255,0.95);border:1px solid rgba(203,213,225,0.9);border-radius:10px;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 4px 12px rgba(15,23,42,0.08)">
        <div>
          <div style="font-size:12px;font-weight:700;color:#0F172A;line-height:1.2">📍 ${safeName}</div>
          <div style="font-size:10px;color:#475569;margin-top:2px">${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E · ${safeDistrict}</div>
        </div>
        <span style="font-size:9px;font-weight:700;color:#0369A1;background:#E0F2FE;padding:3px 6px;border-radius:4px;white-space:nowrap">Vector Locator</span>
      </div>
      <div style="position:absolute;top:6px;right:8px;font-size:8px;color:#334155;background:rgba(255,255,255,0.85);padding:2px 6px;border-radius:4px">
        Built-in Geo Locator · Sri Lanka Grid
      </div>
    </div>
  `;
}

async function getStationMapHTML(lat, lon, stationName, district, riverName) {
  const numLat = Number(lat);
  const numLon = Number(lon);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) {
    return null;
  }

  const containerW = 400;
  const containerH = 452;

  if (!isAuthorizedTileTemplate(process.env.MAP_TILE_URL_TEMPLATE)) {
    return buildVectorLocatorHTML(numLat, numLon, stationName, district, containerW, containerH);
  }

  const zoom = 13;
  const coords = getTileCoords(numLat, numLon, zoom);
  const x0 = coords.xTile;
  const y0 = coords.yTile;

  const offsets = [-1, 0, 1];
  const tilePromises = [];
  for (const dy of offsets) {
    for (const dx of offsets) {
      tilePromises.push(downloadAuthorizedTile(zoom, x0 + dx, y0 + dy));
    }
  }
  const tiles = await Promise.all(tilePromises);

  if (!tiles[4]) {
    return buildVectorLocatorHTML(numLat, numLon, stationName, district, containerW, containerH);
  }

  const xPixel = (coords.xExact - x0) * 256;
  const yPixel = (coords.yExact - y0) * 256;
  const left = Math.round(containerW / 2 - (xPixel + 256));
  const top = Math.round(containerH / 2 - (yPixel + 256));

  const tileImgs = tiles.map((src) =>
    src
      ? `<img src="${src}" style="width:256px;height:256px;display:block" />`
      : `<div style="width:256px;height:256px;background:#e2e8f0"></div>`
  ).join('');

  const attribution = escapeMapText(process.env.MAP_TILE_ATTRIBUTION || '© Authorized Map Tile Provider');

  return `
    <div style="position:relative;width:${containerW}px;height:${containerH}px;overflow:hidden;background:#e5e7eb;border-radius:0 0 18px 18px">
      <div style="position:absolute;left:${left}px;top:${top}px;width:768px;height:768px;display:grid;grid-template-columns:256px 256px 256px;">
        ${tileImgs}
      </div>
      <div style="position:absolute;left:${containerW/2}px;top:${containerH/2}px;transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;background:rgba(239,68,68,0.22);border:2px solid #ef4444;"></div>
      <div style="position:absolute;left:${containerW/2}px;top:${containerH/2}px;transform:translate(-50%, -100%);pointer-events:none;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.35))">
        <svg width="34" height="42" viewBox="0 0 34 42" fill="none">
          <path d="M17 0C7.61 0 0 7.61 0 17C0 29.75 17 42 17 42C17 42 34 29.75 34 17C34 7.61 26.39 0 17 0Z" fill="#DC2626"/>
          <circle cx="17" cy="17" r="7.5" fill="#FFFFFF"/>
          <circle cx="17" cy="17" r="4" fill="#2563EB"/>
        </svg>
      </div>
      <div style="position:absolute;bottom:10px;left:10px;right:10px;background:rgba(255,255,255,0.94);backdrop-filter:blur(8px);border:1px solid rgba(226,232,240,0.85);border-radius:10px;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 4px 12px rgba(15,23,42,0.1)">
        <div>
          <div style="font-size:12px;font-weight:700;color:#0F172A;line-height:1.2">📍 ${escapeMapText(stationName)}</div>
          <div style="font-size:10px;color:#64748B;margin-top:2px">${numLat.toFixed(4)}° N, ${numLon.toFixed(4)}° E · ${escapeMapText(district)}</div>
        </div>
        <span style="font-size:9px;font-weight:700;color:#0284C7;background:#E0F2FE;padding:3px 6px;border-radius:4px;white-space:nowrap">Tile Map</span>
      </div>
      <div style="position:absolute;top:6px;right:8px;font-size:8px;color:#475467;background:rgba(255,255,255,0.82);padding:2px 5px;border-radius:4px">
        ${attribution}
      </div>
    </div>
  `;
}

module.exports = { getStationMapHTML, getTileCoords, isAuthorizedTileTemplate, buildVectorLocatorHTML };
