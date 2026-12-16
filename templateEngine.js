const { getStationMapHTML } = require('./mapService');
const fs = require('fs');
const path = require('path');

// Helper to calculate SVG Y coordinate for water level trend chart
// Chart box: Y goes from 340 (0.0m) up to 44 (4.2m or max)
function mapLevelToChartY(val, maxVal = 4.2) {
  const bottomY = 340;
  const topY = 44;
  const clamped = Math.max(0, Math.min(val, maxVal * 1.15));
  const fraction = clamped / maxVal;
  return Math.round((bottomY - fraction * (bottomY - topY)) * 10) / 10;
}

// Build smooth SVG path for 24-hour river readings
function buildTrendSVGPath(history, maxVal = 4.2) {
  if (!Array.isArray(history) || history.length < 2) {
    return { linePath: '', areaPath: '', lastPoint: null };
  }
  const startX = 52;
  const endX = 740;
  const stepX = (endX - startX) / (history.length - 1);

  const coords = history.map((val, idx) => {
    const x = Math.round((startX + idx * stepX) * 10) / 10;
    const y = mapLevelToChartY(val, maxVal);
    return { x, y };
  });

  // Build SVG path string with line-to
  let linePath = `M${coords[0].x} ${coords[0].y}`;
  for (let i = 1; i < coords.length; i++) {
    linePath += `L${coords[i].x} ${coords[i].y}`;
  }

  const areaPath = `${linePath}V340H52Z`;
  const lastPoint = coords[coords.length - 1];

  return { linePath, areaPath, lastPoint };
}

