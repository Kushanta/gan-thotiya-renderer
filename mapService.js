const https = require('https');
const fs = require('fs');
const path = require('path');

const CACHE_DIR = path.join(__dirname, 'cache', 'maps');
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function getTileCoords(lat, lon, zoom = 13) {
  const latRad = lat * Math.PI / 180;
  const n = Math.pow(2, zoom);
  const xExact = (lon + 180) / 360 * n;
  const yExact = (1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2 * n;
  const xTile = Math.floor(xExact);
  const yTile = Math.floor(yExact);

  return { zoom, xExact, yExact, xTile, yTile };
}

function downloadTile(z, x, y) {
  return new Promise((resolve) => {
    const cacheFile = path.join(CACHE_DIR, `${z}_${x}_${y}.png`);
    if (fs.existsSync(cacheFile)) {
      try {
        const buf = fs.readFileSync(cacheFile);
        return resolve(`data:image/png;base64,${buf.toString('base64')}`);
      } catch (e) {}
    }

    const options = {
      hostname: 'tile.openstreetmap.org',
      port: 443,
      path: `/${z}/${x}/${y}.png`,
      method: 'GET',
      headers: {
        'User-Agent': 'GanThotiyaBot/1.0 (contact@rivernet.lk)'
      }
    };

    const req = https.request(options, (res) => {
      if (res.statusCode !== 200) {
        return resolve(null);
      }
      let chunks = [];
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
    req.end();
  });
}

async function getStationMapHTML(lat, lon, stationName, district, riverName) {
  const zoom = 13;
  const coords = getTileCoords(lat, lon, zoom);
  const x0 = coords.xTile;
  const y0 = coords.yTile;

  // Fetch 3x3 tile grid centered around (x0, y0) to prevent any empty edges
  const offsets = [-1, 0, 1];
  const tilePromises = [];
  for (const dy of offsets) {
    for (const dx of offsets) {
      tilePromises.push(downloadTile(zoom, x0 + dx, y0 + dy));
    }
  }
  const tiles = await Promise.all(tilePromises);

  // Fallback gracefully if center tile failed
  if (!tiles[4]) {
    return null;
  }

  const xPixel = (coords.xExact - x0) * 256;
  const yPixel = (coords.yExact - y0) * 256;

  const containerW = 400;
  const containerH = 452;
  // Center tile (dx=0, dy=0) starts at (256, 256) inside the 768x768 3x3 grid
  const left = Math.round(containerW / 2 - (xPixel + 256));
  const top = Math.round(containerH / 2 - (yPixel + 256));

  const tileImgs = tiles.map((src) =>
    src
      ? `<img src="${src}" style="width:256px;height:256px;display:block" />`
      : `<div style="width:256px;height:256px;background:#e2e8f0"></div>`
  ).join('');

  return `
    <div style="position:relative;width:${containerW}px;height:${containerH}px;overflow:hidden;background:#e5e7eb;border-radius:0 0 18px 18px">
      <!-- 3x3 OpenStreetMap Tiles Grid -->
      <div style="position:absolute;left:${left}px;top:${top}px;width:768px;height:768px;display:grid;grid-template-columns:256px 256px 256px;">
        ${tileImgs}
      </div>

      <!-- Pulse Effect under Pin -->
      <div style="position:absolute;left:${containerW/2}px;top:${containerH/2}px;transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;background:rgba(239,68,68,0.22);border:2px solid #ef4444;"></div>

      <!-- Center Pinpoint Icon -->
      <div style="position:absolute;left:${containerW/2}px;top:${containerH/2}px;transform:translate(-50%, -100%);pointer-events:none;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.35))">
        <svg width="34" height="42" viewBox="0 0 34 42" fill="none">
          <path d="M17 0C7.61 0 0 7.61 0 17C0 29.75 17 42 17 42C17 42 34 29.75 34 17C34 7.61 26.39 0 17 0Z" fill="#DC2626"/>
          <circle cx="17" cy="17" r="7.5" fill="#FFFFFF"/>
          <circle cx="17" cy="17" r="4" fill="#2563EB"/>
        </svg>
      </div>

      <!-- Station Location Glass Badge -->
      <div style="position:absolute;bottom:10px;left:10px;right:10px;background:rgba(255,255,255,0.94);backdrop-filter:blur(8px);border:1px solid rgba(226,232,240,0.85);border-radius:10px;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 4px 12px rgba(15,23,42,0.1)">
        <div>
          <div style="font-size:12px;font-weight:700;color:#0F172A;line-height:1.2">📍 ${stationName}</div>
          <div style="font-size:10px;color:#64748B;margin-top:2px">${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E · ${district}</div>
        </div>
        <span style="font-size:9px;font-weight:700;color:#0284C7;background:#E0F2FE;padding:3px 6px;border-radius:4px;white-space:nowrap">OSM Live</span>
      </div>

      <!-- OpenStreetMap Attribution -->
      <div style="position:absolute;top:6px;right:8px;font-size:8px;color:#475467;background:rgba(255,255,255,0.75);padding:2px 5px;border-radius:4px">
        © OpenStreetMap
      </div>
    </div>
  `;
}

module.exports = { getStationMapHTML, getTileCoords };
