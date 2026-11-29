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
  const startX = 48;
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

  const areaPath = `${linePath}V340H48Z`;
  const lastPoint = coords[coords.length - 1];

  return { linePath, areaPath, lastPoint };
}

function generateDashboardHTML(telemetry, lang = 'si') {
  const st = telemetry.station;
  const w = telemetry.weather;
  const r = telemetry.waterLevel;
  const ls = telemetry.landslide;
  const th = telemetry.thresholds;

  const currentLevelNum = parseFloat(r.current);
  
  // Dynamic scale based on river threshold / maxLevel
  const requiredMax = Math.max(
    currentLevelNum * 1.25,
    th.critical || 0,
    th.major ? th.major * 1.1 : 0,
    th.minor ? th.minor * 1.25 : 0,
    st.maxLevel || 4.2
  );

  let chartMax = 4.2;
  let ySteps = [0.0, 1.0, 2.0, 3.0, 4.0];
  if (requiredMax > 10.5) {
    chartMax = 12.0;
    ySteps = [0.0, 3.0, 6.0, 9.0, 12.0];
  } else if (requiredMax > 6.5) {
    chartMax = 10.0;
    ySteps = [0.0, 2.5, 5.0, 7.5, 10.0];
  } else if (requiredMax > 4.5) {
    chartMax = 6.0;
    ySteps = [0.0, 1.5, 3.0, 4.5, 6.0];
  }

  // Calculate gauge parameters
  const maxGaugeLevel = chartMax;
  const gaugeCircumference = 465;
  const gaugeFillDash = Math.min(460, Math.max(40, Math.round((currentLevelNum / maxGaugeLevel) * gaugeCircumference)));
  const waterWaveY = Math.round(155 - (currentLevelNum / maxGaugeLevel) * 75);

  // 24h trend chart path
  const { linePath, areaPath, lastPoint } = buildTrendSVGPath(r.history, chartMax);

  // Threshold Y lines
  const yAlert = mapLevelToChartY(th.alert || (chartMax * 0.55), chartMax);
  const yMinor = mapLevelToChartY(th.minor || (chartMax * 0.75), chartMax);
  const yMajor = mapLevelToChartY(th.major || (chartMax * 0.90), chartMax);

  // Dynamic grid lines SVG
  let gridLinesSvg = '<g stroke="#E8ECF2" stroke-width="1">';
  let gridLabelsSvg = '<g font-family="Inter,sans-serif" font-size="11" fill="#5F6B7A" text-anchor="end">';
  for (let stepVal of ySteps) {
    const gy = mapLevelToChartY(stepVal, chartMax);
    gridLinesSvg += `<line x1="48" y1="${gy}" x2="740" y2="${gy}"></line>`;
    gridLabelsSvg += `<text x="40" y="${gy + 4}">${stepVal.toFixed(1)} m</text>`;
  }
  gridLinesSvg += '</g>';
  gridLabelsSvg += '</g>';

  // Weather arc dashes (length out of 100)
  const tempVal = parseFloat(w.temperature);
  const tempDash = Math.min(100, Math.max(0, Math.round((tempVal / 50) * 100)));
  const humDash = Math.min(100, Math.max(0, w.humidity));
  const pressDash = Math.min(100, Math.max(0, Math.round(((w.pressure - 950) / 100) * 100)));
  const rainDash = Math.min(100, Math.max(0.4, Math.round((parseFloat(w.currentRain) / 50) * 100)));

  // Labels based on chosen language
  const isSi = lang === 'si';
  const isTa = lang === 'ta';

  const titleSub = isSi ? "සජීවී ගංගා හා කාලගුණ දත්ත" : (isTa ? "நிகழ்நேர நதி மற்றும் வானிலை தகவல்" : "Live River & Weather Telemetry");
  const stationSub = isSi ? (st.i18n.si || `${st.location}, ශ්‍රී ලංකාව`) : (isTa ? (st.i18n.ta || `${st.location}, இலங்கை`) : (st.i18n.en || `${st.location}, Sri Lanka`));
  const lblLastUpdated = isSi ? "යාවත්කාලීන වූයේ" : (isTa ? "கடைசியாக புதுப்பிக்கப்பட்டது" : "Last updated");
  const lblCurrentWater = isSi ? "වත්මන් ජල මට්ටම" : (isTa ? "தற்போதைய நீர் மட்டம்" : "Current Water Level");
  const lblRiverLevel = isSi ? "ජල මට්ටම" : (isTa ? "நீர் மட்டம்" : "river level");
  const waterStatusText = isSi ? r.status_si : (isTa ? r.status_ta : r.status);
  const lbl24hRain = isSi ? "පැය 24 මුළු වර්ෂාපතනය" : (isTa ? "24-மணி நேர மழைவீழ்ச்சி" : "24-Hour Total Rainfall");
  const lblAccumulated = isSi ? "පසුගිය පැය 24 එකතුව" : (isTa ? "கடந்த 24 மணி நேரத் திரட்சி" : "Accumulated · past 24 h");
  const lblLandslide = isSi ? "නායයෑම් අනතුරු ඇඟවීම · NBRO" : (isTa ? "மண்சரிவு எச்சரிக்கை · NBRO" : "Landslide Alert · NBRO");
  const landslideStatusText = isSi ? ls.status_si : (isTa ? ls.status_ta : ls.status);
  const lblTrend = isSi ? "ජල මට්ටමේ ප්‍රවණතාව" : (isTa ? "நீர் மட்டப் போக்கு" : "River Water Level Trend");
  const lblTrendSub = isSi ? "පසුගිය පැය 24 · පැයෙන් පැය දත්ත" : (isTa ? "கடந்த 24 மணி நேரம் · மணிநேர வாசிப்பு" : "Last 24 hours · hourly readings");
  const nowPill = isSi ? `දැන් ${r.current} m` : (isTa ? `இப்போது ${r.current} m` : `Now ${r.current} m`);
  const lblLocation = isSi ? "ස්ථානය සහ ගංගා ද්‍රෝණිය" : (isTa ? "நிலையம் மற்றும் நதி அமைவிடம்" : "Station & River Location");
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

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>Gan Thotiya Dashboard</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: #F4F6F9; font-family: 'Inter', system-ui, -apple-system, sans-serif; color: #0F172A; width: 1600px; height: 920px; overflow: hidden; -webkit-font-smoothing: antialiased; }
.wrap { width: 1600px; height: 920px; padding: 24px; position: relative; }
.card { background: #fff; border-radius: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 4px 16px rgba(16,24,40,.06); padding: 20px; display: flex; flex-direction: column; min-width: 0; }
.lbl { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #475467; letter-spacing: .01em; }
.lbl svg { width: 16px; height: 16px; fill: none; stroke: #475467; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.chip { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 3px 10px; font-size: 12px; font-weight: 600; }
.live { display: inline-flex; align-items: center; gap: 8px; background: #E8F7EE; color: #0B6B3A; border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 700; letter-spacing: .08em; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #16A34A; }
.big { font-size: 34px; font-weight: 700; letter-spacing: -.02em; }
.sub { font-size: 12px; color: #5F6B7A; }
</style>
</head>
<body>
<div class="wrap">

  <!-- Header -->
  <div style="display: flex; align-items: center; justify-content: space-between; height: 56px; width: 1552px;">
    <div style="display:flex;align-items:center;gap:14px">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#2563EB"></rect><path d="M20 8c4.5 6 8 9.6 8 14a8 8 0 0 1-16 0c0-4.400 3.500-8 8-14z" fill="#fff"></path><path d="M14.500 23c2-1.600 3.500-1.600 5.500 0s3.500 1.600 5.500 0" stroke="#2563EB" stroke-width="1.800" fill="none" stroke-linecap="round"></path></svg>
      <div>
        <div style="font-size:18px;font-weight:700;letter-spacing:-.01em">Gan Thotiya <span style="font-weight:400;color:#475467">— ${titleSub}</span></div>
        <div style="font-size:13px;color:#475467;margin-top:2px">${stationSub}</div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:20px">
      <div style="text-align:right"><div class="sub">${lblLastUpdated}</div><div style="font-size:13px;font-weight:600">${telemetry.timestamp}</div></div>
      <span class="live"><span class="dot"></span>LIVE</span>
    </div>
  </div>

  <!-- Main 3-Column Grid -->
  <div style="display: grid; grid-template-columns: 330px 1fr 400px; gap: 16px; height: 520px; width: 1552px; margin-top: 16px;">
    
    <!-- LEFT 3 CARDS -->
    <div style="display: grid; grid-template-rows: 236px 128px 128px; gap: 16px;">
      
      <!-- Current Water Level Card -->
      <div class="card" style="align-items:center">
        <div class="lbl" style="align-self:flex-start">
          <svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.5 12 3z"></path></svg>
          ${lblCurrentWater}
        </div>
        <svg width="150" height="150" viewBox="0 0 160 160" style="margin-top:6px">
          <defs>
            <clipPath id="wc"><circle cx="80" cy="80" r="66"></circle></clipPath>
            <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#60A5FA"></stop><stop offset="1" stop-color="#2563EB"></stop></linearGradient>
          </defs>
          <circle cx="80" cy="80" r="74" fill="none" stroke="#E8ECF2" stroke-width="8"></circle>
          <circle cx="80" cy="80" r="74" fill="none" stroke="#2563EB" stroke-width="8" stroke-linecap="round" stroke-dasharray="${gaugeFillDash} 465" transform="rotate(-90 80 80)"></circle>
          <circle cx="80" cy="80" r="66" fill="#F5F9FF"></circle>
          <g clip-path="url(#wc)">
            <path d="M0 ${waterWaveY - 6} Q20 ${waterWaveY - 14} 40 ${waterWaveY - 6} T80 ${waterWaveY - 6} T120 ${waterWaveY - 6} T160 ${waterWaveY - 6} V170 H0Z" fill="#93C5FD" opacity=".55"></path>
            <path d="M0 ${waterWaveY} Q20 ${waterWaveY - 7} 40 ${waterWaveY} T80 ${waterWaveY} T120 ${waterWaveY} T160 ${waterWaveY} V170 H0Z" fill="url(#wg)"></path>
          </g>
          <text x="80" y="80" text-anchor="middle" font-family="Inter,sans-serif" font-size="30" font-weight="700" fill="#0F172A">${r.current}<tspan font-size="15" font-weight="600" fill="#475467"> m</tspan></text>
          <text x="80" y="98" text-anchor="middle" font-family="Inter,sans-serif" font-size="11" fill="#475467">${lblRiverLevel}</text>
        </svg>
        <span class="chip" style="background:${r.statusBg};color:${r.statusColor};margin-top:4px">${waterStatusText}</span>
      </div>

      <!-- 24h Rain Card -->
      <div class="card" style="justify-content:space-between">
        <div class="lbl">
          <svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.5 12 3z"></path></svg>
          ${lbl24hRain}
        </div>
        <div style="display:flex;align-items:center;gap:16px">
          <div style="width:56px;height:56px;border-radius:16px;background:#E6F1FF;display:flex;align-items:center;justify-content:center">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="#2563EB"><path d="M12 2.5c3.8 5 6.5 8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 8.2 7.5 12 2.5z"></path></svg>
          </div>
          <div>
            <div class="big" style="line-height:1">${w.rainfall24h} <span style="font-size:16px;font-weight:600;color:#475467">mm</span></div>
            <div class="sub" style="margin-top:6px">${lblAccumulated}</div>
          </div>
        </div>
      </div>

      <!-- Landslide Card -->
      <div class="card" style="justify-content:space-between">
        <div class="lbl">
          <svg viewBox="0 0 24 24"><path d="M3 20h18L14 8l-3 5-2-3z"></path></svg>
          ${lblLandslide}
        </div>
        <div style="display:flex;align-items:center;gap:12px">
          <span class="chip" style="background:${ls.bg};color:${ls.text};font-size:14px;padding:6px 14px">
            <span style="width:10px;height:10px;border-radius:50%;background:${ls.color};display:inline-block"></span>
            ${landslideStatusText}
          </span>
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
          <div style="font-size:16px;font-weight:700">${lblTrend}</div>
          <div class="sub" style="margin-top:2px">${lblTrendSub}</div>
        </div>
        <span class="chip" style="background:#EEF4FF;color:#1D4ED8">${nowPill}</span>
      </div>

      <svg viewBox="0 0 760 380" style="flex:1;min-height:0;width:100%;margin-top:8px">
        <defs>
          <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3B82F6" stop-opacity=".30"></stop><stop offset="1%" stop-color="#3B82F6" stop-opacity="0"></stop></linearGradient>
        </defs>

        <!-- Dynamic Y Grid Lines & Labels -->
        ${gridLinesSvg}
        ${gridLabelsSvg}

        <!-- Threshold dashed lines -->
        <g stroke-dasharray="6 5" stroke-width="1.5">
          <line x1="48" y1="${yAlert}" x2="740" y2="${yAlert}" stroke="#D97706"></line>
          <line x1="48" y1="${yMinor}" x2="740" y2="${yMinor}" stroke="#EA580C"></line>
          <line x1="48" y1="${yMajor}" x2="740" y2="${yMajor}" stroke="#DC2626"></line>
        </g>
        <g font-family="Inter,sans-serif" font-size="11" font-weight="600" text-anchor="end">
          <text x="740" y="${yAlert - 5}" fill="#92400E">Alert ${(th.alert || 2.50).toFixed(2)} m</text>
          <text x="740" y="${yMinor - 5}" fill="#9A3412">Minor flood ${(th.minor || 3.20).toFixed(2)} m</text>
          <text x="740" y="${yMajor - 5}" fill="#B91C1C">Major flood ${(th.major || 4.20).toFixed(2)} m</text>
        </g>

        <!-- Area & Curve -->
        <path d="${areaPath}" fill="url(#ag)"></path>
        <path d="${linePath}" fill="none" stroke="#2563EB" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
        <circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="9" fill="#2563EB" opacity=".18"></circle>
        <circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="5" fill="#fff" stroke="#2563EB" stroke-width="3"></circle>

        <!-- Time labels -->
        <g font-family="Inter,sans-serif" font-size="11" fill="#5F6B7A" text-anchor="middle">
          <text x="48" y="362">${tLabels[0]}</text>
          <text x="168.4" y="362">${tLabels[1]}</text>
          <text x="288.7" y="362">${tLabels[2]}</text>
          <text x="409.1" y="362">${tLabels[3]}</text>
          <text x="529.4" y="362">${tLabels[4]}</text>
          <text x="649.8" y="362">${tLabels[5]}</text>
          <text x="738" y="362">${tLabels[6]}</text>
        </g>
      </svg>
    </div>

    <!-- RIGHT MAP CARD -->
    <div class="card" style="padding:0;overflow:hidden">
      <div style="padding:20px 20px 12px;display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-size:16px;font-weight:700">${lblLocation}</div>
          <div class="sub" style="margin-top:2px">${riverName} · ${st.district}</div>
        </div>
      </div>
      <svg viewBox="0 0 380 440" preserveAspectRatio="xMidYMid slice" style="flex:1;min-height:0;width:100%;display:block">
        <rect width="380" height="440" fill="#EEF2F6"></rect>
        <path d="M0 300C60 280 120 330 190 320S320 270 380 300V440H0Z" fill="#E4EBF2"></path>
        <g fill="#F8FAFC">
          <rect x="20" y="20" width="90" height="70" rx="8"></rect>
          <rect x="250" y="30" width="100" height="90" rx="8"></rect>
          <rect x="270" y="190" width="90" height="70" rx="8"></rect>
          <rect x="30" y="230" width="80" height="90" rx="8"></rect>
          <rect x="60" y="350" width="110" height="70" rx="8"></rect>
        </g>
        <g stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round">
          <path d="M0 200L380 150"></path>
          <path d="M110 0L90 440"></path>
          <path d="M300 0L330 440"></path>
        </g>
        <path d="M-10 60C80 90 120 150 170 190S250 260 230 330S300 400 400 430" fill="none" stroke="#93C5FD" stroke-width="16" stroke-linecap="round" opacity=".45"></path>
        <path d="M-10 60C80 90 120 150 170 190S250 260 230 330S300 400 400 430" fill="none" stroke="#2563EB" stroke-width="6" stroke-linecap="round"></path>
        <g font-family="Inter,sans-serif" font-size="11" fill="#5F6B7A">
          <text x="24" y="130">${st.district}</text>
          <text x="250" y="310" font-style="italic" fill="#1D4ED8">${riverName}</text>
        </g>
        <circle cx="170" cy="190" r="14" fill="#EF4444" opacity=".18"></circle>
        <path d="M170 192C170 192 150 168 150 152a20 20 0 1 1 40 0C190 168 170 192 170 192Z" fill="#EF4444" stroke="#fff" stroke-width="2.5"></path>
        <circle cx="170" cy="152" r="7" fill="#fff"></circle>
        <g>
          <rect x="196" y="130" width="160" height="30" rx="8" fill="#fff"></rect>
          <text x="208" y="149" font-family="Inter,sans-serif" font-size="12" font-weight="600" fill="#0F172A">${stationName}</text>
        </g>
      </svg>
    </div>

  </div>

  <!-- BOTTOM 5 WEATHER CARDS -->
  <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 16px; height: 190px; width: 1552px; margin-top: 16px;">
    
    <!-- Temperature -->
    <div class="card">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"></path></svg>${isSi ? "උෂ්ණත්වය" : (isTa ? "வெப்பநிலை" : "Temperature")}</div>
      <svg viewBox="0 0 160 100" style="flex:1;min-height:0;width:100%">
        <defs>
          <linearGradient id="tg" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="140" y2="0"><stop offset="0%" stop-color="#14B8A6"></stop><stop offset="100%" stop-color="#F97316"></stop></linearGradient>
        </defs>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E8ECF2" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="url(#tg)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${tempDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="Inter,sans-serif" font-size="26" font-weight="700" fill="#0F172A">${w.temperature}<tspan font-size="13" font-weight="600" fill="#475467"> °C</tspan></text>
        <g font-family="Inter,sans-serif" font-size="10" fill="#5F6B7A"><text x="20" y="96" text-anchor="middle">0</text><text x="140" y="96" text-anchor="middle">50</text></g>
      </svg>
    </div>

    <!-- Humidity -->
    <div class="card">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.5 12 3z"></path></svg>${isSi ? "ආර්ද්‍රතාව" : (isTa ? "ஈரப்பதம்" : "Humidity")}</div>
      <svg viewBox="0 0 160 100" style="flex:1;min-height:0;width:100%">
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E8ECF2" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#3B82F6" stroke-width="12" stroke-linecap="round" stroke-dasharray="${humDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="Inter,sans-serif" font-size="26" font-weight="700" fill="#0F172A">${w.humidity}<tspan font-size="13" font-weight="600" fill="#475467"> %</tspan></text>
        <g font-family="Inter,sans-serif" font-size="10" fill="#5F6B7A"><text x="20" y="96" text-anchor="middle">0</text><text x="140" y="96" text-anchor="middle">100</text></g>
      </svg>
    </div>

    <!-- Air Pressure -->
    <div class="card">
      <div class="lbl"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M12 12l4-4"></path></svg>${isSi ? "වායුගෝල පීඩනය" : (isTa ? "வளிமண்டல அழுத்தம்" : "Air Pressure")}</div>
      <svg viewBox="0 0 160 100" style="flex:1;min-height:0;width:100%">
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E8ECF2" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#F59E0B" stroke-width="12" stroke-linecap="round" stroke-dasharray="${pressDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="Inter,sans-serif" font-size="26" font-weight="700" fill="#0F172A">${w.pressure}<tspan font-size="13" font-weight="600" fill="#475467"> hPa</tspan></text>
        <g font-family="Inter,sans-serif" font-size="10" fill="#5F6B7A"><text x="20" y="96" text-anchor="middle">950</text><text x="140" y="96" text-anchor="middle">1050</text></g>
      </svg>
    </div>

    <!-- Current Rainfall -->
    <div class="card">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 8.5 3.5 3.5 0 0 1 17.5 15z"></path><path d="M9 18v2M13 18v2M17 18v2"></path></svg>${isSi ? "වත්මන් වැස්ස" : (isTa ? "தற்போதைய மழை" : "Current Rainfall")}</div>
      <svg viewBox="0 0 160 100" style="flex:1;min-height:0;width:100%">
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#E8ECF2" stroke-width="12" stroke-linecap="round"></path>
        <path d="M20 80A60 60 0 0 1 140 80" pathLength="100" fill="none" stroke="#06B6D4" stroke-width="12" stroke-linecap="round" stroke-dasharray="${rainDash} 100"></path>
        <text x="80" y="76" text-anchor="middle" font-family="Inter,sans-serif" font-size="24" font-weight="700" fill="#0F172A">${w.currentRain}<tspan font-size="11" font-weight="600" fill="#475467"> mm/h</tspan></text>
        <g font-family="Inter,sans-serif" font-size="10" fill="#5F6B7A"><text x="20" y="96" text-anchor="middle">0</text><text x="140" y="96" text-anchor="middle">50</text></g>
      </svg>
    </div>

    <!-- Wind -->
    <div class="card">
      <div class="lbl"><svg viewBox="0 0 24 24"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"></path></svg>${isSi ? "සුළං වේගය හා දිශාව" : (isTa ? "காற்று வேகம் & திசை" : "Wind Speed & Direction")}</div>
      <div style="flex:1;display:flex;align-items:center;gap:14px;min-height:0">
        <svg viewBox="0 0 100 100" style="height:100%;max-height:112px;flex:none">
          <circle cx="50" cy="50" r="44" fill="#fff" stroke="#E2E8F0" stroke-width="2"></circle>
          <g stroke="#CBD5E1" stroke-width="1.5"><line x1="50" y1="8" x2="50" y2="14"></line><line x1="92" y1="50" x2="86" y2="50"></line><line x1="50" y1="92" x2="50" y2="86"></line><line x1="8" y1="50" x2="14" y2="50"></line></g>
          <g font-family="Inter,sans-serif" font-size="9" font-weight="600" fill="#475467" text-anchor="middle"><text x="50" y="25">N</text><text x="77" y="53">E</text><text x="50" y="82">S</text><text x="23" y="53">W</text></g>
          <g transform="rotate(${w.windDirection} 50 50)"><polygon points="50,20 57,50 50,46 43,50" fill="#2563EB"></polygon><polygon points="50,80 57,50 50,54 43,50" fill="#CBD5E1"></polygon></g>
          <circle cx="50" cy="50" r="3.5" fill="#fff" stroke="#2563EB" stroke-width="2"></circle>
        </svg>
        <div>
          <div style="font-size:26px;font-weight:700;letter-spacing:-.02em;line-height:1">${w.windSpeed} <span style="font-size:13px;font-weight:600;color:#475467">km/h</span></div>
          <span class="chip" style="background:#EEF4FF;color:#1D4ED8;margin-top:8px">${w.windCompass} ${w.windDirection}°</span>
        </div>
      </div>
    </div>

  </div>

  <!-- Footer -->
  <div style="text-align: center; font-size: 12px; color: #5F6B7A; padding-top: 10px;">
    Live Data: RiverNet (Irrigation Dept.) • Open-Meteo • NBRO Sri Lanka
  </div>

</div>
</body>
</html>`;
}

module.exports = {
  generateDashboardHTML
};
