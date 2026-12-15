const stations = require('./stations.json');
const { getDistrictLandslideStatus } = require('./landslideService');

// Convert wind degrees (0-360) to 16-point compass label
function getCompassDirection(deg) {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round((deg % 360) / 22.5) % 16;
  return directions[index];
}

// Map WMO weather codes to trilingual human labels
function getWeatherConditionLabel(code) {
  if (code === undefined || code === null || isNaN(code)) {
    return { en: 'Live Weather', si: 'සජීවී කාලගුණය', ta: 'நேரலை வானிலை', isRainy: false };
  }
  const c = Number(code);
  if (c >= 95) return { en: 'Thunderstorm', si: 'ගිගුරුම් සහිත වැසි', ta: 'இடியுடன் கூடிய மழை', isRainy: true };
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { en: 'Rain', si: 'වැසි සහිතයි', ta: 'மழை', isRainy: true };
  if (c >= 51 && c <= 57) return { en: 'Drizzle', si: 'සිහින් වැසි', ta: 'தூறல்', isRainy: true };
  if (c === 45 || c === 48) return { en: 'Fog / Mist', si: 'මීදුම', ta: 'மூடுபனி', isRainy: false };
  if (c === 3) return { en: 'Overcast', si: 'වලාකුළු බර අහස', ta: 'மேகமூட்டம்', isRainy: false };
  if (c === 1 || c === 2) return { en: 'Partly Cloudy', si: 'මද වලාකුළු', ta: 'பகுதி மேகமூட்டம்', isRainy: false };
  return { en: 'Clear Sky', si: 'පැහැදිලි අහස', ta: 'தெளிவான வானம்', isRainy: false };
}

function getLandslideBadgeByLevel(level) {
  if (level >= 3) {
    return {
      level: 3,
      status: "Level 3 — Evacuate",
      status_si: "මට්ටම 3 — ඉවත් වන්න",
      status_ta: "நிலை 3 — வெளியேறுங்கள்",
      color: "#DC2626", bg: "#FEE2E2", text: "#991B1B",
      bars: ["#BBF7D0", "#FEF08A", "#FED7AA", "#EF4444"]
    };
  } else if (level === 2) {
    return {
      level: 2,
      status: "Level 2 — Alert",
      status_si: "මට්ටම 2 — අවධානයෙන් සිටින්න",
      status_ta: "நிலை 2 — எச்சரிக்கை",
      color: "#EA580C", bg: "#FFEDD5", text: "#9A3412",
      bars: ["#BBF7D0", "#FEF08A", "#F97316", "#FECACA"]
    };
  } else if (level === 1) {
    return {
      level: 1,
      status: "Level 1 — Watch",
      status_si: "මට්ටම 1 — විමසිලිමත් වන්න",
      status_ta: "நிலை 1 — அவதானிப்பு",
      color: "#EAB308", bg: "#FFF4CC", text: "#7A5600",
      bars: ["#BBF7D0", "#EAB308", "#FED7AA", "#FECACA"]
    };
  }
  return {
    level: 0,
    status: "Safe — No Warning",
    status_si: "ආරක්ෂිතයි — අනතුරු ඇඟවීමක් නැත",
    status_ta: "பாதுகாப்பானது — எச்சரிக்கை இல்லை",
    color: "#16A34A", bg: "#E8F7EE", text: "#065F46",
    bars: ["#22C55E", "#E2E8F0", "#E2E8F0", "#E2E8F0"]
  };
}

// NBRO Landslide Advisory status mapping by district & 24h rainfall
function getNBROLandslideAlert(district, rain24h) {
  const highRiskDistricts = [
    'Ratnapura', 'Kalutara', 'Kegalle', 'Galle', 'Matara',
    'Kandy', 'Nuwara Eliya', 'Badulla', 'Matale', 'Kurunegala',
    'Gampaha', 'Colombo', 'Hambantota', 'Moneragala'
  ];
  const isProne = highRiskDistricts.some(d => (district || '').toLowerCase().includes(d.toLowerCase()));
  const rainNum = isNaN(parseFloat(rain24h)) ? 0 : parseFloat(rain24h);

  if (rainNum >= 150 && isProne) return getLandslideBadgeByLevel(3);
  if (rainNum >= 100 && isProne) return getLandslideBadgeByLevel(2);
  if (rainNum >= 75 && isProne) return getLandslideBadgeByLevel(1);
  return getLandslideBadgeByLevel(0);
}

