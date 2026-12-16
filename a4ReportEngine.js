/**
 * A4 Portrait Report Engine (794x1123)
 * Renders live telemetry into the user-designed WaterLevel & DataSources A4 templates
 * in Sinhala (si), English (en), and Tamil (ta).
 */

const { parseColomboDateParts } = require('./dataService');

const SHORT_MONTHS = {
  si: ['ජන', 'පෙබ', 'මාර්', 'අප්‍රේ', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝ', 'සැප්', 'ඔක්', 'නොවැ', 'දෙසැ'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ta: ['ஜன', 'பிப்', 'மார்', 'ஏப்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆக', 'செப்', 'அக்', 'நவ', 'டிச']
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeLang(lang) {
  const l = String(lang || 'si').toLowerCase();
  return ['si', 'en', 'ta'].includes(l) ? l : 'si';
}

function getLocalizedStationLabel(station, lang) {
  const i18n = station.i18n || {};
  const river = lang === 'si' ? (i18n.river_si || station.location) : (lang === 'ta' ? (i18n.river_ta || station.location) : (i18n.river_en || station.location));
  const stName = lang === 'si' ? (i18n.station_si || '') : (lang === 'ta' ? (i18n.station_ta || '') : (i18n.station_en || ''));
  if (stName && river && stName !== river) {
    return `${river}, ${stName}`;
  }
  return river || station.location || '';
}

function formatA4Timestamp(lang, updatedAt) {
  const p = parseColomboDateParts(updatedAt);
  const timeStr = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  const day = String(p.day).padStart(2, '0');
  const mName = (SHORT_MONTHS[lang] || SHORT_MONTHS.en)[p.monthIdx] || '';

  if (lang === 'si') {
    return `${p.year} ${mName} ${day} · ${timeStr} IST`;
  }
  return `${day} ${mName} ${p.year} · ${timeStr} IST`;
}

function formatPointDateTime(ptDate, fallbackLabel, lang) {
  if (!ptDate || ptDate.monthIdx === undefined || ptDate.day === undefined) {
    return fallbackLabel || '--';
  }
  const mName = (SHORT_MONTHS[lang] || SHORT_MONTHS.en)[ptDate.monthIdx] || '';
  const day = String(ptDate.day).padStart(2, '0');
  return `${mName} ${day} · ${ptDate.hhmm || fallbackLabel || '--'}`;
}

function buildA4Shell(lang, title, innerHtml) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
body{margin:0;background:#F4F6F9}
.pg{width:794px;height:1123px;box-sizing:border-box;padding:30px 36px;background:#F4F6F9;display:flex;flex-direction:column;gap:10px;font-family:'Nirmala UI','Iskoola Pota','Latha','Inter','Noto Sans Sinhala','Noto Sans Tamil',system-ui,sans-serif;color:#0F172A;overflow:hidden}
.card{background:#FFFFFF;border-radius:14px;box-shadow:0 1px 2px rgba(16,24,40,.05),0 4px 14px rgba(16,24,40,.05);padding:16px 18px;box-sizing:border-box}
.h{font-size:11px;font-weight:700;letter-spacing:.06em;color:#475467}
.sub{font-size:11px;color:#5F6B7A;line-height:1.5}
.t{font-size:13px;font-weight:700;line-height:1.35}
.row{display:flex;align-items:center;justify-content:space-between;font-size:12px;padding:6px 0;border-bottom:1px solid #EEF1F5}
.src{display:inline-block;background:#EEF4FF;color:#1D4ED8;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:600}
.tr{display:grid;grid-template-columns:1.4fr 1fr 1.6fr;gap:10px;align-items:center;font-size:12px;min-height:26px;border-top:1px solid #EEF1F5}
.th{display:grid;grid-template-columns:1.4fr 1fr 1.6fr;gap:10px;font-size:10.5px;font-weight:700;color:#5F6B7A;height:22px;align-items:center}
li{margin:0 0 4px}
</style>
</head>
<body>
<div class="pg">
${innerHtml}
</div>
</body>
</html>`;
}

function buildA4Header(subtitle, dateLabel, timestampStr) {
  return `<div style="display:flex;align-items:center;justify-content:space-between;height:56px">
  <div style="display:flex;align-items:center;gap:12px">
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#2563EB"></rect>
      <path d="M20 8c4.5 6 8 9.6 8 14a8 8 0 0 1-16 0c0-4.4 3.5-8 8-14z" fill="#FFFFFF"></path>
      <path d="M14.5 23c2-1.6 3.5-1.6 5.5 0s3.5 1.6 5.5 0" stroke="#2563EB" stroke-width="1.8" fill="none" stroke-linecap="round"></path>
    </svg>
    <div>
      <div style="font-size:18px;font-weight:800;letter-spacing:-.02em">Gan Thotiya</div>
      <div class="sub">${escapeHtml(subtitle)}</div>
    </div>
  </div>
  <div style="text-align:right">
    <div class="sub">${escapeHtml(dateLabel)}</div>
    <div style="font-size:12px;font-weight:700">${escapeHtml(timestampStr)}</div>
  </div>
</div>`;
}

function buildA4Footer(lang) {
  const txt = lang === 'si'
    ? 'සජීවී දත්ත: RiverNet (වාරිමාර්ග දෙපාර්තමේන්තුව) • Open-Meteo • NBRO ශ්‍රී ලංකාව'
    : (lang === 'ta'
      ? 'நேரடி தரவு: RiverNet (நீர்ப்பாசனத் திணைக்களம்) • Open-Meteo • NBRO இலங்கை'
      : 'Live Data: RiverNet (Irrigation Dept.) • Open-Meteo • NBRO Sri Lanka');
  return `<div class="sub" style="text-align:center">${txt}</div>`;
}

function computeA4ChartScale(requiredMax, hasOfficial) {
  if (!hasOfficial && requiredMax <= 2.4) {
    return { maxVal: 2.5, ySteps: [0, 0.6, 1.2, 1.8, 2.4] };
  }
  if (requiredMax <= 4.3) {
    return { maxVal: 4.5, ySteps: [0, 1, 2, 3, 4] };
  }
  if (requiredMax <= 6.3) {
    return { maxVal: 6.5, ySteps: [0, 1.5, 3, 4.5, 6] };
  }
  if (requiredMax <= 10.3) {
    return { maxVal: 10.6, ySteps: [0, 2.5, 5, 7.5, 10] };
  }
  const top = Math.ceil(requiredMax + 1);
  const step = Math.ceil(top / 4);
  return { maxVal: step * 4 + 0.5, ySteps: [0, step, step * 2, step * 3, step * 4] };
}

function mapA4Y(val, maxVal) {
  const bottomY = 214;
  const topY = 14;
  const clamped = Math.max(0, Math.min(val, maxVal));
  const y = bottomY - (clamped / maxVal) * (bottomY - topY);
  return Math.round(y * 10) / 10;
}

function getWaterStatusPill(lvl, hasOfficial, th, lang, isStale = false) {
  if (isNaN(lvl)) {
    return {
      label: lang === 'si' ? 'තහවුරු කළ නොහැක' : (lang === 'ta' ? 'உறுதிப்படுத்த முடியாது' : 'Cannot Verify'),
      bg: '#F1F5F9', color: '#475469', stroke: '#64748B'
    };
  }
  const staleSuffix = isStale ? ' (STALE)' : '';
  if (!hasOfficial) {
    return {
      label: (lang === 'si' ? 'සජීවී අගය' : (lang === 'ta' ? 'நேரலை' : 'Live')) + staleSuffix,
      bg: isStale ? '#FEF3C7' : '#EEF4FF', color: isStale ? '#B45309' : '#1D4ED8', stroke: isStale ? '#D97706' : '#2563EB'
    };
  }
  if (th.critical && lvl >= th.critical) {
    return {
      label: lang === 'si' ? 'අධි අවදානම්' : (lang === 'ta' ? 'மிக ஆபத்து' : 'Critical Flood'),
      bg: '#FEE2E2', color: '#991B1B', stroke: '#DC2626'
    };
  }
  if (th.major && lvl >= th.major) {
    return {
      label: lang === 'si' ? 'මහා ගංවතුර' : (lang === 'ta' ? 'பெரு வெள்ளம்' : 'Major Flood'),
      bg: '#FFEDD5', color: '#9A3412', stroke: '#EA580C'
    };
  }
  if (th.minor && lvl >= th.minor) {
    return {
      label: lang === 'si' ? 'සුළු ගංවතුර' : (lang === 'ta' ? 'சிறு வெள்ளம்' : 'Minor Flood'),
      bg: '#FEF08A', color: '#854D0E', stroke: '#EA580C'
    };
  }
  if (th.alert && lvl >= th.alert) {
    return {
      label: lang === 'si' ? 'අවවාදයයි' : (lang === 'ta' ? 'எச்சரிக்கை' : 'Alert Level'),
      bg: '#FEF9C3', color: '#A16207', stroke: '#D97706'
    };
  }
  return {
    label: lang === 'si' ? 'සාමාන්‍ය' : (lang === 'ta' ? 'இயல்பு' : 'Normal'),
    bg: '#E8F7EE', color: '#0B6B3A', stroke: '#2563EB'
  };
}

function buildReadingSummaryText(lang, opts) {
  const { validLevel, lvl, hasOfficial, th, minVal, minTime, maxVal, maxTime, recentDir } = opts;
  if (!validLevel) {
    return lang === 'si'
      ? 'මෙම මධ්‍යස්ථානය සඳහා දැනට සජීවී ජල මට්ටම් දත්ත ලබාගැනීමට නොහැකිය.'
      : (lang === 'ta'
        ? 'இந்த நிலையத்திற்கு தற்போது நேரலை நீர்மட்டத் தரவு கிடைக்கவில்லை.'
        : 'Live water level telemetry is currently unavailable for this station.');
  }

  const lvlStr = lvl.toFixed(2);
  let statusClause = '';
  if (hasOfficial && (th.alert || th.minor || th.major)) {
    const refLevel = th.alert || th.minor || th.major;
    const diff = refLevel - lvl;
    if (th.major && lvl >= th.major) {
      statusClause = lang === 'si'
        ? `ගං ජල මට්ටම මීටර් ${lvlStr} ක් වන අතර එය මහා ගංවතුර මට්ටම (${th.major.toFixed(2)} m) ඉක්මවා ඇත; අවදානම් ප්‍රදේශවලින් වහාම ආරක්ෂිත ස්ථාන වෙත යන්න.`
        : (lang === 'ta'
          ? `ஆற்று நீர்மட்டம் ${lvlStr} m ஆக உள்ளது; இது பெரு வெள்ள அளவை (${th.major.toFixed(2)} m) தாண்டியுள்ளது, உடனடியாக பாதுகாப்பான இடங்களுக்கு செல்லவும்.`
          : `At ${lvlStr} m, the river has exceeded the Major flood level (${th.major.toFixed(2)} m); follow official DMC evacuation instructions immediately.`);
    } else if (th.minor && lvl >= th.minor) {
      statusClause = lang === 'si'
        ? `ගං ජල මට්ටම මීටර් ${lvlStr} ක් වන අතර එය සුළු ගංවතුර මට්ටම (${th.minor.toFixed(2)} m) ඉක්මවා ඇත; පහත් බිම් පිළිබඳව විමසිලිමත් වන්න.`
        : (lang === 'ta'
          ? `ஆற்று நீர்மட்டம் ${lvlStr} m ஆக உள்ளது; இது சிறு வெள்ள அளவை (${th.minor.toFixed(2)} m) தாண்டியுள்ளது, தாழ்வான பகுதிகளில் எச்சரிக்கையாக இருக்கவும்.`
          : `At ${lvlStr} m, the river has reached Minor flood level (${th.minor.toFixed(2)} m); stay alert in low-lying areas.`);
    } else if (th.alert && lvl >= th.alert) {
      statusClause = lang === 'si'
        ? `ගං ජල මට්ටම මීටර් ${lvlStr} ක් වන අතර එය අවවාද මට්ටම (${th.alert.toFixed(2)} m) ඉක්මවා ඇත; ගංවතුර අවදානම පිළිබඳ අවධානයෙන් සිටින්න.`
        : (lang === 'ta'
          ? `ஆற்று நீர்மட்டம் ${lvlStr} m ஆக உள்ளது; இது எச்சரிக்கை அளவை (${th.alert.toFixed(2)} m) தாண்டியுள்ளது, கவனமாக இருக்கவும்.`
          : `At ${lvlStr} m, the river is above the Alert level (${th.alert.toFixed(2)} m); monitor updates closely.`);
    } else {
      const margin = Math.max(0, diff).toFixed(2);
      statusClause = lang === 'si'
        ? `ගං ජල මට්ටම මීටර් ${lvlStr} ක් වන අතර එය අවවාද මට්ටමට (මීටර් ${refLevel.toFixed(2)}) වඩා මීටර් ${margin} කින් පහළය; එබැවින් ගංවතුර අනතුරු ඇඟවීමක් අදාළ නොවේ.`
        : (lang === 'ta'
          ? `நீர்மட்டம் ${lvlStr} m; இது எச்சரிக்கை அளவான ${refLevel.toFixed(2)} m-ஐ விட ${margin} m குறைவு, எனவே வெள்ள எச்சரிக்கை பொருந்தாது.`
          : `At ${lvlStr} m the river is ${margin} m below the Alert level (${refLevel.toFixed(2)} m), so no flood warning applies.`);
    }
  } else {
    statusClause = lang === 'si'
      ? `ගං ජල මට්ටම මීටර් ${lvlStr} කි. මෙම මධ්‍යස්ථානය සඳහා නිල ගංවතුර අනතුරු මට්ටම් නොමැත.`
      : (lang === 'ta'
        ? `தற்போதைய நீர்மட்டம் ${lvlStr} m ஆகும். இந்த நிலையத்திற்கு அதிகாரப்பூர்வ வெள்ள எச்சரிக்கை வரம்புகள் இல்லை.`
        : `The current river level is ${lvlStr} m. Official flood alert thresholds are not configured for this station.`);
  }

  let historyClause = '';
  if (minVal !== null && maxVal !== null) {
    const trendPhrase = lang === 'si'
      ? (recentDir > 0 ? 'පසුගිය පැය කිහිපය තුළ ක්‍රමයෙන් ඉහළ යමින් පවතී.' : (recentDir < 0 ? 'පසුව අඩු වෙමින් පවතී.' : 'අවසන් පැය කිහිපය තුළ ස්ථාවරව පවතී.'))
      : (lang === 'ta'
        ? (recentDir > 0 ? 'கடந்த சில மணி நேரமாக உயர்ந்து வருகிறது.' : (recentDir < 0 ? 'பின்னர் குறைந்து வருகிறது.' : 'கடந்த சில மணி நேரமாக நிலையாக உள்ளது.'))
        : (recentDir > 0 ? 'and has been rising over recent hours.' : (recentDir < 0 ? 'and has eased back recently.' : 'and has been steady over the last few hours.')));

    historyClause = lang === 'si'
      ? ` මට්ටම ${minTime} පමණ අඩුම අගය වන මීටර් ${minVal.toFixed(2)} ද, ${maxTime} පමණ ඉහළම අගය වන මීටර් ${maxVal.toFixed(2)} ද වූ අතර ${trendPhrase}`
      : (lang === 'ta'
        ? ` நீர்மட்டம் ${minTime} அளவில் குறைந்தபட்சமாக ${minVal.toFixed(2)} m ஆகவும், ${maxTime} அளவில் அதிகபட்சமாக ${maxVal.toFixed(2)} m ஆகவும் இருந்து, ${trendPhrase}`
        : ` The level was lowest at ${minVal.toFixed(2)} m around ${minTime}, peaked at ${maxVal.toFixed(2)} m around ${maxTime}, ${trendPhrase}`);
  }

  return statusClause + historyClause;
}

function generateWaterLevelA4HTML(telemetry, rawLang = 'si') {
  const lang = normalizeLang(rawLang);
  const st = telemetry.station || {};
  const r = telemetry.waterLevel || {};
  const th = telemetry.thresholds || {};
  const hasOfficial = Boolean(telemetry.hasOfficialThresholds);

  const lvl = parseFloat(r.current);
  const validLevel = !isNaN(lvl);
  const stationLabel = getLocalizedStationLabel(st, lang);
  const timestampStr = formatA4Timestamp(lang, r.observationAtUtc || r.updatedAt);

  const rawHistory = Array.isArray(r.history) ? r.history.map(Number).filter(v => !isNaN(v)) : [];
  const rawLabels = Array.isArray(r.timeLabels) ? r.timeLabels : [];
  const rawDates = Array.isArray(r.pointDates) ? r.pointDates : [];
  const pairCount = Math.min(rawHistory.length, rawLabels.length);
  const series = pairCount > 0 ? rawHistory.slice(-pairCount) : rawHistory;
  const labels = pairCount > 0 ? rawLabels.slice(-pairCount) : series.map((_, i) => `${String(i).padStart(2, '0')}:00`);
  const dates = pairCount > 0 && rawDates.length >= pairCount ? rawDates.slice(-pairCount) : [];

  const gridCount = Math.min(24, series.length);
  const gridStart = Math.max(0, series.length - gridCount);
  const gridSeries = series.slice(gridStart);
  const gridLabels = labels.slice(gridStart);
  const gridDates = dates.slice(gridStart);

  // Min / Max / Change
  let minVal = null, minTime = '--', maxVal = null, maxTime = '--';
  for (let i = 0; i < series.length; i++) {
    const v = series[i];
    const t = formatPointDateTime(dates[i], labels[i], lang);
    if (minVal === null || v < minVal) { minVal = v; minTime = t; }
    if (maxVal === null || v > maxVal) { maxVal = v; maxTime = t; }
  }
  const firstVal = series.length > 0 ? series[0] : null;
  const firstTime = series.length > 0 ? formatPointDateTime(dates[0], labels[0], lang) : '--';
  const lastVal = series.length > 0 ? series[series.length - 1] : (validLevel ? lvl : null);
  const changeVal = (firstVal !== null && lastVal !== null) ? (lastVal - firstVal) : null;
  const recentBase = series.length >= 4 ? series[series.length - 4] : firstVal;
  const recentDiff = (lastVal !== null && recentBase !== null) ? (lastVal - recentBase) : 0;
  const recentDir = recentDiff > 0.02 ? 1 : (recentDiff < -0.02 ? -1 : 0);

  // Chart scale & SVG coordinates
  const requiredMax = hasOfficial
    ? Math.max(validLevel ? lvl * 1.15 : 0, maxVal !== null ? maxVal * 1.1 : 0, th.critical || 0, th.major || 0, th.minor || 0, th.alert || 0, 4.2)
    : Math.max(validLevel ? lvl * 1.3 : 2.0, maxVal !== null ? maxVal * 1.2 : 0, 2.0);
  const { maxVal: chartMax, ySteps } = computeA4ChartScale(requiredMax, hasOfficial);

  const pill = getWaterStatusPill(lvl, hasOfficial, th, lang, Boolean(r.isStale));
  const gaugeMax = hasOfficial ? chartMax : Math.max(chartMax, st.maxLevel || 4.5);
  const gaugeCirc = 465;
  const gaugeDash = validLevel ? Math.min(460, Math.max(24, Math.round((lvl / gaugeMax) * gaugeCirc))) : 0;
  const waveY = validLevel ? Math.round(135 - Math.min(1, lvl / gaugeMax) * 65) : 155;

  // Threshold breakdown rows inside Hero Card
  let breakdownRows = '';
  const lblNow = lang === 'si' ? 'දැන්' : (lang === 'ta' ? 'இப்போது' : 'Now');
  const nowValStr = validLevel ? `${lvl.toFixed(2)} m` : '--';

  if (hasOfficial) {
    const lblMajor = lang === 'si' ? 'මහා ගංවතුර' : (lang === 'ta' ? 'பெரு வெள்ளம்' : 'Major flood');
    const lblMinor = lang === 'si' ? 'සුළු ගංවතුර' : (lang === 'ta' ? 'சிறு வெள்ளம்' : 'Minor flood');
    const lblAlert = lang === 'si' ? 'අවවාදය' : (lang === 'ta' ? 'எச்சரிக்கை' : 'Alert');
    const refThresh = th.alert || th.minor || th.major;
    let marginLabel, marginValStr;
    if (validLevel && refThresh) {
      const diff = refThresh - lvl;
      if (diff >= 0) {
        marginLabel = lang === 'si' ? 'අවවාද මට්ටමට ඇති පරතරය' : (lang === 'ta' ? 'எச்சரிக்கை அளவுக்கும் உள்ள இடைவெளி' : 'Margin below Alert level');
        marginValStr = `${diff.toFixed(2)} m`;
      } else {
        marginLabel = lang === 'si' ? 'අවවාද මට්ටම ඉක්මවූ ප්‍රමාණය' : (lang === 'ta' ? 'எச்சரிக்கை அளவை விட அதிகம்' : 'Above Alert level');
        marginValStr = `+${Math.abs(diff).toFixed(2)} m`;
      }
    } else {
      marginLabel = lang === 'si' ? 'අවවාද මට්ටමට ඇති පරතරය' : (lang === 'ta' ? 'எச்சரிக்கை அளவுக்கும் உள்ள இடைவெளி' : 'Margin below Alert level');
      marginValStr = '--';
    }

    breakdownRows = `
      ${th.major ? `<div class="row"><span><span style="width:10px;height:10px;border-radius:50%;background:#DC2626;display:inline-block;margin-right:8px"></span>${lblMajor}</span><b>${th.major.toFixed(2)} m</b></div>` : ''}
      ${th.minor ? `<div class="row"><span><span style="width:10px;height:10px;border-radius:50%;background:#EA580C;display:inline-block;margin-right:8px"></span>${lblMinor}</span><b>${th.minor.toFixed(2)} m</b></div>` : ''}
      ${th.alert ? `<div class="row"><span><span style="width:10px;height:10px;border-radius:50%;background:#D97706;display:inline-block;margin-right:8px"></span>${lblAlert}</span><b>${th.alert.toFixed(2)} m</b></div>` : ''}
      <div class="row" style="color:#1D4ED8"><span><span style="width:10px;height:10px;border-radius:50%;background:#2563EB;display:inline-block;margin-right:8px"></span>${lblNow}</span><b>${nowValStr}</b></div>
      <div class="row" style="border-bottom:0"><span style="color:#475467">${marginLabel}</span><b>${marginValStr}</b></div>`;
  } else {
    const basinText = lang === 'si' ? (st.i18n?.basin_si || '-') : (lang === 'ta' ? (st.i18n?.basin_ta || '-') : (st.i18n?.basin_en || '-'));
    const trendText = r.trend ? (r.trend[lang] || r.trend.en || '--') : '--';
    const lblDistrict = lang === 'si' ? 'දිස්ත්‍රික්කය' : (lang === 'ta' ? 'மாவட்டம்' : 'District');
    const lblBasin = lang === 'si' ? 'ගං ද්‍රෝණිය' : (lang === 'ta' ? 'நதிப் படுகை' : 'River basin');
    const lblTrendRow = lang === 'si' ? 'ප්‍රවණතාව' : (lang === 'ta' ? 'போக்கு' : 'Recent trend');
    const lblNoTh = lang === 'si' ? 'නිල ගංවතුර සීමා මට්ටම් නොමැත' : (lang === 'ta' ? 'அதிகாரப்பூர்வ வெள்ள வரம்புகள் இல்லை' : 'No official flood thresholds configured');
    breakdownRows = `
      <div class="row"><span style="color:#475467">${lblBasin}</span><b>${escapeHtml(basinText)}</b></div>
      <div class="row"><span style="color:#475467">${lblDistrict}</span><b>${escapeHtml(st.district || '-')}</b></div>
      <div class="row"><span style="color:#475467">${lblTrendRow}</span><b>${escapeHtml(trendText)}</b></div>
      <div class="row" style="color:#1D4ED8"><span><span style="width:10px;height:10px;border-radius:50%;background:#2563EB;display:inline-block;margin-right:8px"></span>${lblNow}</span><b>${nowValStr}</b></div>
      <div class="row" style="border-bottom:0"><span class="sub">${lblNoTh}</span><b>—</b></div>`;
  }

  // Trend SVG lines, paths, labels
  const gridSvg = ySteps.map(v => `<line x1="50" y1="${mapA4Y(v, chartMax)}" x2="780" y2="${mapA4Y(v, chartMax)}"></line>`).join('');
  const yLabelSvg = ySteps.map(v => {
    const y = mapA4Y(v, chartMax) + 4;
    const labelTxt = Number.isInteger(v) ? `${v} m` : `${v.toFixed(1)} m`;
    return `<text x="42" y="${y}">${labelTxt}</text>`;
  }).join('');

  let threshLinesSvg = '';
  let threshLabelsSvg = '';
  if (hasOfficial) {
    const threshDefs = [
      { key: 'alert', color: '#D97706', textColor: '#92400E', label: lang === 'si' ? 'අවවාදය' : (lang === 'ta' ? 'எச்சரிக்கை' : 'Alert') },
      { key: 'minor', color: '#EA580C', textColor: '#9A3412', label: lang === 'si' ? 'සුළු ගංවතුර' : (lang === 'ta' ? 'சிறு வெள்ளம்' : 'Minor flood') },
      { key: 'major', color: '#DC2626', textColor: '#B91C1C', label: lang === 'si' ? 'මහා ගංවතුර' : (lang === 'ta' ? 'பெரு வெள்ளம்' : 'Major flood') }
    ];
    for (const td of threshDefs) {
      if (th[td.key]) {
        const y = mapA4Y(th[td.key], chartMax);
        const txtY = y < 28 ? y + 14 : y - 5;
        threshLinesSvg += `<line x1="50" y1="${y}" x2="780" y2="${y}" stroke="${td.color}"></line>`;
        threshLabelsSvg += `<text x="780" y="${txtY}" fill="${td.textColor}">${td.label} ${th[td.key].toFixed(2)} m</text>`;
      }
    }
  }

  let linePath = '', areaPath = '', endX = 780, endY = 214;
  if (series.length >= 2) {
    const stepX = (780 - 50) / (series.length - 1);
    const pts = series.map((v, idx) => ({
      x: Math.round((50 + idx * stepX) * 10) / 10,
      y: mapA4Y(v, chartMax)
    }));
    linePath = `M${pts[0].x} ${pts[0].y}` + pts.slice(1).map(p => `L${p.x} ${p.y}`).join('');
    areaPath = `${linePath}L${pts[pts.length - 1].x} 214H50Z`;
    endX = pts[pts.length - 1].x;
    endY = pts[pts.length - 1].y;
  }

  const tickCount = 7;
  let xTickSvg = '';
  if (labels.length >= 2) {
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.min(labels.length - 1, Math.round((i / (tickCount - 1)) * (labels.length - 1)));
      const x = i === tickCount - 1 ? 772 : Math.round((50 + (idx / (labels.length - 1)) * (780 - 50)) * 10) / 10;
      xTickSvg += `<text x="${x}" y="236">${escapeHtml(labels[idx] || '')}</text>`;
    }
  }

  const hourlyGridHtml = gridSeries.map((val, idx) => {
    const dtLabel = formatPointDateTime(gridDates[idx], gridLabels[idx], lang);
    return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;padding:4px 8px;background:#F7F9FC;border-radius:8px;white-space:nowrap"><span style="color:#5F6B7A">${escapeHtml(dtLabel)}</span><b style="font-size:12px">${val.toFixed(2)}</b></div>`;
  }).join('');

  // Localized headings
  const subTitle = lang === 'si' ? 'ජල මට්ටම් වාර්තාව' : (lang === 'ta' ? 'நீர்மட்ட அறிக்கை' : 'Water Level Report');
  const lblReportDate = lang === 'si' ? 'වාර්තා දිනය' : (lang === 'ta' ? 'அறிக்கை தேதி' : 'Report date');
  const mainTitle = lang === 'si'
    ? `ගං ජල මට්ටම — ${stationLabel}`
    : (lang === 'ta' ? `ஆற்று நீர்மட்டம் — ${stationLabel}` : `River Water Level — ${stationLabel}`);
  const metaSub = lang === 'si'
    ? `වාර්තා කාලය: පසුගිය පැය 24 · මූලාශ්‍රය: RiverNet (වාරිමාර්ග දෙපාර්තමේන්තුව)`
    : (lang === 'ta'
      ? `அறிக்கைக் காலம்: கடந்த 24 மணி · மூலம்: RiverNet (நீர்ப்பாசனத் திணைக்களம்)`
      : `Reporting window: last 24 hours · Source: RiverNet (Irrigation Dept.)`);
  const lblRiverLvl = lang === 'si' ? 'ගං ජල මට්ටම' : (lang === 'ta' ? 'ஆற்று நீர்மட்டம்' : 'river level');
  const lblCurWater = lang === 'si' ? 'වත්මන් ජල මට්ටම' : (lang === 'ta' ? 'தற்போதைய நீர்மட்டம்' : 'Current water level');
  const lblLowest = lang === 'si' ? 'අඩුම' : (lang === 'ta' ? 'குறைந்தது' : 'Lowest');
  const lblHighest = lang === 'si' ? 'වැඩිම' : (lang === 'ta' ? 'அதிகமானது' : 'Highest');
  const lblChangeSince = lang === 'si'
    ? `${firstTime} සිට වෙනස`
    : (lang === 'ta' ? `${firstTime} முதல் மாற்றம்` : `Change since ${firstTime}`);
  const lblTrendCard = lang === 'si' ? 'ජල මට්ටම — පැය 24 ප්‍රවණතාව' : (lang === 'ta' ? 'நீர்மட்டம் — 24 மணி போக்கு' : 'Water level — 24-hour trend');
  const lblHourlySub = lang === 'si' ? 'පැයෙන් පැය කියවීම්, මීටර්' : (lang === 'ta' ? 'மணிநேர அளவீடுகள், மீட்டர்' : 'Hourly readings, metres');
  const lblHourlyCard = lang === 'si' ? 'පැයෙන් පැය කියවීම් (m)' : (lang === 'ta' ? 'மணிநேர அளவீடுகள் (m)' : 'Hourly readings (m)');
  const lblReadingTitle = lang === 'si' ? 'මට්ටම කියවීම' : (lang === 'ta' ? 'அளவைப் புரிந்துகொள்ள' : 'Reading the level');
  const readingNote = lang === 'si'
    ? 'මෙහි දැක්වෙන්නේ RiverNet මධ්‍යස්ථානයේ සජීවී කියවීම් වේ. සජීවී අගයන් ලැබෙන මූලාශ්‍ර "දත්ත මූලාශ්‍ර" ලේඛනයේ දක්වා ඇත.'
    : (lang === 'ta'
      ? 'இங்குள்ளவை RiverNet நிலையத்தின் நேரலை அளவீடுகள் ஆகும். நேரலை மதிப்புகள் எங்கிருந்து வருகின்றன என்பதை "தரவு மூலங்கள்" ஆவணம் விளக்குகிறது.'
      : 'Figures reflect live telemetry from RiverNet. The Data Sources report explains how each live value is collected and prepared.');

  const readingBody = buildReadingSummaryText(lang, {
    validLevel, lvl, hasOfficial, th, minVal, minTime, maxVal, maxTime, recentDir
  });

  const changeStr = changeVal !== null
    ? `${changeVal > 0 ? '+' : ''}${changeVal.toFixed(2)}`
    : '--';
  const lowStr = minVal !== null ? minVal.toFixed(2) : '--';
  const highStr = maxVal !== null ? maxVal.toFixed(2) : '--';
  const centerNum = validLevel ? lvl.toFixed(2) : '--';
  const noHourlyMsg = lang === 'si'
    ? 'පැයෙන් පැය දත්ත දැනට නොමැත'
    : (lang === 'ta' ? 'மணிநேரத் தரவு தற்போது இல்லை' : 'No hourly data available');

  const body = `
${buildA4Header(subTitle, lblReportDate, timestampStr)}

<div style="min-height:46px;display:flex;flex-direction:column;justify-content:center">
  <div style="font-size:21px;font-weight:800;letter-spacing:-.02em;line-height:1.3">${escapeHtml(mainTitle)}</div>
  <div class="sub" style="margin-top:2px">${escapeHtml(metaSub)}</div>
</div>

<div class="card" style="height:188px;display:flex;align-items:center;gap:22px">
  <div style="position:relative;width:150px;height:150px;flex:none">
    <svg width="150" height="150" viewBox="0 0 160 160" role="img" aria-label="Water level ${centerNum} m">
      <defs>
        <clipPath id="wc"><circle cx="80" cy="80" r="65"></circle></clipPath>
        <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#60A5FA"></stop><stop offset="1" stop-color="#2563EB"></stop></linearGradient>
      </defs>
      <circle cx="80" cy="80" r="74" fill="none" stroke="#E8ECF2" stroke-width="8"></circle>
      <circle cx="80" cy="80" r="74" fill="none" stroke="${pill.stroke}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${gaugeDash} 465" transform="rotate(-90 80 80)"></circle>
      <circle cx="80" cy="80" r="65" fill="#F3F8FF"></circle>
      <g clip-path="url(#wc)">
        <path d="M0 ${waveY - 6} Q20 ${waveY - 14} 40 ${waveY - 6} T80 ${waveY - 6} T120 ${waveY - 6} T160 ${waveY - 6} V170 H0Z" fill="#93C5FD" opacity="0.6"></path>
        <path d="M0 ${waveY} Q20 ${waveY - 7} 40 ${waveY} T80 ${waveY} T120 ${waveY} T160 ${waveY} V170 H0Z" fill="url(#wg)"></path>
      </g>
    </svg>
    <div style="position:absolute;left:0;right:0;top:44px;text-align:center">
      <div style="font-size:30px;font-weight:800;letter-spacing:-.03em;line-height:1">${centerNum}<span style="font-size:14px;font-weight:600;color:#475467"> m</span></div>
      <div class="sub" style="margin-top:4px">${escapeHtml(lblRiverLvl)}</div>
    </div>
  </div>
  <div style="flex:1;min-width:0">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <div class="t">${escapeHtml(lblCurWater)}</div>
      <span style="background:${pill.bg};color:${pill.color};border-radius:999px;padding:3px 12px;font-size:12px;font-weight:600">${escapeHtml(pill.label)}</span>
    </div>
    ${breakdownRows}
  </div>
</div>

<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">
  <div class="card" style="padding:12px 14px"><div class="h">${escapeHtml(lblLowest)}</div><div style="font-size:19px;font-weight:800;margin-top:6px;white-space:nowrap">${lowStr} <span style="font-size:11px;font-weight:600;color:#475467">m · ${escapeHtml(minTime)}</span></div></div>
  <div class="card" style="padding:12px 14px"><div class="h">${escapeHtml(lblHighest)}</div><div style="font-size:19px;font-weight:800;margin-top:6px;white-space:nowrap">${highStr} <span style="font-size:11px;font-weight:600;color:#475467">m · ${escapeHtml(maxTime)}</span></div></div>
  <div class="card" style="padding:12px 14px"><div class="h">${escapeHtml(lblChangeSince)}</div><div style="font-size:19px;font-weight:800;margin-top:6px;white-space:nowrap">${changeStr} <span style="font-size:11px;font-weight:600;color:#475467">m</span></div></div>
</div>

<div class="card" style="height:226px;display:flex;flex-direction:column">
  <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
    <div class="t">${escapeHtml(lblTrendCard)}</div>
    <div class="sub">${escapeHtml(lblHourlySub)}</div>
  </div>
  <svg viewBox="0 0 800 244" role="img" aria-label="24 hour water level trend" style="flex:1;min-height:0;width:100%;margin-top:4px">
    <defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B82F6" stop-opacity="0.3"></stop><stop offset="1" stop-color="#3B82F6" stop-opacity="0"></stop></linearGradient></defs>
    <g stroke="#E8ECF2">${gridSvg}</g>
    <g font-family="Inter,sans-serif" font-size="11" fill="#5F6B7A" text-anchor="end">${yLabelSvg}</g>
    <g stroke-dasharray="6 5" stroke-width="1.5">${threshLinesSvg}</g>
    <g font-family="Inter,'Noto Sans Sinhala','Noto Sans Tamil',sans-serif" font-size="11" font-weight="600" text-anchor="end">${threshLabelsSvg}</g>
    ${areaPath ? `<path d="${areaPath}" fill="url(#ag)"></path>` : ''}
    ${linePath ? `<path d="${linePath}" fill="none" stroke="#2563EB" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>` : ''}
    ${series.length >= 2 ? `<circle cx="${endX}" cy="${endY}" r="9" fill="#2563EB" opacity="0.18"></circle><circle cx="${endX}" cy="${endY}" r="5" fill="#FFFFFF" stroke="#2563EB" stroke-width="3"></circle>` : ''}
    <g font-family="Inter,sans-serif" font-size="11" fill="#5F6B7A" text-anchor="middle">${xTickSvg}</g>
  </svg>
</div>

<div class="card" style="padding:12px 18px">
  <div class="t" style="margin-bottom:6px">${escapeHtml(lblHourlyCard)}</div>
  <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px">${hourlyGridHtml || `<div class="sub">${escapeHtml(noHourlyMsg)}</div>`}</div>
</div>

<div class="card" style="flex:1;min-height:0;padding:12px 18px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden">
  <div>
    <div class="t">${escapeHtml(lblReadingTitle)}</div>
    <div style="font-size:11.5px;line-height:1.5;margin-top:4px;color:#1F2A37">${escapeHtml(readingBody)}</div>
  </div>
  <div class="sub" style="margin-top:6px;border-top:1px solid #EEF1F5;padding-top:6px">${escapeHtml(readingNote)}</div>
</div>

${buildA4Footer(lang)}`;

  return buildA4Shell(lang, `Gan Thotiya Water Level Report (${lang})`, body);
}

const DATA_SOURCES_COPY = {
  si: {
    pageTitle: 'Gan Thotiya Data Sources සිංහල',
    subtitle: 'දත්ත මූලාශ්‍ර සහ ක්‍රමවේදය',
    dateLabel: 'වාර්තා දිනය',
    heading: 'ඩෑෂ්බෝඩ් දත්ත ලැබෙන්නේ කොහෙන්ද',
    subPrefix: 'Gan Thotiya —',
    subSuffix: '· RiverNet API හරහා ඕනෑම ප්‍රදේශයකට භාවිතා කළ හැක',
    provTitle: ['RiverNet — වාරිමාර්ග දෙපාර්තමේන්තුව', 'Open-Meteo', 'NBRO ශ්‍රී ලංකාව'],
    provProvidesLbl: 'ලබා දෙන්නේ:',
    provFeedsLbl: 'යොදන්නේ:',
    provProvides: [
      'මධ්‍යස්ථානයේ ගං ජල මට්ටම සහ අවවාද, සුළු ගංවතුර, මහා ගංවතුර මට්ටම්.',
      'උෂ්ණත්වය, ආර්ද්‍රතාව, වායු පීඩනය, වර්ෂාපතනය, සුළං වේගය සහ දිශාව.',
      'ප්‍රදේශය සඳහා නායයෑම් අනතුරු ඇඟවීමේ මට්ටම.'
    ],
    provFeeds: [
      'ජල මට්ටම් ගේජ් එක, පැය 24 ප්‍රවණතා ප්‍රස්තාරය, සීමා මට්ටම් ඉරි.',
      'පැය 24 වර්ෂාපතන කාඩ් එක සහ කාලගුණ ගේජ් පහ.',
      'නායයෑම් අනතුරු ඇඟවීමේ කාඩ් එක.'
    ],
    tableTitle: 'ඩෑෂ්බෝඩ් එකේ එක් එක් අගය ලැබෙන මූලාශ්‍රය',
    th: ['ඩෑෂ්බෝඩ් අංගය', 'මූලාශ්‍රය', 'පෙන්වන ආකාරය / සජීවී අගය'],
    items: {
      level: 'වත්මන් ජල මට්ටම',
      trend: 'ජල මට්ටමේ ප්‍රවණතාව',
      rain24: 'පැය 24 මුළු වර්ෂාපතනය',
      landslide: 'නායයෑම් අනතුරු ඇඟවීම',
      temp: 'උෂ්ණත්වය',
      hum: 'ආර්ද්‍රතාව',
      press: 'වායු පීඩනය',
      rainNow: 'වත්මන් වර්ෂාපතනය',
      wind: 'සුළං වේගය සහ දිශාව'
    },
    ringGauge: 'රවුම් ගේජ්',
    trendShown: 'සීමා මට්ටම් ඉරි සහිත පැය 24 රේඛා ප්‍රස්තාරය',
    dial: 'ඩයලය',
    compassLabel: 'කම්පස්',
    prepTitle: 'අගයන් සකස් කරන ආකාරය',
    prepBullets: [
      'පැය 24 වර්ෂාපතනය යනු අවසන් පැය 24 හි පැයෙන් පැය වර්ෂාපත අගයන්හි එකතුවයි.',
      'අංශක වලින් ඇති සුළං දිශාව කම්පස් දිශාවකට හරවයි (උදා: 315° = NW).',
      'ජල මට්ටමේ තත්ත්වය, කියවීම මධ්‍යස්ථානයේ අවවාද, සුළු ගංවතුර, මහා ගංවතුර මට්ටම් සමඟ සසඳයි.',
      'නායයෑම් කාඩ් එක NBRO මට්ටම පියවර හතරක පරිමාණයකින් පෙන්වයි: ආරක්ෂිත, 1 වන මට්ටම නිරීක්ෂණය, 2 වන මට්ටම අවවාදය, 3 වන මට්ටම ඉවත් වීම.'
    ],
    verifyTitle: 'දත්ත මූලාශ්‍ර හා විශ්වසනීයත්වය',
    verifyBullets: [
      'RiverNet API: ශ්‍රී ලංකා වාරිමාර්ග දෙපාර්තමේන්තුවේ නිල ජල මාපක මධ්‍යස්ථාන 61 හි සජීවී දත්ත.',
      'Open-Meteo: මධ්‍යස්ථානයේ නිවැරදි GPS ඛණ්ඩාංක මත පදනම් වූ කාලගුණ දත්ත (මිනිත්තු 5 කට වරක් යාවත්කාලීන වේ).',
      'NBRO / DMC: ජාතික ගොඩනැගිලි පර්යේෂණ සංවිධානයේ නිල නායයෑම් පූර්ව අනතුරු ඇඟවීම්.',
      'හදිසි ආපදා අවස්ථාවකදී ආපදා කළමනාකරණ මධ්‍යස්ථානයේ (117) නිල නිවේදන පමණක් පිළිපදින්න.'
    ],
    bottomNote: 'ඉහත වගුවේ දැක්වෙන්නේ මෙම මධ්‍යස්ථානය සඳහා දැනට ලැබෙන සජීවී දත්ත සහ ඒවායේ නිල මූලාශ්‍රයි.'
  },
  en: {
    pageTitle: 'Gan Thotiya Data Sources English',
    subtitle: 'Data Sources & Methodology',
    dateLabel: 'Report date',
    heading: 'Where the Dashboard Data Comes From',
    subPrefix: 'Gan Thotiya —',
    subSuffix: '· usable for any region via the RiverNet API',
    provTitle: ['RiverNet — Irrigation Department', 'Open-Meteo', 'NBRO Sri Lanka'],
    provProvidesLbl: 'Provides:',
    provFeedsLbl: 'Feeds:',
    provProvides: [
      'River water level at the station, and the Alert, Minor flood and Major flood levels.',
      'Temperature, humidity, air pressure, rainfall, wind speed and direction.',
      'Landslide warning level for the area.'
    ],
    provFeeds: [
      'Water level gauge, 24-hour trend chart, threshold lines.',
      '24-hour rainfall card and the five climate gauges.',
      'Landslide alert card.'
    ],
    tableTitle: 'Where each dashboard value comes from',
    th: ['Dashboard item', 'Source', 'Shown as / Live reading'],
    items: {
      level: 'Current water level',
      trend: 'Water level trend',
      rain24: '24-hour total rainfall',
      landslide: 'Landslide alert',
      temp: 'Temperature',
      hum: 'Humidity',
      press: 'Air pressure',
      rainNow: 'Current rainfall',
      wind: 'Wind speed & direction'
    },
    ringGauge: 'ring gauge',
    trendShown: '24 h line chart with threshold lines',
    dial: 'dial',
    compassLabel: 'compass',
    prepTitle: 'How values are prepared',
    prepBullets: [
      '24-hour rainfall is the sum of the last 24 hourly rainfall values.',
      'Wind direction in degrees is converted to a compass point (e.g. 315° = NW).',
      'Water-level status compares the reading with the station’s Alert, Minor flood and Major flood levels.',
      'The landslide card shows the NBRO level on a four-step scale: Safe, Level 1 Watch, Level 2 Alert, Level 3 Evacuate.'
    ],
    verifyTitle: 'Data Sources & Reliability',
    verifyBullets: [
      'RiverNet API: Live telemetry across 61 official Sri Lanka Irrigation Department river gauges.',
      'Open-Meteo: Hyper-local weather data queried for each station’s exact GPS coordinates (5-min cache).',
      'NBRO / DMC: Official Sri Lanka landslide early warning bulletins parsed automatically.',
      'In an emergency, always follow official Disaster Management Centre (117) announcements.'
    ],
    bottomNote: 'Values in the table above show the live readings currently fetched for this station and their official sources.'
  },
  ta: {
    pageTitle: 'Gan Thotiya Data Sources தமிழ்',
    subtitle: 'தரவு மூலங்களும் முறையும்',
    dateLabel: 'அறிக்கை தேதி',
    heading: 'டாஷ்போர்டு தரவு எங்கிருந்து வருகிறது',
    subPrefix: 'Gan Thotiya —',
    subSuffix: '· RiverNet API வழியாக எந்தப் பகுதிக்கும் பயன்படுத்தலாம்',
    provTitle: ['RiverNet — நீர்ப்பாசனத் திணைக்களம்', 'Open-Meteo', 'NBRO இலங்கை'],
    provProvidesLbl: 'வழங்குவது:',
    provFeedsLbl: 'பயன்படும் இடம்:',
    provProvides: [
      'நிலையத்தின் ஆற்று நீர்மட்டம் மற்றும் எச்சரிக்கை, சிறு வெள்ளம், பெரு வெள்ள அளவுகள்.',
      'வெப்பநிலை, ஈரப்பதம், காற்றழுத்தம், மழை, காற்றின் வேகம் மற்றும் திசை.',
      'பகுதிக்கான நிலச்சரிவு எச்சரிக்கை நிலை.'
    ],
    provFeeds: [
      'நீர்மட்ட அளவீடு, 24 மணி போக்கு வரைபடம், வரம்புக் கோடுகள்.',
      '24 மணி மழை அட்டையும் ஐந்து வானிலை அளவீடுகளும்.',
      'நிலச்சரிவு எச்சரிக்கை அட்டை.'
    ],
    tableTitle: 'டாஷ்போர்டின் ஒவ்வொரு மதிப்பும் வரும் மூலம்',
    th: ['டாஷ்போர்டு பகுதி', 'மூலம்', 'காட்டப்படும் விதம் / நேரலை மதிப்பு'],
    items: {
      level: 'தற்போதைய நீர்மட்டம்',
      trend: 'நீர்மட்டப் போக்கு',
      rain24: '24 மணி நேர மொத்த மழை',
      landslide: 'நிலச்சரிவு எச்சரிக்கை',
      temp: 'வெப்பநிலை',
      hum: 'ஈரப்பதம்',
      press: 'காற்றழுத்தம்',
      rainNow: 'தற்போதைய மழை',
      wind: 'காற்றின் வேகம் & திசை'
    },
    ringGauge: 'வட்ட அளவீடு',
    trendShown: 'வரம்புக் கோடுகளுடன் 24 மணி வரைபடம்',
    dial: 'டயல்',
    compassLabel: 'திசைகாட்டி',
    prepTitle: 'மதிப்புகள் தயாரிக்கப்படும் விதம்',
    prepBullets: [
      '24 மணி மழை என்பது கடைசி 24 மணிநேர மழை மதிப்புகளின் கூட்டுத்தொகை.',
      'டிகிரியில் உள்ள காற்றின் திசை திசைகாட்டி புள்ளியாக மாற்றப்படும் (எ.கா. 315° = NW).',
      'நீர்மட்ட நிலை, அளவீட்டை நிலையத்தின் எச்சரிக்கை, சிறு வெள்ளம், பெரு வெள்ள அளவுகளுடன் ஒப்பிடுகிறது.',
      'நிலச்சரிவு அட்டை NBRO நிலையை நான்கு படி அளவில் காட்டும்: பாதுகாப்பு, நிலை 1 கண்காணிப்பு, நிலை 2 எச்சரிக்கை, நிலை 3 வெளியேற்றம்.'
    ],
    verifyTitle: 'தரவு மூலங்களும் நம்பகத்தன்மையும்',
    verifyBullets: [
      'RiverNet API: இலங்கை நீர்ப்பாசனத் திணைக்களத்தின் 61 அதிகாரப்பூர்வ நிலையங்களின் நேரலைத் தரவு.',
      'Open-Meteo: நிலையத்தின் சரியான GPS இருப்பிடத்திற்கான வானிலை தரவு (5 நிமிட புதுப்பிப்பு).',
      'NBRO / DMC: அதிகாரப்பூர்வ மண்சரிவு முன்னெச்சரிக்கை அறிக்கைகள்.',
      'அவசரநிலையில் DMC (117) அதிகாரப்பூர்வ அறிவிப்புகளை மட்டுமே பின்பற்றவும்.'
    ],
    bottomNote: 'மேலுள்ள அட்டவணையில் காட்டப்படுவது இந்த நிலையத்திற்கான தற்போதைய நேரலை அளவீடுகள் மற்றும் அவற்றின் மூலங்களாகும்.'
  }
};

function generateDataSourcesA4HTML(telemetry, rawLang = 'si') {
  const lang = normalizeLang(rawLang);
  const c = DATA_SOURCES_COPY[lang];
  const st = telemetry.station || {};
  const r = telemetry.waterLevel || {};
  const w = telemetry.weather || {};
  const ls = telemetry.landslide || {};

  const stationLabel = getLocalizedStationLabel(st, lang);
  const timestampStr = formatA4Timestamp(lang, r.observationAtUtc || r.updatedAt);

  const lvlDisplay = r.hasData && r.current && r.current !== '--'
    ? `${r.current} m${r.isStale ? ' (STALE)' : ''} (${c.ringGauge})`
    : (lang === 'si' ? 'දත්ත නොමැත (තහවුරු කළ නොහැක)' : (lang === 'ta' ? 'தரவு இல்லை' : 'Data Unavailable'));
  const rain24Display = w.rainfall24h !== undefined && w.rainfall24h !== '--' ? `${w.rainfall24h} mm` : '-- mm';
  const lsDisplay = (lang === 'si' ? ls.status_si : (lang === 'ta' ? ls.status_ta : ls.status)) || '--';
  const tempDisplay = w.temperature !== undefined && w.temperature !== '--' ? `${w.temperature} °C (${c.dial}, 0–50 °C)` : `${c.dial}, 0–50 °C`;
  const humDisplay = w.humidity !== undefined && w.humidity !== '--' ? `${w.humidity} % (${c.dial}, 0–100 %)` : `${c.dial}, 0–100 %`;
  const pressDisplay = w.pressure !== undefined && w.pressure !== '--' ? `${w.pressure} hPa (${c.dial}, 950–1050 hPa)` : `${c.dial}, 950–1050 hPa`;
  const rainNowDisplay = w.currentRain !== undefined && w.currentRain !== '--' ? `${w.currentRain} mm/h (${c.dial}, 0–50 mm/h)` : `${c.dial}, 0–50 mm/h`;
  const windDisplay = w.windSpeed !== undefined && w.windSpeed !== '--'
    ? `${w.windSpeed} km/h · ${c.compassLabel} (${w.windCompass || '--'} ${w.windDirection ?? '--'}°)`
    : `km/h · ${c.compassLabel}`;

  const tableRows = [
    [c.items.level, 'RiverNet', lvlDisplay],
    [c.items.trend, 'RiverNet', c.trendShown],
    [c.items.rain24, 'Open-Meteo', rain24Display],
    [c.items.landslide, 'NBRO', lsDisplay],
    [c.items.temp, 'Open-Meteo', tempDisplay],
    [c.items.hum, 'Open-Meteo', humDisplay],
    [c.items.press, 'Open-Meteo', pressDisplay],
    [c.items.rainNow, 'Open-Meteo', rainNowDisplay],
    [c.items.wind, 'Open-Meteo', windDisplay]
  ].map(([name, src, val]) => `<div class="tr"><span style="font-weight:600">${escapeHtml(name)}</span><span><span class="src">${escapeHtml(src)}</span></span><span style="color:#475467">${escapeHtml(val)}</span></div>`).join('');

  const provCards = [0, 1, 2].map(i => `<div class="card" style="padding:14px 16px">
    <div style="font-size:12.5px;font-weight:700;color:#1D4ED8;line-height:1.35">${escapeHtml(c.provTitle[i])}</div>
    <div class="sub" style="margin-top:6px"><b style="color:#344054">${escapeHtml(c.provProvidesLbl)}</b> ${escapeHtml(c.provProvides[i])}</div>
    <div class="sub" style="margin-top:4px"><b style="color:#344054">${escapeHtml(c.provFeedsLbl)}</b> ${escapeHtml(c.provFeeds[i])}</div>
  </div>`).join('');

  const body = `
${buildA4Header(c.subtitle, c.dateLabel, timestampStr)}

<div style="min-height:46px;display:flex;flex-direction:column;justify-content:center">
  <div style="font-size:21px;font-weight:800;letter-spacing:-.02em;line-height:1.3">${escapeHtml(c.heading)}</div>
  <div class="sub" style="margin-top:2px">${escapeHtml(c.subPrefix)} ${escapeHtml(stationLabel)} ${escapeHtml(c.subSuffix)}</div>
</div>

<div class="card" style="padding:12px 18px;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap">
  <span class="src" style="font-size:12px;padding:5px 12px">RiverNet</span>
  <span class="src" style="font-size:12px;padding:5px 12px">Open-Meteo</span>
  <span class="src" style="font-size:12px;padding:5px 12px">NBRO</span>
  <span style="font-size:18px;color:#5F6B7A">→</span>
  <span style="background:#2563EB;color:#FFFFFF;border-radius:999px;padding:5px 14px;font-size:12px;font-weight:700">Gan Thotiya</span>
</div>

<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">${provCards}</div>

<div class="card" style="padding:14px 18px 8px">
  <div class="t" style="margin-bottom:6px">${escapeHtml(c.tableTitle)}</div>
  <div class="th"><span>${escapeHtml(c.th[0])}</span><span>${escapeHtml(c.th[1])}</span><span>${escapeHtml(c.th[2])}</span></div>
  ${tableRows}
</div>

<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;flex:1;min-height:0">
  <div class="card">
    <div class="t">${escapeHtml(c.prepTitle)}</div>
    <ul style="margin:8px 0 0;padding-left:16px;font-size:11.5px;line-height:1.5;color:#1F2A37">${c.prepBullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
  </div>
  <div class="card">
    <div class="t">${escapeHtml(c.verifyTitle)}</div>
    <ul style="margin:8px 0 0;padding-left:16px;font-size:11.5px;line-height:1.5;color:#1F2A37">${c.verifyBullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
  </div>
</div>

<div class="sub">${escapeHtml(c.bottomNote)}</div>
${buildA4Footer(lang)}`;

  return buildA4Shell(lang, c.pageTitle, body);
}

module.exports = {
  generateWaterLevelA4HTML,
  generateDataSourcesA4HTML
};