async function generateDashboardHTML(telemetry, lang = 'si') {
  const st = telemetry.station;
  const w = telemetry.weather;
  const r = telemetry.waterLevel;
  const ls = telemetry.landslide;
  const th = telemetry.thresholds || {};
  const hasOfficial = Boolean(telemetry.hasOfficialThresholds);

  const currentLevelNum = parseFloat(r.current);
  const validLevel = Boolean(r.hasData && !isNaN(currentLevelNum));
  const maxHist = (r.history && r.history.length > 0) ? Math.max(...r.history) : 0;

  // Dynamic scale based on official thresholds (when present) or actual water levels
  const requiredMax = hasOfficial
    ? Math.max(
        validLevel ? currentLevelNum * 1.25 : 0,
        maxHist * 1.15,
        th.critical || 0,
        th.major ? th.major * 1.1 : 0,
        th.minor ? th.minor * 1.2 : 0,
        th.alert ? th.alert * 1.3 : 0,
        4.2
      )
    : Math.max(
        validLevel ? currentLevelNum * 1.5 : 2.0,
        maxHist * 1.4,
        2.0
      );

  let chartMax = 4.0;
  let ySteps = [0.0, 1.0, 2.0, 3.0, 4.0];
  if (requiredMax > 10.5) {
    chartMax = 12.0;
    ySteps = [0.0, 3.0, 6.0, 9.0, 12.0];
  } else if (requiredMax > 6.5) {
    chartMax = 10.0;
    ySteps = [0.0, 2.5, 5.0, 7.5, 10.0];
  } else if (requiredMax > 4.2) {
    chartMax = 6.0;
    ySteps = [0.0, 1.5, 3.0, 4.5, 6.0];
  } else if (!hasOfficial && requiredMax <= 2.4) {
    chartMax = 2.4;
    ySteps = [0.0, 0.6, 1.2, 1.8, 2.4];
  }

  // Calculate gauge parameters
  const maxGaugeLevel = hasOfficial ? chartMax : Math.max(chartMax, st.maxLevel || 6.0);
  const gaugeCircumference = 465;
  const gaugeFillDash = validLevel
    ? Math.min(460, Math.max(30, Math.round((currentLevelNum / maxGaugeLevel) * gaugeCircumference)))
    : 0;
  const waterWaveY = validLevel
    ? Math.round(155 - Math.min(1, currentLevelNum / maxGaugeLevel) * 75)
    : 165;

  // 24h trend chart path
  const { linePath, areaPath, lastPoint } = buildTrendSVGPath(r.history, chartMax);

  // Threshold Y lines (only for stations that actually have official RiverNet alert levels)
  const isSi = lang === 'si';
  const isTa = lang === 'ta';

  let thresholdSvg = '';
  if (hasOfficial) {
    let lines = '<g stroke-dasharray="6 5" stroke-width="1.8">';
    let labels = '<g font-family="\'Noto Sans Sinhala\',\'Noto Sans Tamil\',\'Inter\',sans-serif" font-size="12" font-weight="700" text-anchor="end">';
    if (th.alert) {
      const yA = mapLevelToChartY(th.alert, chartMax);
      const tA = isSi ? `අවවාදාත්මක ${th.alert.toFixed(2)} m` : (isTa ? `எச்சரிக்கை ${th.alert.toFixed(2)} m` : `Alert ${th.alert.toFixed(2)} m`);
      lines += `<line x1="52" y1="${yA}" x2="740" y2="${yA}" stroke="#D97706"></line>`;
      labels += `<text x="740" y="${yA - 6}" fill="#92400E">${tA}</text>`;
    }
    if (th.minor) {
      const yMi = mapLevelToChartY(th.minor, chartMax);
      const tMi = isSi ? `සුළු ගංවතුර ${th.minor.toFixed(2)} m` : (isTa ? `சிறிய வெள்ளம் ${th.minor.toFixed(2)} m` : `Minor Flood ${th.minor.toFixed(2)} m`);
      lines += `<line x1="52" y1="${yMi}" x2="740" y2="${yMi}" stroke="#EA580C"></line>`;
      labels += `<text x="740" y="${yMi - 6}" fill="#9A3412">${tMi}</text>`;
    }
    if (th.major) {
      const yMa = mapLevelToChartY(th.major, chartMax);
      const tMa = isSi ? `මහා ගංවතුර ${th.major.toFixed(2)} m` : (isTa ? `பெரும் வெள்ளம் ${th.major.toFixed(2)} m` : `Major Flood ${th.major.toFixed(2)} m`);
      lines += `<line x1="52" y1="${yMa}" x2="740" y2="${yMa}" stroke="#DC2626"></line>`;
      labels += `<text x="740" y="${yMa - 6}" fill="#B91C1C">${tMa}</text>`;
    }
    lines += '</g>';
    labels += '</g>';
    thresholdSvg = lines + labels;
  } else {
    const noThreshLabel = isSi
      ? (st.isTributary ? 'නිල ගංවතුර අනතුරු මට්ටම් නොමැත (අතු ගංගාව)' : 'නිල ගංවතුර අනතුරු මට්ටම් නොමැත')
      : (isTa ? 'அதிகாரப்பூர்வ வெள்ள எச்சரிக்கை அளவுகள் இல்லை' : 'No official flood thresholds configured');
    thresholdSvg = `
      <rect x="380" y="16" width="360" height="26" rx="13" fill="#F1F5F9" stroke="#CBD5E1"></rect>
      <text x="560" y="33" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="11.5" font-weight="700" fill="#475569">${noThreshLabel}</text>
    `;
  }

  // Dynamic grid lines SVG
  let gridLinesSvg = '<g stroke="#E2E8F0" stroke-width="1.2">';
  let gridLabelsSvg = '<g font-family="\'Noto Sans Sinhala\',\'Noto Sans Tamil\',\'Inter\',sans-serif" font-size="12" font-weight="700" fill="#334155" text-anchor="end">';
  for (let stepVal of ySteps) {
    const gy = mapLevelToChartY(stepVal, chartMax);
    gridLinesSvg += `<line x1="52" y1="${gy}" x2="740" y2="${gy}"></line>`;
    gridLabelsSvg += `<text x="44" y="${gy + 4}">${stepVal.toFixed(1)} m</text>`;
  }
  gridLinesSvg += '</g>';
  gridLabelsSvg += '</g>';

  // Weather arc dashes (length out of 100) — handle "--" fallback safely
  const tempVal = parseFloat(w.temperature);
  const tempDash = isNaN(tempVal) ? 0 : Math.min(100, Math.max(0, Math.round((tempVal / 50) * 100)));
  const humVal = parseFloat(w.humidity);
  const humDash = isNaN(humVal) ? 0 : Math.min(100, Math.max(0, humVal));
  const pressVal = parseFloat(w.pressure);
  const pressDash = isNaN(pressVal) ? 0 : Math.min(100, Math.max(0, Math.round(((pressVal - 950) / 100) * 100)));
  const rainVal = parseFloat(w.currentRain);
  const rainDash = isNaN(rainVal) ? 0.4 : Math.min(100, Math.max(0.4, Math.round((rainVal / 50) * 100)));

  // Multilingual live badge & footer
  const lblLiveBadge = isSi ? 'සජීවී දත්ත' : (isTa ? 'நேரலை தரவு' : 'Live Data');
  const lblFooterSources = isSi
    ? 'සජීවී දත්ත මූලාශ්‍ර: වාරිමාර්ග දෙපාර්තමේන්තුව (RiverNet) • Open-Meteo • ජාතික ගොඩනැගිලි පර්යේෂණ සංවිධානය (NBRO)'
    : (isTa
      ? 'நேரலை தரவு: நீர்ப்பாசனத் திணைக்களம் (RiverNet) • Open-Meteo • NBRO இலங்கை'
      : 'Live Data: Dept. of Irrigation (RiverNet) • Open-Meteo • NBRO Sri Lanka');

  const basinName = isSi ? (st.i18n.basin_si || '') : (isTa ? (st.i18n.basin_ta || '') : (st.i18n.basin_en || ''));
  const tribTag = st.isTributary
    ? (isSi ? ' · අතු ගංගාව' : (isTa ? ' · கிளை நதி' : ' · Tributary'))
    : '';
  const condLabel = w.condition ? (isSi ? w.condition.si : (isTa ? w.condition.ta : w.condition.en)) : '';

  const titleSub = isSi ? "සජීවී ගංගා හා කාලගුණ තොරතුරු" : (isTa ? "நிகழ்நேர நதி மற்றும் வானிலை தகவல்" : "Live River & Weather Telemetry");
  const baseStationSub = isSi ? (st.i18n.si || `${st.location}, ශ්‍රී ලංකාව`) : (isTa ? (st.i18n.ta || `${st.location}, இலங்கை`) : (st.i18n.en || `${st.location}, Sri Lanka`));
  const stationSub = basinName ? `${baseStationSub} · ${basinName}${tribTag}` : baseStationSub;
  const lblLastUpdated = isSi ? "යාවත්කාලීන වූ දිනය/වේලාව" : (isTa ? "கடைசியாக புதுப்பிக்கப்பட்டது" : "Last updated");
  const lblCurrentWater = isSi ? "වත්මන් ජල මට්ටම" : (isTa ? "தற்போதைய நீர் மட்டம்" : "Current Water Level");
  const lblRiverLevel = isSi ? "ජල මට්ටම" : (isTa ? "நீர் மட்டம்" : "river level");
  const waterStatusText = isSi ? r.status_si : (isTa ? r.status_ta : r.status);
  const lbl24hRain = isSi ? "පැය 24 මුළු වර්ෂාපතනය" : (isTa ? "24-மணி நேர மழைவீழ்ச்சි" : "24-Hour Total Rainfall");
  const lblAccumulated = isSi ? "පසුගිය පැය 24 එකතුව" : (isTa ? "கடந்த 24 மணி நேரத் திரட்சி" : "Accumulated · past 24 h");
  const lblLandslide = isSi ? "නායයෑම් අනතුරු ඇඟවීම · NBRO" : (isTa ? "மண்சரிவு எச்சரிக்கை · NBRO" : "Landslide Alert · NBRO");
  const landslideStatusText = isSi ? ls.status_si : (isTa ? ls.status_ta : ls.status);
  const lblTrend = isSi ? "ජල මට්ටමේ ප්‍රවණතාව" : (isTa ? "நீர் மட்டப் போக்கு" : "River Water Level Trend");
  const lblTrendSub = r.isRealHistory
    ? (isSi ? "පසුගිය පැය 24 · RiverNet සජීවී දත්ත" : (isTa ? "கடந்த 24 மணி நேரம் · RiverNet நேரலை" : "Last 24 hours · RiverNet live readings"))
    : (isSi ? "වත්මන් කියවීම (පැය 24 ඉතිහාසය සීමිතයි)" : (isTa ? "தற்போதைய வாசிப்பு" : "Current reading (24h history limited)"));
  const nowPill = validLevel
    ? (isSi ? `දැන් ${r.current} m` : (isTa ? `இப்போது ${r.current} m` : `Now ${r.current} m`))
    : (isSi ? 'දත්ත නැත' : (isTa ? 'தரவு இல்லை' : 'No Data'));
  const lblLocation = isSi ? "ස්ථානය සහ සිතියම" : (isTa ? "நிலையம் மற்றும் நதி அமைவிடம்" : "Station & River Map");
  const riverName = isSi ? (st.i18n.river_si || st.location) : (isTa ? (st.i18n.river_ta || st.location) : (st.i18n.river_en || st.location));
  const stationName = isSi ? (st.i18n.station_si || st.location) : (isTa ? (st.i18n.station_ta || st.location) : (st.i18n.station_en || st.location));

  // Time labels for 4-hour intervals
  const tLabels = [
    r.timeLabels[0] || "15:00",
    r.timeLabels[4] || "19:00",
    r.timeLabels[8] || "23:00",
    r.timeLabels[12] || "03:00",
    r.timeLabels[16] || "07:00",
    r.timeLabels[20] || "11:00",
    isSi ? "දැන්" : (isTa ? "இப்போது" : "Now")
  ];

  const lat = (st.coordinates && st.coordinates.latitude) || 6.6436;
  const lon = (st.coordinates && st.coordinates.longitude) || 80.3235;
  let mapComponentHTML = await getStationMapHTML(lat, lon, stationName, st.district, riverName);
  if (!mapComponentHTML) {
    mapComponentHTML = `<div style="padding:40px;text-align:center;color:#64748B">Map unavailable</div>`;
  }
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>Gan Thotiya Dashboard</title>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  margin: 0;
  background: #F1F5F9;
  font-family: 'Nirmala UI', 'Iskoola Pota', 'Latha', 'Noto Sans Sinhala', 'Noto Sans Tamil', 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #0F172A;
  width: 1600px;
  height: 920px;
  overflow: hidden;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: geometricPrecision;
}
.wrap { width: 1600px; height: 920px; padding: 22px 24px; position: relative; }
.card {
  background: #ffffff;
  border-radius: 18px;
  border: 1px solid #E2E8F0;
  box-shadow: 0 2px 4px rgba(15,23,42,.03), 0 8px 20px rgba(15,23,42,.05);
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14.5px;
  font-weight: 700;
  color: #0F172A;
  letter-spacing: -0.01em;
}
.lbl svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: #2563EB;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  padding: 4px 12px;
  font-size: 13px;
  font-weight: 700;
}
.live {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #DCFCE7;
  color: #15803D;
  border: 1px solid #BBF7D0;
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: .06em;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #16A34A;
  box-shadow: 0 0 0 3px rgba(34,197,94,0.3);
}
.big {
  font-size: 36px;
  font-weight: 800;
  letter-spacing: -.02em;
  color: #0F172A;
}
.sub {
  font-size: 12.5px;
  font-weight: 600;
  color: #475569;
}
</style>
</head>
<body>
<div class="wrap">

  <!-- Header -->
  <div style="display: flex; align-items: center; justify-content: space-between; height: 58px; width: 1552px;">
    <div style="display:flex;align-items:center;gap:14px">
      <svg width="42" height="42" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="#2563EB"></rect>
        <path d="M20 7c4.8 6.4 8.5 10.2 8.5 15a8.5 8.5 0 0 1-17 0c0-4.8 3.7-8.6 8.5-15z" fill="#fff"></path>
        <path d="M14.5 24c2-1.8 3.5-1.8 5.5 0s3.5 1.8 5.5 0" stroke="#2563EB" stroke-width="2.2" fill="none" stroke-linecap="round"></path>
      </svg>
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:-.01em;color:#0F172A">
          ගං තොටියා <span style="font-weight:600;color:#334155;font-size:16px">— ${titleSub}</span>
        </div>
        <div style="font-size:14px;font-weight:600;color:#475569;margin-top:2px">${stationSub}</div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:20px">
      <div style="text-align:right">
        <div class="sub">${lblLastUpdated}</div>
        <div style="font-size:13.5px;font-weight:700;color:#0F172A">${telemetry.timestamp}</div>
      </div>
      <span class="live" style="${!r.hasData ? 'background:#F1F5F9;color:#475569;border-color:#CBD5E1;' : (r.isStale ? 'background:#FEF3C7;color:#B45309;border-color:#FDE68A;' : '')}"><span class="dot" style="${!r.hasData ? 'background:#64748B;box-shadow:none;' : (r.isStale ? 'background:#D97706;box-shadow:none;' : '')}"></span>${!r.hasData ? (isSi ? 'දත්ත නොමැත' : (isTa ? 'தரவு இல்லை' : 'Unavailable')) : (r.isStale ? 'STALE' : lblLiveBadge)}</span>
    </div>
  </div>

  <!-- Main 3-Column Grid -->
  <div style="display: grid; grid-template-columns: 330px 1fr 400px; gap: 16px; height: 520px; width: 1552px; margin-top: 14px;">
    
    <!-- LEFT 3 CARDS -->
    <div style="display: grid; grid-template-rows: 236px 128px 128px; gap: 16px;">
      
      <!-- Current Water Level Card -->
      <div class="card" style="align-items:center">
        <div class="lbl" style="align-self:flex-start">
          <svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.5 12 3z"></path></svg>
          ${lblCurrentWater}
        </div>
        <svg width="150" height="150" viewBox="0 0 160 160" style="margin-top:4px">
          <defs>
            <clipPath id="wc"><circle cx="80" cy="80" r="66"></circle></clipPath>
            <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#60A5FA"></stop><stop offset="1" stop-color="#2563EB"></stop></linearGradient>
          </defs>
          <circle cx="80" cy="80" r="74" fill="none" stroke="#E2E8F0" stroke-width="8"></circle>
          <circle cx="80" cy="80" r="74" fill="none" stroke="#2563EB" stroke-width="8" stroke-linecap="round" stroke-dasharray="${gaugeFillDash} 465" transform="rotate(-90 80 80)"></circle>
          <circle cx="80" cy="80" r="66" fill="#F8FAFC"></circle>
          <g clip-path="url(#wc)">
            <path d="M0 ${waterWaveY - 6} Q20 ${waterWaveY - 14} 40 ${waterWaveY - 6} T80 ${waterWaveY - 6} T120 ${waterWaveY - 6} T160 ${waterWaveY - 6} V170 H0Z" fill="#93C5FD" opacity=".55"></path>
            <path d="M0 ${waterWaveY} Q20 ${waterWaveY - 7} 40 ${waterWaveY} T80 ${waterWaveY} T120 ${waterWaveY} T160 ${waterWaveY} V170 H0Z" fill="url(#wg)"></path>
          </g>
          <text x="80" y="80" text-anchor="middle" font-family="'Nirmala UI','Iskoola Pota','Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="${validLevel ? '30' : '15'}" font-weight="800" fill="#0F172A">${validLevel ? `${r.current}<tspan font-size="16" font-weight="700" fill="#334155"> m</tspan>` : (isSi ? 'දත්ත නොමැත' : (isTa ? 'தரவு இல்லை' : 'Data N/A'))}</text>
          <text x="80" y="99" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="12" font-weight="700" fill="#475569">${lblRiverLevel}</text>
        </svg>
        <span class="chip" style="background:${r.statusBg};color:${r.statusColor};border:1px solid ${r.statusColor}33;margin-top:4px">${waterStatusText}</span>
      </div>

      <!-- 24h Rain Card -->
      <div class="card" style="justify-content:space-between">
        <div class="lbl">
          <svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.5 12 3z"></path></svg>
          ${lbl24hRain}
        </div>
        <div style="display:flex;align-items:center;gap:16px">
          <div style="width:54px;height:54px;border-radius:15px;background:#EFF6FF;border:1px solid #DBEAFE;display:flex;align-items:center;justify-content:center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="#2563EB"><path d="M12 2.5c3.8 5 6.5 8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 8.2 7.5 12 2.5z"></path></svg>
          </div>
          <div>
            <div class="big" style="line-height:1">${w.rainfall24h} <span style="font-size:18px;font-weight:700;color:#334155">mm</span></div>
            <div class="sub" style="margin-top:6px">${lblAccumulated} · ${w.sourceName || 'Open-Meteo'}</div>
          </div>
        </div>
      </div>

      <!-- Landslide Card -->
      <div class="card" style="justify-content:space-between">
        <div class="lbl">
          <svg viewBox="0 0 24 24"><path d="M3 20h18L14 8l-3 5-2-3z"></path></svg>
          ${lblLandslide}
        </div>
        <div style="display:flex;flex-direction:column;gap:4px">
          <span class="chip" style="background:${ls.bg};color:${ls.text};border:1px solid ${ls.color}44;font-size:12.5px;padding:5px 11px;line-height:1.25">
            <span style="width:9px;height:9px;border-radius:50%;background:${ls.color};display:inline-block;flex:none"></span>
            ${landslideStatusText}
          </span>
          ${ls.messageId ? `<div style="font-size:10.5px;color:#64748B;font-weight:700;padding-left:2px">${ls.messageId}${ls.dsDivisions && ls.dsDivisions.length ? ' · ' + ls.dsDivisions.slice(0, 4).join(', ') : ''}</div>` : ''}
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px">
          <div style="height:6px;border-radius:3px;background:${ls.bars[0]}"></div>
          <div style="height:6px;border-radius:3px;background:${ls.bars[1]}"></div>
          <div style="height:6px;border-radius:3px;background:${ls.bars[2]}"></div>
          <div style="height:6px;border-radius:3px;background:${ls.bars[3]}"></div>
        </div>
      </div>

    </div>

    <!-- CENTER TREND CHART -->
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-size:18px;font-weight:800;color:#0F172A">${lblTrend}</div>
          <div class="sub" style="margin-top:2px">${lblTrendSub}</div>
        </div>
        <span class="chip" style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;font-weight:800">${nowPill}</span>
      </div>

      <svg viewBox="0 0 760 380" style="flex:1;min-height:0;width:100%;margin-top:8px">
        <defs>
          <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.48"></stop>
            <stop offset="55%" stop-color="#3B82F6" stop-opacity="0.28"></stop>
            <stop offset="100%" stop-color="#60A5FA" stop-opacity="0.08"></stop>
          </linearGradient>
        </defs>

        <!-- Dynamic Y Grid Lines & Labels -->
        ${gridLinesSvg}
        ${gridLabelsSvg}

        <!-- Threshold dashed lines (only when official thresholds exist) -->
        ${thresholdSvg}

        <!-- Area & Curve -->
        ${linePath ? `
          <path d="${areaPath}" fill="url(#ag)"></path>
          <path d="${linePath}" fill="none" stroke="#2563EB" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"></path>
          <circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="10" fill="#2563EB" opacity=".22"></circle>
          <circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="5.5" fill="#fff" stroke="#2563EB" stroke-width="3.5"></circle>
        ` : `
          <rect x="196" y="274" width="400" height="36" rx="18" fill="rgba(255,255,255,0.95)" stroke="#CBD5E1"></rect>
          <text x="396" y="297" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="14" font-weight="700" fill="#64748B">${isSi ? 'සජීවී ජල මට්ටම් දත්ත මේ මොහොතේ ලැබී නැත' : (isTa ? 'தற்போது நேரலை தரவு கிடைக்கவில்லை' : 'Live river level data currently unavailable')}</text>
        `}

        <!-- Time labels -->
        <g font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="12" font-weight="700" fill="#475569" text-anchor="middle">
          <text x="52" y="364">${tLabels[0]}</text>
          <text x="168.4" y="364">${tLabels[1]}</text>
          <text x="288.7" y="364">${tLabels[2]}</text>
          <text x="409.1" y="364">${tLabels[3]}</text>
          <text x="529.4" y="364">${tLabels[4]}</text>
          <text x="649.8" y="364">${tLabels[5]}</text>
          <text x="738" y="364">${tLabels[6]}</text>
        </g>
      </svg>
    </div>

    <!-- RIGHT MAP CARD -->
    <div class="card" style="padding:0;overflow:hidden">
      <div style="padding:16px 20px 10px;display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-size:17px;font-weight:800;color:#0F172A">${lblLocation}</div>
          <div class="sub" style="margin-top:2px">${riverName} · ${st.district}</div>
        </div>
        <div style="font-size:11.5px;font-weight:700;color:#1D4ED8;background:#EFF6FF;padding:4px 9px;border-radius:6px;border:1px solid #BFDBFE">
          GPS: ${lat.toFixed(4)}°, ${lon.toFixed(4)}°
        </div>
      </div>
      ${mapComponentHTML}
    </div>

  </div>

  <!-- BOTTOM 5 WEATHER CARDS -->
  <div style="display: grid; grid-template-columns: repeat(5, 1fr); grid-template-rows: 190px; gap: 16px; height: 190px; width: 1552px; margin-top: 14px;">
    
    <!-- Temperature -->
    <div class="card" style="padding:14px 18px;justify-content:space-between">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"></path></svg>${isSi ? "උෂ්ණත්වය" : (isTa ? "வெப்பநிலை" : "Temperature")}</div>
      <svg viewBox="0 0 160 100" style="height:122px;width:100%;display:block">
        <defs>
          <linearGradient id="tg" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="140" y2="0"><stop offset="0%" stop-color="#14B8A6"></stop><stop offset="100%" stop-color="#F97316"></stop></linearGradient>
        </defs>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E2E8F0" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="url(#tg)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${tempDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="27" font-weight="800" fill="#0F172A">${w.temperature}<tspan font-size="15" font-weight="700" fill="#334155"> °C</tspan></text>
        <g font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="11" font-weight="700" fill="#475569"><text x="20" y="96" text-anchor="middle">0</text><text x="140" y="96" text-anchor="middle">50</text></g>
      </svg>
    </div>

    <!-- Humidity -->
    <div class="card" style="padding:14px 18px;justify-content:space-between">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.5 12 3z"></path></svg>${isSi ? "ආර්ද්‍රතාව" : (isTa ? "ஈரப்பதம்" : "Humidity")}</div>
      <svg viewBox="0 0 160 100" style="height:122px;width:100%;display:block">
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E2E8F0" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#3B82F6" stroke-width="12" stroke-linecap="round" stroke-dasharray="${humDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="27" font-weight="800" fill="#0F172A">${w.humidity}<tspan font-size="15" font-weight="700" fill="#334155"> %</tspan></text>
        <g font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="11" font-weight="700" fill="#475569"><text x="20" y="96" text-anchor="middle">0</text><text x="140" y="96" text-anchor="middle">100</text></g>
      </svg>
    </div>

    <!-- Air Pressure -->
    <div class="card" style="padding:14px 18px;justify-content:space-between">
      <div class="lbl"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M12 12l4-4"></path></svg>${isSi ? "වායුගෝල පීඩනය" : (isTa ? "வளிமண்டல அழுத்தம்" : "Air Pressure")}</div>
      <svg viewBox="0 0 160 100" style="height:122px;width:100%;display:block">
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E2E8F0" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#F59E0B" stroke-width="12" stroke-linecap="round" stroke-dasharray="${pressDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="27" font-weight="800" fill="#0F172A">${w.pressure}<tspan font-size="14" font-weight="700" fill="#334155"> hPa</tspan></text>
        <g font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="11" font-weight="700" fill="#475569"><text x="20" y="96" text-anchor="middle">950</text><text x="140" y="96" text-anchor="middle">1050</text></g>
      </svg>
    </div>

    <!-- Current Rainfall -->
    <div class="card" style="padding:14px 18px;justify-content:space-between">
      <div class="lbl" style="justify-content:space-between;width:100%">
        <span style="display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 8.5 3.5 3.5 0 0 1 17.5 15z"></path><path d="M9 18v2M13 18v2M17 18v2"></path></svg>${isSi ? "වත්මන් වැස්ස" : (isTa ? "தற்போதைய மழை" : "Current Rainfall")}</span>
        ${condLabel ? `<span style="font-size:11px;font-weight:700;color:#0369A1;background:#E0F2FE;padding:2px 8px;border-radius:999px">${condLabel}</span>` : ''}
      </div>
      <svg viewBox="0 0 160 100" style="height:122px;width:100%;display:block">
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E2E8F0" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#06B6D4" stroke-width="12" stroke-linecap="round" stroke-dasharray="${rainDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="26" font-weight="800" fill="#0F172A">${w.currentRain}<tspan font-size="13" font-weight="700" fill="#334155"> mm/h</tspan></text>
        <g font-family="'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif" font-size="11" font-weight="700" fill="#475569"><text x="20" y="96" text-anchor="middle">0</text><text x="140" y="96" text-anchor="middle">50</text></g>
      </svg>
    </div>

    <!-- Wind -->
    <div class="card" style="padding:14px 18px;justify-content:space-between">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"></path></svg>${isSi ? "සුළං වේගය හා දිශාව" : (isTa ? "காற்று வேகம் & திசை" : "Wind Speed & Direction")}</div>
      <div style="flex:1;display:flex;align-items:center;gap:14px;min-height:0">
        <svg viewBox="0 0 100 100" style="height:100%;max-height:112px;flex:none">
          <circle cx="50" cy="50" r="44" fill="#fff" stroke="#E2E8F0" stroke-width="2.5"></circle>
          <g stroke="#94A3B8" stroke-width="1.8"><line x1="50" y1="8" x2="50" y2="15"></line><line x1="92" y1="50" x2="85" y2="50"></line><line x1="50" y1="92" x2="50" y2="85"></line><line x1="8" y1="50" x2="15" y2="50"></line></g>
          <g font-family="'Inter',sans-serif" font-size="10" font-weight="800" fill="#1E293B" text-anchor="middle"><text x="50" y="26">N</text><text x="76" y="53">E</text><text x="50" y="81">S</text><text x="24" y="53">W</text></g>
          <g transform="rotate(${w.windDirection} 50 50)"><polygon points="50,19 57,50 50,45 43,50" fill="#2563EB"></polygon><polygon points="50,81 57,50 50,55 43,50" fill="#94A3B8"></polygon></g>
          <circle cx="50" cy="50" r="4" fill="#fff" stroke="#2563EB" stroke-width="2.5"></circle>
        </svg>
        <div>
          <div style="font-size:27px;font-weight:800;letter-spacing:-.02em;line-height:1;color:#0F172A">${w.windSpeed} <span style="font-size:14px;font-weight:700;color:#334155">km/h</span></div>
          <span class="chip" style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;margin-top:8px">${w.windCompass} ${w.windDirection}°</span>
        </div>
      </div>
    </div>

  </div>

  <!-- Footer -->
  <div style="text-align: center; font-size: 13px; font-weight: 600; color: #475569; padding-top: 10px;">
    ${lblFooterSources}
  </div>

</div>
</body>
</html>`;
}

module.exports = {
  generateDashboardHTML
};