// In-memory caches
const weatherCache = new Map(); // 10 min TTL
const riverCache = new Map();   // 5 min TTL

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// Map met.no symbol_code or wttr weatherCode to trilingual condition
function mapSymbolToCondition(symbolCode) {
  const s = String(symbolCode || '').toLowerCase();
  if (s.includes('thunder')) return getWeatherConditionLabel(95);
  if (s.includes('heavyrain') || s.includes('rain')) return getWeatherConditionLabel(63);
  if (s.includes('lightrain') || s.includes('drizzle') || s.includes('sleet')) return getWeatherConditionLabel(53);
  if (s.includes('fog')) return getWeatherConditionLabel(45);
  if (s.includes('cloudy') && !s.includes('partly')) return getWeatherConditionLabel(3);
  if (s.includes('partly') || s.includes('fair')) return getWeatherConditionLabel(2);
  if (s.includes('clear')) return getWeatherConditionLabel(0);
  return getWeatherConditionLabel(null);
}

function mapWttrCodeToWmo(code) {
  const c = Number(code);
  if ([200, 386, 389, 392, 395].includes(c)) return 95;
  if ([296, 299, 302, 305, 308, 353, 356, 359].includes(c)) return 63;
  if ([176, 263, 266, 293].includes(c)) return 53;
  if ([143, 248, 260].includes(c)) return 45;
  if (c === 122 || c === 119) return 3;
  if (c === 116) return 2;
  if (c === 113) return 0;
  return 2;
}

async function fetchMetNoWeather(lat, lng) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'GanThotiyaBot/1.4 (+https://gan-thotiya-renderer.onrender.com)' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`met.no status ${res.status}`);
    const data = await res.json();
    const ts = data && data.properties && Array.isArray(data.properties.timeseries) ? data.properties.timeseries : [];
    if (!ts.length) throw new Error('met.no empty timeseries');

    const cur = ts[0].data || {};
    const inst = cur.instant && cur.instant.details ? cur.instant.details : {};
    if (inst.air_temperature === undefined || inst.relative_humidity === undefined || inst.air_pressure_at_sea_level === undefined) {
      throw new Error('met.no missing core fields');
    }

    const windDeg = inst.wind_from_direction !== undefined ? Math.round(inst.wind_from_direction) : 0;
    const windKmh = inst.wind_speed !== undefined ? (Number(inst.wind_speed) * 3.6).toFixed(1) : '--';
    const next1 = cur.next_1_hours || {};
    const rain1h = next1.details && next1.details.precipitation_amount !== undefined ? Number(next1.details.precipitation_amount) : 0;
    const symbolCode = (next1.summary && next1.summary.symbol_code) ||
      (cur.next_6_hours && cur.next_6_hours.summary && cur.next_6_hours.summary.symbol_code) || '';

    // Estimate recent 24h precipitation across available hourly blocks when wttr/OM unavailable
    let estRain = 0;
    for (let i = 0; i < Math.min(24, ts.length); i++) {
      const n1 = ts[i].data && ts[i].data.next_1_hours && ts[i].data.next_1_hours.details;
      if (n1 && n1.precipitation_amount !== undefined) estRain += Number(n1.precipitation_amount) || 0;
    }

    return {
      temperature: Number(inst.air_temperature).toFixed(1),
      humidity: Math.round(inst.relative_humidity),
      pressure: Math.round(inst.air_pressure_at_sea_level),
      currentRain: Math.max(0, rain1h).toFixed(1),
      windSpeed: windKmh,
      windDirection: windDeg,
      windCompass: getCompassDirection(windDeg),
      rainfall24h: (Math.round(Math.max(0, estRain) * 10) / 10).toFixed(1),
      weatherCode: null,
      condition: mapSymbolToCondition(symbolCode),
      isFallback: false
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWttrWeather(lat, lng) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://wttr.in/${lat.toFixed(4)},${lng.toFixed(4)}?format=j1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'GanThotiyaBot/1.4 (+https://gan-thotiya-renderer.onrender.com)' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`wttr.in status ${res.status}`);
    const data = await res.json();
    const cur = Array.isArray(data.current_condition) ? data.current_condition[0] : null;
    if (!cur || cur.temp_C === undefined) throw new Error('wttr.in missing current_condition');

    const hourly = data.weather && data.weather[0] && Array.isArray(data.weather[0].hourly) ? data.weather[0].hourly : [];
    const rain24h = Math.round(hourly.reduce((sum, h) => sum + (parseFloat(h.precipMM) || 0), 0) * 10) / 10;
    const windDeg = cur.winddirDegree !== undefined ? Math.round(Number(cur.winddirDegree)) : 0;
    const wmoCode = mapWttrCodeToWmo(cur.weatherCode);

    return {
      temperature: Number(cur.temp_C).toFixed(1),
      humidity: Math.round(Number(cur.humidity || 0)),
      pressure: Math.round(Number(cur.pressure || 1010)),
      currentRain: Math.max(0, parseFloat(cur.precipMM) || 0).toFixed(1),
      windSpeed: cur.windspeedKmph !== undefined ? Number(cur.windspeedKmph).toFixed(1) : '--',
      windDirection: windDeg,
      windCompass: getCompassDirection(windDeg),
      rainfall24h: Math.max(0, rain24h).toFixed(1),
      weatherCode: wmoCode,
      condition: getWeatherConditionLabel(wmoCode),
      isFallback: false
    };
  } finally {
    clearTimeout(timeout);
  }
}

