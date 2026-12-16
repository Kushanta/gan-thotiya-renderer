/**
 * Gan Thotiya — Authoritative UTC & Asia/Colombo Timezone Utilities
 * Rules:
 * - Internal storage & comparisons use UTC epoch ms / ISO-8601 UTC strings.
 * - Display strings always convert explicitly to Asia/Colombo (+05:30).
 * - Never assume a UTC string ending in 'Z' or '+00:00' is local Colombo time.
 * - Distinguish sensor observation time, bulletin issue time, fetch time, and generation time.
 */

const COLOMBO_TZ = 'Asia/Colombo';
const DEFAULT_STALE_MINUTES = 90;

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SI_MONTHS = ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'];
const TA_MONTHS = ['ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'];

function parseSourceTimestampToUtcMs(input, { assumeColomboIfNaive = true } = {}) {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number' && Number.isFinite(input)) {
    if (input > 1e14) return Math.floor(input / 1000); // microseconds -> ms
    if (input > 1e11) return Math.floor(input);        // milliseconds
    if (input > 1e9) return Math.floor(input * 1000);  // seconds -> ms
    return null;
  }
  const s = String(input).trim();
  if (!s) return null;

  // Explicit timezone offset or UTC 'Z'
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsed = Date.parse(s);
    return Number.isFinite(parsed) ? parsed : null;
  }

  // Naive "YYYY-MM-DD HH:MM(:SS)" or "YYYY-MM-DDTHH:MM(:SS)"
  const isoNaive = s.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (isoNaive) {
    const y = Number(isoNaive[1]);
    const m = String(Number(isoNaive[2])).padStart(2, '0');
    const d = String(Number(isoNaive[3])).padStart(2, '0');
    const hh = String(Number(isoNaive[4])).padStart(2, '0');
    const mm = String(Number(isoNaive[5])).padStart(2, '0');
    const ss = String(Number(isoNaive[6] || 0)).padStart(2, '0');
    const offset = assumeColomboIfNaive ? '+05:30' : 'Z';
    const parsed = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:${ss}${offset}`);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

function getColomboParts(utcMsOrDate) {
  const ms = typeof utcMsOrDate === 'number'
    ? utcMsOrDate
    : (utcMsOrDate instanceof Date ? utcMsOrDate.getTime() : parseSourceTimestampToUtcMs(utcMsOrDate));
  const dateObj = Number.isFinite(ms) ? new Date(ms) : new Date();

  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: 'numeric',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: COLOMBO_TZ
  }).formatToParts(dateObj);

  const pick = (type) => parseInt(parts.find(p => p.type === type)?.value || '0', 10);
  const hour24 = pick('hour') % 24;
  return {
    utcMs: dateObj.getTime(),
    utcIso: dateObj.toISOString(),
    year: pick('year'),
    monthIdx: Math.max(0, pick('month') - 1),
    month: pick('month'),
    day: pick('day'),
    hour: hour24,
    minute: pick('minute'),
    second: pick('second')
  };
}

function formatColomboShort(utcMsOrInput) {
  const ms = typeof utcMsOrInput === 'number' ? utcMsOrInput : parseSourceTimestampToUtcMs(utcMsOrInput);
  if (!Number.isFinite(ms)) return null;
  const p = getColomboParts(ms);
  return `${String(p.day).padStart(2, '0')} ${EN_MONTHS[p.monthIdx]} ${p.year} · ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} IST`;
}

function formatColomboByLang(utcMsOrInput, lang = 'si') {
  const ms = typeof utcMsOrInput === 'number' ? utcMsOrInput : parseSourceTimestampToUtcMs(utcMsOrInput);
  if (!Number.isFinite(ms)) {
    return lang === 'en' ? 'Unavailable' : (lang === 'ta' ? 'தரவு இல்லை' : 'දත්ත නොමැත');
  }
  const p = getColomboParts(ms);
  const pad = n => String(n).padStart(2, '0');
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const mmStr = pad(p.minute);
  const dayStr = pad(p.day);

  if (lang === 'en' || lang === 'LANG_EN') {
    return `${dayStr} ${EN_MONTHS_LONG[p.monthIdx]} ${p.year} – ${pad(h12)}:${mmStr} ${p.hour >= 12 ? 'PM' : 'AM'} IST`;
  }
  if (lang === 'ta' || lang === 'LANG_TA') {
    return `${dayStr} ${TA_MONTHS[p.monthIdx]} ${p.year} – ${p.hour >= 12 ? 'பி.ப.' : 'மு.ப.'} ${pad(h12)}:${mmStr} IST`;
  }
  return `${p.year} ${SI_MONTHS[p.monthIdx]} ${dayStr} · ${p.hour >= 12 ? 'ප.ව.' : 'පෙ.ව.'} ${pad(h12)}:${mmStr} IST`;
}

function classifyObservationFreshness(obsUtcMs, nowMs = Date.now(), staleMinutes = DEFAULT_STALE_MINUTES) {
  if (!Number.isFinite(obsUtcMs)) {
    return { status: 'UNAVAILABLE', isStale: true, ageMinutes: null };
  }
  const ageMinutes = Math.max(0, Math.round((nowMs - obsUtcMs) / 60000));
  const isStale = ageMinutes > staleMinutes;
  return {
    status: isStale ? 'STALE' : 'LIVE',
    isStale,
    ageMinutes
  };
}

module.exports = {
  COLOMBO_TZ,
  DEFAULT_STALE_MINUTES,
  parseSourceTimestampToUtcMs,
  getColomboParts,
  formatColomboShort,
  formatColomboByLang,
  classifyObservationFreshness
};
