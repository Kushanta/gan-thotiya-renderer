const advisoryData = require('./advisoryData.json');

// Centroids for all 25 Sri Lanka districts (Open-Meteo multi-point query)
const DISTRICT_CENTROIDS = {
  Ampara: [7.29, 81.67],
  Anuradhapura: [8.31, 80.40],
  Badulla: [6.99, 81.05],
  Batticaloa: [7.71, 81.70],
  Colombo: [6.93, 79.86],
  Galle: [6.05, 80.22],
  Gampaha: [7.09, 80.00],
  Hambantota: [6.12, 81.12],
  Jaffna: [9.66, 80.02],
  Kalutara: [6.58, 79.96],
  Kandy: [7.29, 80.63],
  Kegalle: [7.25, 80.35],
  Kilinochchi: [9.38, 80.40],
  Kurunegala: [7.49, 80.36],
  Mannar: [8.98, 79.90],
  Matale: [7.47, 80.62],
  Matara: [5.95, 80.55],
  Moneragala: [6.87, 81.35],
  Mullaitivu: [9.27, 80.81],
  'Nuwara Eliya': [6.95, 80.78],
  Polonnaruwa: [7.94, 81.00],
  Puttalam: [8.03, 79.83],
  Ratnapura: [6.68, 80.40],
  Trincomalee: [8.57, 81.23],
  Vavuniya: [8.75, 80.50]
};

const advisoryCache = { time: 0, data: null };