// Fetch live weather telemetry (Open-Meteo primary -> wttr.in / met.no fallback on 429 or error)
async function fetchOpenMeteoData(lat, lng) {
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const now = Date.now();
  if (weatherCache.has(cacheKey)) {
    const entry = weatherCache.get(cacheKey);
    if (now - entry.time < 10 * 60 * 1000) {
      return entry.data;
    }
  }

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,surface_pressure,rain,precipitation,weather_code,wind_speed_10m,wind_direction_10m&hourly=precipitation&past_hours=24&forecast_hours=1&timezone=Asia%2FColombo`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);

      const res = await fetch(url, {
        headers: { 'User-Agent': 'GanThotiyaBot/1.4' },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (res.status === 429) {
        console.warn('⚠️ Open-Meteo returned 429 rate-limit; switching to fallback providers');
        break;
      }
      if (!res.ok) throw new Error(`Open-Meteo status ${res.status}`);
      const data = await res.json();

      const cur = data.current || {};
      const hourly = data.hourly || {};
      const precips = (hourly.precipitation || []).filter(r => r !== null && !isNaN(r));
      const rain24h = Math.round(precips.slice(-24).reduce((a, b) => a + b, 0) * 10) / 10;

      const windDeg = cur.wind_direction_10m !== undefined ? Math.round(cur.wind_direction_10m) : 0;
      const windSpeed = cur.wind_speed_10m !== undefined ? Number(cur.wind_speed_10m).toFixed(1) : "--";
      const temp = cur.temperature_2m !== undefined && cur.temperature_2m !== null ? Number(cur.temperature_2m).toFixed(1) : null;
      const hum = cur.relative_humidity_2m !== undefined && cur.relative_humidity_2m !== null ? Math.round(cur.relative_humidity_2m) : null;
      const press = cur.surface_pressure !== undefined && cur.surface_pressure !== null ? Math.round(cur.surface_pressure) : null;

      // Use max(rain, precipitation) so tropical convective showers are never masked as 0.0
      const rainVal = Math.max(
        Number(cur.rain || 0),
        Number(cur.precipitation || 0)
      );
      const currentRain = rainVal.toFixed(1);
      const calcRain24h = Math.max(0, rain24h).toFixed(1);
      const cond = getWeatherConditionLabel(cur.weather_code);

      if (temp === null || hum === null || press === null) {
        throw new Error('Open-Meteo response missing core fields');
      }

      const result = {
        temperature: temp,
        humidity: hum,
        pressure: press,
        currentRain: currentRain,
        windSpeed: windSpeed,
        windDirection: windDeg,
        windCompass: getCompassDirection(windDeg),
        rainfall24h: calcRain24h,
        weatherCode: cur.weather_code,
        condition: cond,
        isFallback: false
      };

      weatherCache.set(cacheKey, { time: now, data: result });
      console.log(`✅ Open-Meteo OK [attempt ${attempt}] (${cacheKey}): ${temp}°C, ${hum}%, ${press}hPa, rain=${currentRain}mm/h`);
      return result;
    } catch (err) {
      console.warn(`⚠️ Open-Meteo attempt ${attempt}/2 failed: ${err.message}`);
      if (attempt < 2) await sleep(800);
    }
  }

  // Try wttr.in & met.no in parallel when Open-Meteo fails/rate-limits
  try {
    const [wttrRes, metRes] = await Promise.allSettled([
      fetchWttrWeather(lat, lng),
      fetchMetNoWeather(lat, lng)
    ]);
    const wttr = wttrRes.status === 'fulfilled' ? wttrRes.value : null;
    const met = metRes.status === 'fulfilled' ? metRes.value : null;
    const chosen = wttr || met;
    if (chosen) {
      if (met && wttr) {
        // Combine met.no high-precision instant readings with wttr.in 24h accumulated rainfall
        chosen.temperature = met.temperature;
        chosen.humidity = met.humidity;
        chosen.pressure = met.pressure;
        chosen.windSpeed = met.windSpeed;
        chosen.windDirection = met.windDirection;
        chosen.windCompass = met.windCompass;
      }
      weatherCache.set(cacheKey, { time: now, data: chosen });
      console.log(`✅ Weather fallback OK (${cacheKey}): ${chosen.temperature}°C, ${chosen.humidity}%, 24h=${chosen.rainfall24h}mm`);
      return chosen;
    }
  } catch (fbErr) {
    console.warn(`⚠️ Weather fallbacks failed: ${fbErr.message}`);
  }

  if (weatherCache.has(cacheKey)) {
    console.warn('🔄 Using stale weather cache (API unavailable)');
    return { ...weatherCache.get(cacheKey).data, isFallback: true };
  }

  console.error('❌ All weather providers unavailable, using unavailable markers');
  return {
    temperature: "--",
    humidity: "--",
    pressure: "--",
    currentRain: "--",
    windSpeed: "--",
    windDirection: 0,
    windCompass: "--",
    rainfall24h: "--",
    weatherCode: null,
    condition: getWeatherConditionLabel(null),
    isFallback: true
  };
}

// Parse "YYYY-MM-DD HH:MM:SS" or ISO string into Colombo wall-clock parts
function parseColomboDateParts(dateInput) {
  if (dateInput && typeof dateInput === 'string') {
    const m = dateInput.match(/(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
    if (m) {
      return {
        year: parseInt(m[1], 10),
        monthIdx: Math.max(0, parseInt(m[2], 10) - 1),
        day: parseInt(m[3], 10),
        hour: parseInt(m[4], 10),
        minute: parseInt(m[5], 10)
      };
    }
  }
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: 'numeric', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: 'Asia/Colombo'
  }).formatToParts(now);
  const get = (t) => parseInt(parts.find(p => p.type === t)?.value || '0', 10);
  return {
    year: get('year'),
    monthIdx: Math.max(0, get('month') - 1),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute')
  };
}

function makePointDateFromColomboDate(d) {
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return {
    year: d.getUTCFullYear(),
    monthIdx: d.getUTCMonth(),
    day: d.getUTCDate(),
    hhmm: `${hh}:${mm}`
  };
}

// Extract numeric water level points + labels from RiverNet chart endpoint response
// Note: RiverNet chart timestamps (pt.t / pt.x) already encode Sri Lanka Time in their UTC fields.
function parseRiverNetChartSeries(chartJson) {
  try {
    const res = chartJson && chartJson.results;
    if (!res) return null;

    let rawPoints = [];
    if (Array.isArray(res.chartData) && res.chartData.length > 0) {
      rawPoints = res.chartData[0].data || res.chartData;
    } else if (Array.isArray(res.series) && res.series.length > 0) {
      rawPoints = res.series[0].data || res.series;
    } else if (Array.isArray(res.deviceData) && res.deviceData.length > 0) {
      rawPoints = res.deviceData[0].chart || res.deviceData[0].data || [];
    }

    if (!Array.isArray(rawPoints) || rawPoints.length < 2) return null;

    // Normalize points to { ts, val } (Colombo-shifted epoch ms)
    const parsed = [];
    for (const pt of rawPoints) {
      if (Array.isArray(pt) && pt.length >= 2) {
        const rawTs = Number(pt[0]);
        const ts = rawTs > 1e14 ? rawTs / 1000 : rawTs;
        const val = parseFloat(pt[1]);
        if (!isNaN(ts) && !isNaN(val)) parsed.push({ ts, val });
      } else if (pt && typeof pt === 'object') {
        const val = parseFloat(pt.y ?? pt.value ?? pt.level);
        const dtStr = pt.t ?? pt.datetime ?? pt.time ?? pt.timestamp ?? pt.x;
        const rawTs = typeof dtStr === 'number' ? dtStr : Date.parse(dtStr);
        const ts = rawTs > 1e14 ? rawTs / 1000 : rawTs;
        if (!isNaN(ts) && !isNaN(val)) parsed.push({ ts, val });
      }
    }

    if (parsed.length < 2) return null;
    parsed.sort((a, b) => a.ts - b.ts);

    // Sample 24 hourly marks up to the latest hour + latest live reading at index 24
    const lastTs = parsed[parsed.length - 1].ts;
    const endHourFloor = Math.floor(lastTs / 3600000) * 3600000;
    const history = [];
    const timeLabels = [];
    const pointDates = [];

    const findClosest = (targetTs) => {
      let lo = 0, hi = parsed.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (parsed[mid].ts < targetTs) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0 && Math.abs(parsed[lo - 1].ts - targetTs) < Math.abs(parsed[lo].ts - targetTs)) {
        return parsed[lo - 1];
      }
      return parsed[lo];
    };

    for (let i = 23; i >= 0; i--) {
      const targetTs = endHourFloor - i * 3600000;
      const item = findClosest(targetTs);
      history.push(Math.round(item.val * 100) / 100);
      const snappedD = new Date(targetTs);
      const pd = makePointDateFromColomboDate(snappedD);
      timeLabels.push(pd.hhmm);
      pointDates.push(pd);
    }

    // 25th point = exact latest observation
    const lastItem = parsed[parsed.length - 1];
    const lastPd = makePointDateFromColomboDate(new Date(lastItem.ts));
    history.push(Math.round(lastItem.val * 100) / 100);
    timeLabels.push(lastPd.hhmm);
    pointDates.push(lastPd);

    return { history, timeLabels, pointDates, isRealHistory: true };
  } catch (e) {
    return null;
  }
}

// Build fallback hourly labels over past 24 hours anchored to updatedAt (Asia/Colombo)
function build24hLabels(updatedAt) {
  const p = parseColomboDateParts(updatedAt);
  const anchorMs = Date.UTC(p.year, p.monthIdx, p.day, p.hour, p.minute, 0);
  const anchorHourFloor = Math.floor(anchorMs / 3600000) * 3600000;
  const timeLabels = [];
  const pointDates = [];

  for (let i = 23; i >= 0; i--) {
    const pd = makePointDateFromColomboDate(new Date(anchorHourFloor - i * 3600000));
    timeLabels.push(pd.hhmm);
    pointDates.push(pd);
  }
  const lastPd = makePointDateFromColomboDate(new Date(anchorMs));
  timeLabels.push(lastPd.hhmm);
  pointDates.push(lastPd);

  return { timeLabels, pointDates };
}

// Compute trend object in 3 languages
function computeTrend(cur, bef, ch) {
  if (cur !== null && bef !== null && !isNaN(cur) && !isNaN(bef)) {
    const diff = Math.round((cur - bef) * 1000) / 1000;
    const diffStr = `${diff > 0 ? '+' : ''}${diff.toFixed(2)} m`;
    if (diff >= 0.05) return { en: `Rising rapidly ⬆️ (${diffStr})`, si: `වේගයෙන් ඉහළ යයි ⬆️ (${diffStr})`, ta: `வேகமாக உயர்கிறது ⬆️ (${diffStr})` };
    if (diff > 0.01) return { en: `Rising slowly ↗️ (${diffStr})`, si: `සෙමින් ඉහළ යයි ↗️ (${diffStr})`, ta: `மெதுவாக உயர்கிறது ↗️ (${diffStr})` };
    if (diff <= -0.05) return { en: `Falling rapidly ⬇️ (${diffStr})`, si: `වේගයෙන් පහළ බසී ⬇️ (${diffStr})`, ta: `வேகமாக குறைகிறது ⬇️ (${diffStr})` };
    if (diff < -0.01) return { en: `Falling slowly ↘️ (${diffStr})`, si: `සෙමින් පහළ බසී ↘️ (${diffStr})`, ta: `மெதுவாக குறைகிறது ↘️ (${diffStr})` };
    return { en: 'Steady ➡️', si: 'ස්ථිර මට්ටමක පවතී ➡️', ta: 'நிலையாக உள்ளது ➡️' };
  }
  if (ch === 1) return { en: 'Rising ↗️', si: 'ඉහළ යයි ↗️', ta: 'உயர்கிறது ↗️' };
  if (ch === -1) return { en: 'Falling ↘️', si: 'පහළ බසී ↘️', ta: 'குறைகிறது ↘️' };
  return { en: 'Steady ➡️', si: 'ස්ථිරයි ➡️', ta: 'நிலையானது ➡️' };
}

// Fetch live water level, thresholds, and 24h history directly from RiverNet API (with Firebase fallback)
async function fetchRiverData(stationRecord, overrides = {}) {
  const key = stationRecord.deviceKey;
  const nowMs = Date.now();

  let curLevel = null;
  let before30m = null;
  let changeFlag = 0;
  let statusStr = 'Normal';
  let liveUpdatedAt = null;
  let liveCoords = null;
  let liveThresholds = null;
  let hasOfficialThresholds = Boolean(stationRecord.hasOfficialThresholds);
  let realSeries = null;

  // 1. Apply explicit overrides if provided
  if (overrides.level !== undefined && overrides.level !== null && !isNaN(parseFloat(overrides.level))) {
    curLevel = parseFloat(overrides.level);
    if (overrides.status) statusStr = overrides.status;
  }

  // 2. Check 2-minute RiverNet memory cache
  if (curLevel === null && riverCache.has(key)) {
    const cached = riverCache.get(key);
    if (nowMs - cached.time < 2 * 60 * 1000) {
      return cached.data;
    }
  }

  // 3. Fetch directly from RiverNet API (Title + Chart) for this station
  if (curLevel === null && key) {
    try {
      const colomboMs = Math.floor(nowMs + (5.5 * 3600 * 1000));
      const endUs = colomboMs * 1000;
      const startUs = endUs - (86400 * 1000000);
      const startMs = colomboMs - (86400 * 1000);

      const titleUrl = `https://api.rivernet.lk/api/reports/river-level/title/minute/${startUs}/${endUs}?keys=${encodeURIComponent(key)}&last24HoursData=1&isPublic=1`;
      const chartUrl = `https://api.rivernet.lk/api/reports/river-level/chart/minute/${startMs}/${colomboMs}?keys=${encodeURIComponent(key)}&last24HoursData=1&isPublic=1`;

      const fetchOpts = { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' } };
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      const [titleRes, chartRes] = await Promise.allSettled([
        fetch(titleUrl, { ...fetchOpts, signal: controller.signal }),
        fetch(chartUrl, { ...fetchOpts, signal: controller.signal })
      ]);
      clearTimeout(timeout);

      if (titleRes.status === 'fulfilled' && titleRes.value.ok) {
        const json = await titleRes.value.json();
        const dev = json && json.results && Array.isArray(json.results.deviceData) ? json.results.deviceData[0] : null;
        if (dev) {
          const latest = dev.latest || {};
          if (latest.latestLevel !== undefined && latest.latestLevel !== null && !isNaN(parseFloat(latest.latestLevel))) {
            curLevel = parseFloat(latest.latestLevel);
          }
          if (latest.before30mLevel !== undefined && latest.before30mLevel !== null && !isNaN(parseFloat(latest.before30mLevel))) {
            before30m = parseFloat(latest.before30mLevel);
          }
          changeFlag = latest.change || 0;
          if (latest.alertType) {
            statusStr = latest.alertType.charAt(0).toUpperCase() + latest.alertType.slice(1);
          }
          liveUpdatedAt = latest.datetime || latest.time || (latest.latestRecord && latest.latestRecord.datetime) || null;

          // Live RiverNet alert thresholds if configured on server
          if (Array.isArray(dev.alerts) && dev.alerts.length > 0) {
            const parsedAlerts = {};
            for (const a of dev.alerts) {
              if (a.alertLabel && a.alertValue !== undefined && a.alertValue !== null) {
                parsedAlerts[a.alertLabel] = parseFloat(a.alertValue);
              }
            }
            if (Object.keys(parsedAlerts).length > 0) {
              liveThresholds = parsedAlerts;
              hasOfficialThresholds = true;
            }
          }

          // Use RiverNet live coordinates only if stationRecord is missing valid Sri Lanka coords
          if (dev.coordinates && dev.coordinates.latitude && dev.coordinates.longitude) {
            liveCoords = { latitude: dev.coordinates.latitude, longitude: dev.coordinates.longitude };
          }
        }
      }

      if (chartRes.status === 'fulfilled' && chartRes.value.ok) {
        const chartJson = await chartRes.value.json();
        realSeries = parseRiverNetChartSeries(chartJson);
      }
    } catch (e) {
      console.warn(`RiverNet live fetch failed for ${stationRecord.location}:`, e.message);
    }
  }

  // 4. Fallback to Firebase RTDB if RiverNet API failed
  if (curLevel === null) {
    const FIREBASE_URL = "https://ayagama-water-level-default-rtdb.asia-southeast1.firebasedatabase.app/kalu_ganga_water_levels.json";
    try {
      const fbController = new AbortController();
      const fbTimeout = setTimeout(() => fbController.abort(), 4000);
      const fbRes = await fetch(FIREBASE_URL, { signal: fbController.signal });
      clearTimeout(fbTimeout);

      if (fbRes.ok) {
        const fbData = await fbRes.json();
        const fbStations = (fbData && fbData.stations) || {};
        const loc = stationRecord.location || '';
        const st = fbStations[loc] || fbStations[key];
        if (st && st.level && !isNaN(parseFloat(st.level))) {
          curLevel = parseFloat(st.level);
          statusStr = st.status || 'Normal';
          liveUpdatedAt = st.updated_at || fbData.last_updated || null;
        }
      }
    } catch (e) {
      console.warn('Firebase fallback error:', e.message);
    }
  }

  const fallbackSeriesMeta = realSeries ? null : build24hLabels(liveUpdatedAt);
  const timeLabels = realSeries ? realSeries.timeLabels : fallbackSeriesMeta.timeLabels;
  const pointDates = realSeries ? realSeries.pointDates : fallbackSeriesMeta.pointDates;
  let history;
  let isRealHistory = false;

  if (realSeries && realSeries.history.length >= 2) {
    history = realSeries.history;
    if (curLevel !== null) {
      history[history.length - 1] = Math.round(curLevel * 100) / 100;
    } else {
      curLevel = history[history.length - 1];
    }
    isRealHistory = true;
  } else if (curLevel !== null) {
    // Honest flat/2-point trend using before30m -> curLevel (never fabricate a fake wave)
    const startLvl = before30m !== null ? before30m : curLevel;
    history = Array.from({ length: 25 }, (_, i) => (i < 23 ? startLvl : curLevel));
  } else {
    history = [];
  }

  const resolvedThresholds = liveThresholds || (hasOfficialThresholds ? stationRecord.thresholds : {});
  const trend = computeTrend(curLevel, before30m, changeFlag);

  const output = {
    currentLevel: curLevel !== null ? curLevel.toFixed(2) : '--',
    status: statusStr,
    history,
    timeLabels,
    pointDates,
    isRealHistory,
    hasData: curLevel !== null,
    updatedAt: liveUpdatedAt,
    trend,
    liveCoords,
    hasOfficialThresholds,
    thresholds: resolvedThresholds
  };

  if (curLevel !== null && !overrides.level) {
    riverCache.set(key, { time: nowMs, data: output });
  }
  return output;
}

// Complete aggregated telemetry package for any river station
async function getStationTelemetry(stationIdentifier, lang = 'si', overrides = {}) {
  const stationRecord = stations[stationIdentifier] || stations['Galathura Oya (Ayagama)'] || stations['6nb2troqa5c0'];
  if (!stationRecord) throw new Error(`Station not found: ${stationIdentifier}`);

  const river = await fetchRiverData(stationRecord, overrides);

  // Prefer curated Sri Lanka coords from stations.json (which fix ocean/missing coords)
  const lat = stationRecord.coordinates.latitude;
  const lng = stationRecord.coordinates.longitude;

  const weather = await fetchOpenMeteoData(lat, lng);
  const rain24Val = overrides.rain ? parseFloat(overrides.rain) : parseFloat(weather.rainfall24h);
  let landslide = null;
  try {
    const officialLs = await getDistrictLandslideStatus(stationRecord.district);
    if (officialLs && officialLs.sourceAvailable && officialLs.levelNum > 0) {
      landslide = getLandslideBadgeByLevel(officialLs.levelNum);
    }
  } catch (e) {}
  if (!landslide) {
    landslide = getNBROLandslideAlert(stationRecord.district, rain24Val);
  }

  const lvl = parseFloat(river.currentLevel);
  const th = river.thresholds || {};
  const hasOfficial = Boolean(river.hasOfficialThresholds && th && (th.alert || th.minor || th.major || th.critical));

  let statusBadge = 'No Data';
  let statusBadge_si = 'දත්ත නැත';
  let statusBadge_ta = 'தரவு இல்லை';
  let statusColor = '#475569';
  let statusBg = '#F1F5F9';

  if (isNaN(lvl)) {
    // Keep unavailable badge
  } else if (!hasOfficial) {
    statusBadge = 'Live Reading · No Flood Ladder';
    statusBadge_si = 'සජීවී මට්ටම · නිල ගංවතුර සීමා නැත';
    statusBadge_ta = 'நேரலை அளவு · வெள்ள வரம்பு இல்லை';
    statusColor = '#1D4ED8';
    statusBg = '#EFF6FF';
  } else if (th.critical && lvl >= th.critical) {
    statusBadge = `Critical Flood · Over ${th.critical.toFixed(2)} m`;
    statusBadge_si = `අධි අවදානම් · ${th.critical.toFixed(2)} m ට ඉහළ`;
    statusBadge_ta = `பெரும் ஆபத்து · ${th.critical.toFixed(2)} m மேல்`;
    statusColor = '#991B1B'; statusBg = '#FEE2E2';
  } else if (th.major && lvl >= th.major) {
    statusBadge = `Major Flood · Over ${th.major.toFixed(2)} m`;
    statusBadge_si = `මහා ගංවතුර · ${th.major.toFixed(2)} m ට ඉහළ`;
    statusBadge_ta = `பெரும் வெள்ளம் · ${th.major.toFixed(2)} m மேல்`;
    statusColor = '#9A3412'; statusBg = '#FFEDD5';
  } else if (th.minor && lvl >= th.minor) {
    statusBadge = `Minor Flood · Over ${th.minor.toFixed(2)} m`;
    statusBadge_si = `සුළු ගංවතුර · ${th.minor.toFixed(2)} m ට ඉහළ`;
    statusBadge_ta = `சிறிய வெள்ளம் · ${th.minor.toFixed(2)} m மேல்`;
    statusColor = '#854D0E'; statusBg = '#FEF08A';
  } else if (th.alert && lvl >= th.alert) {
    statusBadge = `Alert · Over ${th.alert.toFixed(2)} m`;
    statusBadge_si = `අවවාදාත්මක · ${th.alert.toFixed(2)} m ට ඉහළ`;
    statusBadge_ta = `எச்சரிக்கை · ${th.alert.toFixed(2)} m மேல்`;
    statusColor = '#A16207'; statusBg = '#FEF9C3';
  } else {
    statusBadge = `Normal · Alert at ${(th.alert || th.minor).toFixed(2)} m`;
    statusBadge_si = `සාමාන්‍යයි · අවවාදාත්මක: ${(th.alert || th.minor).toFixed(2)} m`;
    statusBadge_ta = `இயல்பு · எச்சரிக்கை: ${(th.alert || th.minor).toFixed(2)} m`;
    statusColor = '#0B6B3A'; statusBg = '#E8F7EE';
  }

  // Format Colombo timestamp anchored to live RiverNet updatedAt when available
  const enMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const tp = parseColomboDateParts(river.updatedAt);
  const timestamp = `${String(tp.day).padStart(2, '0')} ${enMonths[tp.monthIdx]} ${tp.year} · ${String(tp.hour).padStart(2, '0')}:${String(tp.minute).padStart(2, '0')} IST`;

  return {
    station: stationRecord,
    timestamp,
    waterLevel: {
      current: river.currentLevel,
      hasData: river.hasData,
      isRealHistory: river.isRealHistory,
      updatedAt: river.updatedAt,
      status: statusBadge,
      status_si: statusBadge_si,
      status_ta: statusBadge_ta,
      statusColor,
      statusBg,
      trend: river.trend,
      history: river.history,
      timeLabels: river.timeLabels,
      pointDates: river.pointDates
    },
    weather,
    landslide,
    hasOfficialThresholds: hasOfficial,
    thresholds: th
  };
}

module.exports = {
  getStationTelemetry,
  getCompassDirection,
  getNBROLandslideAlert,
  parseColomboDateParts
};