// Fetch 24h past + 6h forecast rainfall for all 25 districts in one Open-Meteo call
async function fetchAllDistrictRainfall() {
  const now = Date.now();
  if (advisoryCache.data && now - advisoryCache.time < 15 * 60 * 1000) {
    return advisoryCache.data;
  }

  const names = Object.keys(DISTRICT_CENTROIDS);
  const lats = names.map(n => DISTRICT_CENTROIDS[n][0]).join(',');
  const lons = names.map(n => DISTRICT_CENTROIDS[n][1]).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&hourly=precipitation&past_hours=24&forecast_hours=6&timezone=Asia%2FColombo`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, { headers: { 'User-Agent': 'GanThotiyaBot/1.2' }, signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`Open-Meteo batch status ${res.status}`);
    const list = await res.json();
    const arr = Array.isArray(list) ? list : [list];

    const byDistrict = {};
    names.forEach((name, idx) => {
      const item = arr[idx] || {};
      const precips = ((item.hourly && item.hourly.precipitation) || []).filter(v => v !== null && !isNaN(v));
      const rain24h = Math.round(precips.slice(0, 24).reduce((a, b) => a + b, 0) * 10) / 10;
      const rainNext6h = Math.round(precips.slice(24).reduce((a, b) => a + b, 0) * 10) / 10;
      byDistrict[name] = { rain24h, rainNext6h, peak: Math.max(rain24h, rain24h + rainNext6h) };
    });

    advisoryCache.time = now;
    advisoryCache.data = byDistrict;
    return byDistrict;
  } catch (err) {
    console.warn('Advisory Open-Meteo batch error:', err.message);
    if (advisoryCache.data) return advisoryCache.data;
    const empty = {};
    names.forEach(n => { empty[n] = { rain24h: 0, rainNext6h: 0, peak: 0 }; });
    return empty;
  }
}

async function generateAdvisoryHTML(lang = 'si', levelOverride = null, focusDistrict = 'Ratnapura') {
  const rainMap = await fetchAllDistrictRainfall();
  const names = Object.keys(advisoryData.geo);
  const t = advisoryData.i18n[lang] || advisoryData.i18n.si || advisoryData.i18n.en;
  const dn = n => (t.districtNames && t.districtNames[n]) || n;

  // Determine affected districts (>= 50mm 24h/forecast rain) & overall advisory level
  let maxRain = 0;
  const affected = {};
  for (const n of names) {
    const info = rainMap[n] || { rain24h: 0, rainNext6h: 0, peak: 0 };
    if (info.rain24h > maxRain) maxRain = info.rain24h;
    if (info.rain24h >= 50) {
      affected[n] = info;
    }
  }

  let levelKey = 'safe';
  if (levelOverride && advisoryData.levels[levelOverride]) {
    levelKey = levelOverride;
  } else if (maxRain >= 150) {
    levelKey = 'l3';
  } else if (maxRain >= 100) {
    levelKey = 'l2';
  } else if (maxRain >= 50) {
    levelKey = 'l1';
  }

  const L = advisoryData.levels[levelKey] || advisoryData.levels.safe;
  const isSi = lang === 'si';
  const isTa = lang === 'ta';

  // Pick top affected district or focusDistrict
  const affNames = Object.keys(affected).sort((a, b) => affected[b].rain24h - affected[a].rain24h);
  const sel = affNames.includes(focusDistrict) ? focusDistrict : (affNames[0] || focusDistrict || 'Ratnapura');

  const now = new Date();
  const issuedStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Colombo' }) +
    ' · ' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Colombo' }) + ' IST';

  const topRainList = names
    .map(n => ({ name: n, rain: (rainMap[n] && rainMap[n].rain24h) || 0 }))
    .sort((a, b) => b.rain - a.rain)
    .slice(0, 6);

  const svgPaths = names
    .filter(n => n !== sel)
    .concat([sel])
    .map(n => {
      const isAff = !!affected[n];
      const isSel = n === sel;
      const fill = isSel ? L.acc : (isAff ? L.fill : '#FFFFFF');
      const stroke = (isSel || isAff) ? L.dk : '#8A99AE';
      const sw = isSel ? 2.2 : (isAff ? 1.2 : 0.8);
      return `<path d="${advisoryData.geo[n].d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"></path>`;
    }).join('');

  const mapLabels = names
    .filter(n => affected[n] || n === sel)
    .map(n => {
      const x = (advisoryData.geo[n].cx / 440 * 100).toFixed(2);
      const y = (advisoryData.geo[n].cy / 720 * 100).toFixed(2);
      return `<div style="position:absolute;left:${x}%;top:${y}%;transform:translate(-50%,-50%);font-size:10px;font-weight:800;color:${L.ink};pointer-events:none;white-space:nowrap;text-shadow:0 1px 2px rgba(255,255,255,.9)">${dn(n)}</div>`;
    }).join('');

  const chipsHtml = topRainList.map(item => {
    const isAff = !!affected[item.name];
    const pillBg = isAff ? L.tint : '#F1F5F9';
    const pillInk = isAff ? L.ink : '#334155';
    return `<div style="display:flex;justify-content:space-between;align-items:center;background:${pillBg};color:${pillInk};border-radius:10px;padding:8px 12px;font-size:12.5px;font-weight:700">
      <span>${dn(item.name)}</span>
      <span>${item.rain.toFixed(1)} mm</span>
    </div>`;
  }).join('');

  const selRain = (rainMap[sel] && rainMap[sel].rain24h) || 0;
  const selNext6 = (rainMap[sel] && rainMap[sel].rainNext6h) || 0;
  const headlineText = levelKey === 'safe'
    ? (isSi ? 'සාමාන්‍ය කාලගුණ තත්ත්වය' : (isTa ? 'இயல்பான வானிலை' : 'NORMAL WEATHER'))
    : t.headline;
  const descText = levelKey === 'safe'
    ? (isSi ? 'දිස්ත්‍රික්ක 25 තුළම පැය 24 තුළ මි.මී. 50 ඉක්මවූ තද වැසි වාර්තා වී නොමැත.' : (isTa ? '25 மாவட்டங்களிலும் 50 மி.மீ-க்கு மேல் கனமழை பதிவாகவில்லை.' : 'No heavy rainfall (>50 mm / 24h) detected across all 25 districts.'))
    : t.desc;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>Gan Thotiya Rainfall Advisory Map</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700&display=swap" rel="stylesheet">
<style>
body{margin:0;background:#F4F6F9}
.root{width:1600px;height:900px;box-sizing:border-box;padding:24px;background:#F4F6F9;display:flex;flex-direction:column;gap:16px;font-family:'Inter','Noto Sans Sinhala','Noto Sans Tamil',system-ui,sans-serif;color:#0F172A;overflow:hidden}
.card{background:#FFFFFF;border-radius:16px;box-shadow:0 1px 2px rgba(16,24,40,.04),0 4px 16px rgba(16,24,40,.06);padding:18px 20px;box-sizing:border-box;display:flex;flex-direction:column;min-width:0}
.t{font-size:15px;font-weight:700;line-height:1.3}
.sub{font-size:12px;color:#5F6B7A;line-height:1.45}
.k{font-size:11px;font-weight:700;letter-spacing:.06em;color:#5F6B7A;text-transform:uppercase}
.v{font-size:13.5px;font-weight:700;margin-top:3px;line-height:1.3}
ul.l{margin:8px 0 0;padding-left:18px;font-size:12px;line-height:1.45;color:#1F2A37}
ul.l li{margin:0 0 4px}
.live{display:inline-flex;align-items:center;gap:8px;background:#E8F7EE;color:#0B6B3A;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;letter-spacing:.06em}
.dot{width:8px;height:8px;border-radius:50%;background:#16A34A}
</style>
</head>
<body>
<div class="root">
  <div style="display:flex;align-items:center;justify-content:space-between;height:56px">
    <div style="display:flex;align-items:center;gap:14px">
      <svg width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#2563EB"></rect><path d="M20 8c4.5 6 8 9.6 8 14a8 8 0 0 1-16 0c0-4.4 3.5-8 8-14z" fill="#FFFFFF"></path><path d="M14.5 23c2-1.6 3.5-1.6 5.5 0s3.5 1.6 5.5 0" stroke="#2563EB" stroke-width="1.8" fill="none" stroke-linecap="round"></path></svg>
      <div>
        <div style="font-size:18px;font-weight:800">ගං තොටියා <span style="font-weight:500;color:#475467">— ${t.title}</span></div>
        <div style="font-size:13px;color:#475467;margin-top:2px">Open-Meteo 24h Rainfall · 25 Districts Sri Lanka</div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:14px">
      <span style="border-radius:999px;padding:7px 16px;font-size:13px;font-weight:800;background:${L.chipBg};color:${L.chipFg}">${L.chip[lang] || L.chip.en}</span>
      <span class="live"><span class="dot"></span>${t.live}</span>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:380px minmax(0,1fr) 420px;gap:16px;height:740px">
    <div style="display:grid;grid-template-rows:220px 1fr;gap:16px;min-height:0">
      <div class="card">
        <div class="t" style="font-size:19px">${headlineText}</div>
        <div class="sub" style="margin-top:6px">${descText}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin-top:16px">
          <div><div class="k">${t.issued}</div><div class="v">${issuedStr}</div></div>
          <div><div class="k">${isSi ? 'උපරිම වර්ෂාව (24h)' : 'Peak Rainfall (24h)'}</div><div class="v">${maxRain.toFixed(1)} mm</div></div>
        </div>
      </div>
      <div class="card" style="min-height:0">
        <div class="t">${t.actionsTitle}</div>
        <ul class="l">${t.actions.slice(0, 6).map(x => `<li>${x}</li>`).join('')}</ul>
        <div style="margin-top:auto;border-top:1px solid #EEF1F5;padding-top:10px" class="sub">DMC Emergency: 117 · Met Dept: 0112686686</div>
      </div>
    </div>

    <div class="card" style="min-height:0">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div><div class="t">${t.mapTitle}</div><div class="sub">${isSi ? 'දිස්ත්‍රික්ක 25 හි පැය 24 සජීවී වර්ෂාපතන සිතියම' : 'Live 24h rainfall layer across 25 districts'}</div></div>
        <span style="font-size:12px;font-weight:700;color:${L.ink};background:${L.tint};padding:5px 12px;border-radius:999px">${affNames.length} / 25 ${isSi ? 'අවදානම් දිස්ත්‍රික්ක' : 'Alert Districts'}</span>
      </div>
      <div style="flex:1;min-height:0;margin-top:12px;border-radius:14px;background:#CFE0F2;display:flex;align-items:center;justify-content:flex-start;padding-left:44px;position:relative;overflow:hidden">
        <div style="position:relative;height:96%;aspect-ratio:440/720">
          <svg viewBox="0 0 440 720" style="position:absolute;inset:0;width:100%;height:100%">${svgPaths}</svg>
          ${mapLabels}
        </div>
        <div style="position:absolute;right:14px;bottom:14px;width:255px;background:#FFFFFF;border-radius:14px;box-shadow:0 4px 18px rgba(16,24,40,.16);padding:14px 16px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <div class="t">${dn(sel)}</div>
            <span style="border-radius:999px;padding:3px 10px;font-size:11.5px;font-weight:700;background:${L.tint};color:${L.ink}">${selRain.toFixed(1)} mm</span>
          </div>
          <div class="sub" style="margin-top:6px">${isSi ? `පැය 24: ${selRain.toFixed(1)} mm · ඉදිරි පැය 6: ${selNext6.toFixed(1)} mm` : `24h: ${selRain.toFixed(1)} mm · Next 6h: ${selNext6.toFixed(1)} mm`}</div>
        </div>
      </div>
    </div>

    <div class="card" style="min-height:0">
      <div class="t">${isSi ? 'වැඩිම වර්ෂාපතනයක් ලැබුණු දිස්ත්‍රික්ක (පැය 24)' : 'Top 24h Rainfall Districts'}</div>
      <div class="sub" style="margin-top:4px;margin-bottom:12px">Open-Meteo Live Telemetry</div>
      <div style="display:flex;flex-direction:column;gap:8px">${chipsHtml}</div>
      <div style="margin-top:16px;border-top:1px solid #EEF1F5;padding-top:12px">
        <div class="t" style="margin-bottom:4px">${t.damageTitle}</div>
        <ul class="l">${t.damage.slice(0, 4).map(x => `<li>${x}</li>`).join('')}</ul>
      </div>
    </div>
  </div>

  <div class="sub" style="text-align:center">Gan Thotiya · Open-Meteo Live 25-District Advisory · ${issuedStr}</div>
</div>
</body>
</html>`;
}

module.exports = { generateAdvisoryHTML };
