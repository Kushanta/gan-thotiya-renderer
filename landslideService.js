const zlib = require('zlib');

let pdfParseFn = null;
try {
  // Avoid pdf-parse index.js debug-mode file read quirk
  pdfParseFn = require('pdf-parse/lib/pdf-parse.js');
} catch (e) {
  console.warn('ℹ️ pdf-parse not installed locally; will use built-in PDF stream extractor + floodsupport fallback.');
}

const DMC_LIST_URL = 'https://www.dmc.gov.lk/index.php?option=com_dmcreports&view=reports&Itemid=276&report_type_id=5&lang=en';
const FLOODSUPPORT_URL = 'https://floodsupport.org/landslide-warnings';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const DISTRICTS_25 = [
  'Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo',
  'Galle', 'Gampaha', 'Hambantota', 'Jaffna', 'Kalutara',
  'Kandy', 'Kegalle', 'Kilinochchi', 'Kurunegala', 'Mannar',
  'Matale', 'Matara', 'Moneragala', 'Mullaitivu', 'Nuwara Eliya',
  'Polonnaruwa', 'Puttalam', 'Ratnapura', 'Trincomalee', 'Vavuniya'
];

const DISTRICT_ALIASES = {
  monaragala: 'Moneragala',
  moneragala: 'Moneragala',
  nuwaraeliya: 'Nuwara Eliya',
  'nuwara eliya': 'Nuwara Eliya',
  'nuwara-eliya': 'Nuwara Eliya',
  ampara: 'Ampara',
  anuradhapura: 'Anuradhapura',
  badulla: 'Badulla',
  batticaloa: 'Batticaloa',
  colombo: 'Colombo',
  galle: 'Galle',
  gampaha: 'Gampaha',
  hambantota: 'Hambantota',
  jaffna: 'Jaffna',
  kalutara: 'Kalutara',
  kandy: 'Kandy',
  kegalle: 'Kegalle',
  kilinochchi: 'Kilinochchi',
  kurunegala: 'Kurunegala',
  mannar: 'Mannar',
  matale: 'Matale',
  matara: 'Matara',
  mullaitivu: 'Mullaitivu',
  polonnaruwa: 'Polonnaruwa',
  puttalam: 'Puttalam',
  ratnapura: 'Ratnapura',
  trincomalee: 'Trincomalee',
  vavuniya: 'Vavuniya'
};

const DISTRICT_TO_PROVINCE = {
  Colombo: 'Western', Gampaha: 'Western', Kalutara: 'Western',
  Kandy: 'Central', Matale: 'Central', 'Nuwara Eliya': 'Central',
  Galle: 'Southern', Matara: 'Southern', Hambantota: 'Southern',
  Ratnapura: 'Sabaragamuwa', Kegalle: 'Sabaragamuwa',
  Badulla: 'Uva', Moneragala: 'Uva',
  Kurunegala: 'North Western', Puttalam: 'North Western',
  Anuradhapura: 'North Central', Polonnaruwa: 'North Central',
  Jaffna: 'Northern', Kilinochchi: 'Northern', Mannar: 'Northern', Mullaitivu: 'Northern', Vavuniya: 'Northern',
  Ampara: 'Eastern', Batticaloa: 'Eastern', Trincomalee: 'Eastern'
};

function normalizeDistrictName(name) {
  if (!name) return 'Ratnapura';
  const cleaned = String(name).trim().toLowerCase().replace(/\s+district$/i, '');
  if (DISTRICT_ALIASES[cleaned]) return DISTRICT_ALIASES[cleaned];
  const noSpace = cleaned.replace(/[\s_-]+/g, '');
  if (DISTRICT_ALIASES[noSpace]) return DISTRICT_ALIASES[noSpace];
  const found = DISTRICTS_25.find(d => d.toLowerCase() === cleaned);
  return found || 'Ratnapura';
}

// Pure-JS fallback PDF text extractor for FlateDecode streams if pdf-parse isn't installed
function fallbackExtractPdfText(buffer) {
  try {
    const raw = buffer.toString('latin1');
    const chunks = [];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    while ((match = streamRegex.exec(raw)) !== null) {
      const streamBytes = Buffer.from(match[1], 'latin1');
      let decoded = '';
      try {
        decoded = zlib.inflateSync(streamBytes).toString('latin1');
      } catch (_) {
        decoded = match[1];
      }
      // Extract PDF text operators: (text) Tj and [(text)...] TJ
      const textParts = decoded.match(/\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^[\]]*)\]\s*TJ/g);
      if (textParts) {
        for (const tp of textParts) {
          const inner = tp.match(/\((?:\\.|[^\\()])*\)/g);
          if (inner) {
            chunks.push(inner.map(s => s.slice(1, -1).replace(/\\([()\\])/g, '$1')).join(''));
          }
        }
      }
    }
    return chunks.join('\n');
  } catch (e) {
    return '';
  }
}

async function extractTextFromPdfBuffer(buffer) {
  if (!buffer) return '';
  if (pdfParseFn) {
    try {
      const parsed = await pdfParseFn(buffer);
      if (parsed && parsed.text && parsed.text.trim().length > 20) {
        return parsed.text;
      }
    } catch (e) {
      console.warn('pdf-parse error, falling back to stream extractor:', e.message);
    }
  }
  return fallbackExtractPdfText(buffer);
}

// Parse Colombo date/time parts into a UTC epoch ms & structured object
function makeColomboDateObj(y, m, d, hour24, minute) {
  const pad = n => String(n).padStart(2, '0');
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const isoStr = `${y}-${pad(m)}-${pad(d)}T${pad(hour24)}:${pad(minute)}:00+05:30`;
  const utcMs = Date.parse(isoStr);
  return {
    y: Number(y),
    m: Number(m),
    d: Number(d),
    hour24: Number(hour24),
    minute: Number(minute),
    time: `${pad(h12)}:${pad(minute)} ${ampm}`,
    time24: `${pad(hour24)}:${pad(minute)}`,
    iso: isoStr,
    utcMs: isNaN(utcMs) ? Date.now() : utcMs
  };
}

function addHoursToColomboObj(obj, hours) {
  const targetMs = obj.utcMs + hours * 3600 * 1000;
  const colombo = new Date(targetMs + 5.5 * 3600 * 1000);
  return makeColomboDateObj(
    colombo.getUTCFullYear(),
    colombo.getUTCMonth() + 1,
    colombo.getUTCDate(),
    colombo.getUTCHours(),
    colombo.getUTCMinutes()
  );
}

// Parse issued & valid-until dates from DMC table row + PDF text
function parseDatesFromReport(pdfText, tableDateStr, tableTimeStr, pdfUrl) {
  let issued = null;

  // 1. Try table date & time (e.g., "2026-11-28", "16:00")
  if (tableDateStr) {
    const dm = tableDateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
    const tm = (tableTimeStr || '16:00').match(/(\d{1,2}):(\d{2})/);
    if (dm) {
      issued = makeColomboDateObj(dm[1], dm[2], dm[3], tm ? Number(tm[1]) : 16, tm ? Number(tm[2]) : 0);
    }
  }

  // 2. Fallback from PDF filename (LEWM_21-11-2026_05_00 or Landslide_EW_Report_at_1600hrs_on_2026)
  if (!issued && pdfUrl) {
    const m1 = pdfUrl.match(/LEWM_(\d{2})-(\d{2})-(\d{4})_(\d{2})_(\d{2})/);
    if (m1) {
      issued = makeColomboDateObj(m1[3], m1[2], m1[1], Number(m1[4]), Number(m1[5]));
    }
  }

  // 3. Try parsing issued date/time from PDF text
  if (!issued && pdfText) {
    const mDate = pdfText.match(/(?:Issued|Date)[^0-9]{0,20}(\d{4})[-/](\d{2})[-/](\d{2})/i) ||
                  pdfText.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
    const mTime = pdfText.match(/(\d{1,2})[:.](\d{2})\s*(?:hrs|AM|PM)/i);
    if (mDate) {
      const isYmd = mDate[1].length === 4;
      const y = isYmd ? mDate[1] : mDate[3];
      const m = mDate[2];
      const d = isYmd ? mDate[3] : mDate[1];
      let hh = mTime ? Number(mTime[1]) : 16;
      const mm = mTime ? Number(mTime[2]) : 0;
      if (mTime && /PM/i.test(mTime[0]) && hh < 12) hh += 12;
      issued = makeColomboDateObj(y, m, d, hh, mm);
    }
  }

  if (!issued) {
    const nowColombo = new Date(Date.now() + 5.5 * 3600 * 1000);
    issued = makeColomboDateObj(
      nowColombo.getUTCFullYear(),
      nowColombo.getUTCMonth() + 1,
      nowColombo.getUTCDate(),
      nowColombo.getUTCHours(),
      nowColombo.getUTCMinutes()
    );
  }

  // Try parsing explicit Valid Until date/time from PDF text; otherwise standard +24h NBRO validity
  let validUntil = null;
  if (pdfText) {
    const vMatch = pdfText.match(/valid\s+(?:until|up\s*to|till)[^0-9]{0,25}(?:(\d{4})[-/](\d{2})[-/](\d{2})|(\d{2})[-/](\d{2})[-/](\d{4}))(?:[^0-9]{0,15}(\d{1,2})[:.](\d{2})\s*(AM|PM|hrs)?)?/i);
    if (vMatch) {
      const y = vMatch[1] || vMatch[6];
      const m = vMatch[2] || vMatch[5];
      const d = vMatch[3] || vMatch[4];
      let hh = vMatch[7] ? Number(vMatch[7]) : issued.hour24;
      const mm = vMatch[8] ? Number(vMatch[8]) : issued.minute;
      if (vMatch[9] && /PM/i.test(vMatch[9]) && hh < 12) hh += 12;
      validUntil = makeColomboDateObj(y, m, d, hh, mm);
    }
  }
  if (!validUntil) {
    validUntil = addHoursToColomboObj(issued, 24);
  }

  const bulletinMatch = pdfText ? pdfText.match(/(?:NBRO|LEW|LRA)[/\-A-Z0-9]{4,24}/i) : null;
  const pad = n => String(n).padStart(2, '0');
  const bulletinNo = bulletinMatch ? bulletinMatch[0] : `NBRO/LEW/${issued.y}/${pad(issued.m)}/${pad(issued.d)}`;

  return { issued, validFrom: issued, validUntil, bulletinNo };
}

// Clean raw PDF text fragment into clean DS division names
function cleanDsParts(rawText) {
  if (!rawText) return [];
  let text = String(rawText)
    .replace(/[*•↓↑▪►]+/g, ' ')
    .replace(/Divisional\s+Secretariat\s+Division\(?s?\)?\s*(\(DSD\))?/gi, '')
    .replace(/Divisional\s+Secretariat/gi, '')
    .replace(/Division\s*\(?s?\)?\s*(\(DSD\))?/gi, '')
    .replace(/\bDSD\b/gi, '')
    .replace(/\band\s+surrounding\s+areas\.?/gi, '')
    .replace(/\bsurrounding\s+areas\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text || /^no\s+warning|none|-+$/i.test(text)) return [];

  // Split by commas/semicolons/pipes AND " and "
  const chunks = text.split(/[,;|/]+|\s+and\s+/i);
  const noiseRe = /^(and|or|all|ds|divisions?|secretariat|areas?|the|of|in|date|valleys|road|roads)$/i;
  const phraseNoiseRe = /newly\s+added|special\s+attention|steep\s+slopes|cut\s+slopes|hazardous\s+areas|duty\s+officer|landslide\s+research|risk\s+management|time\s+issued|people\s+living|\bhrs\b/i;

  const out = [];
  for (let c of chunks) {
    c = c.replace(/^[\s\-–.:()]+|[\s\-–.:()]+$/g, '').trim();
    if (c.length < 3 || c.length > 40) continue;
    if (noiseRe.test(c) || phraseNoiseRe.test(c)) continue;
    // Reject non-ASCII scripts (Sinhala/Tamil footer notes), digits, brackets, and legacy Bamini camelCase (e.g. gpuNjr)
    if (/[^\x20-\x7E]|\d|[()[\]:]/.test(c)) continue;
    if (/[a-z][A-Z]/.test(c)) continue;
    // Official DS division names start with an uppercase letter
    if (!/^[A-Z]/.test(c)) continue;
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

// Parse Level 3 / Level 2 / Level 1 districts and DS divisions from PDF text
function parseWarningsFromPdfText(pdfText) {
  const byDistrict = {}; // district -> { levelNum, levelKey, dsDivisions: [] }
  if (!pdfText || pdfText.trim().length < 20) return byDistrict;

  const lines = pdfText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let currentLevel = 0; // 1=Watch, 2=Alert, 3=Evacuate
  let currentDistrict = null;

  for (const line of lines) {
    const lower = line.toLowerCase();
    // Stop collecting under a district/level once the footer, legend, or notes block starts
    if (/^(?:\*|•|↓|newly\s+added|places\s+which|areas\s+to\s+be|steep\s+slopes|people\s+living|duty\s+officer|landslide\s+research|issued\s+by|signed\b|date\s*&?\s*time)/i.test(lower) ||
        /divisional\s+secretariat\s*$/i.test(lower) ||
        /^division\s*\(s\)/i.test(lower)) {
      if (/^(?:newly\s+added|duty\s+officer|landslide\s+research)/i.test(lower)) {
        currentLevel = 0;
        currentDistrict = null;
      }
      continue;
    }

    if (/level\s*3|evacuat|red\s+warning/i.test(lower)) {
      currentLevel = 3;
      currentDistrict = null;
      continue;
    }
    if (/level\s*2|amber|orange|alert\s+level/i.test(lower) && !/early\s+warning/i.test(lower)) {
      currentLevel = 2;
      currentDistrict = null;
      continue;
    }
    if (/level\s*1|yellow|watch/i.test(lower)) {
      currentLevel = 1;
      currentDistrict = null;
      continue;
    }

    if (currentLevel === 0) continue;

    // Check if line starts with or clearly names a district
    let matchedDistrict = null;
    for (const dist of DISTRICTS_25) {
      const variants = dist === 'Moneragala' ? ['moneragala', 'monaragala'] : [dist.toLowerCase()];
      for (const v of variants) {
        const re = new RegExp(`^${v}(?:\\s+district)?\\b[:\\-–\\s]*`, 'i');
        if (re.test(line)) {
          matchedDistrict = dist;
          const remainder = line.replace(re, '').trim();
          if (!byDistrict[dist] || currentLevel > byDistrict[dist].levelNum) {
            byDistrict[dist] = {
              levelNum: currentLevel,
              levelKey: `l${currentLevel}`,
              dsDivisions: []
            };
          }
          for (const p of cleanDsParts(remainder)) {
            if (!byDistrict[dist].dsDivisions.includes(p)) {
              byDistrict[dist].dsDivisions.push(p);
            }
          }
          break;
        }
      }
      if (matchedDistrict) break;
    }

    if (matchedDistrict) {
      currentDistrict = matchedDistrict;
      continue;
    }

    // Continuation line of DS divisions under currentDistrict
    if (currentDistrict && !/^(issued|valid|note|page\s+\d|national\s+building|disaster\s+management|remarks|call\s+117)/i.test(lower)) {
      for (const p of cleanDsParts(line)) {
        if (!byDistrict[currentDistrict].dsDivisions.includes(p)) {
          byDistrict[currentDistrict].dsDivisions.push(p);
        }
      }
    }
  }

  return byDistrict;
}

// Fallback parser for FloodSupport.org HTML / Next.js RSC payload
function parseFloodSupportHtml(html) {
  const result = { pdfUrl: null, byDistrict: {} };
  if (!html) return result;

  const pdfMatch = html.match(/https:\/\/www\.dmc\.gov\.lk\/images\/dmcreports\/[^"'\s<>]+\.pdf/i);
  if (pdfMatch) result.pdfUrl = pdfMatch[0];

  // Look for district -> DS divisions arrays embedded in FloodSupport RSC JSON or HTML
  const clean = html.replace(/\\"/g, '"');
  for (const dist of DISTRICTS_25) {
    const re = new RegExp(`"${dist}"\\s*:\\s*\\[(.*?)\\]`, 'i');
    const m = clean.match(re);
    if (m && m[1]) {
      const items = [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]).filter(Boolean);
      if (items.length > 0) {
        result.byDistrict[dist] = { levelNum: 1, levelKey: 'l1', dsDivisions: items };
      }
    }
  }
  return result;
}

const landslideCache = { time: 0, data: null };

// Fetch, parse, and cache the latest official NBRO/DMC Landslide Early Warning report + PDF
async function getLatestLandslideReport(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && landslideCache.data && now - landslideCache.time < CACHE_TTL_MS) {
    return landslideCache.data;
  }

  let pdfUrl = null;
  let tableDate = null;
  let tableTime = null;
  let reportTitle = 'NBRO / DMC Landslide Early Warning Bulletin';
  let recent24hReports = [];
  let floodSupportFallback = { pdfUrl: null, byDistrict: {} };

  const fetchOpts = { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GanThotiyaBot/1.2)' } };

  // 1. Fetch DMC Landslide Reports table (parse all rows on page 1 to detect reports issued in past 24h)
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(DMC_LIST_URL, { ...fetchOpts, signal: controller.signal });
    clearTimeout(t);

    if (res.ok) {
      const html = await res.text();
      const rowRegex = /<tr[^>]*>[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>[\s\S]*?<td[^>]*>(\d{4}-\d{2}-\d{2})<\/td>[\s\S]*?<td[^>]*>(\d{1,2}:\d{2})<\/td>[\s\S]*?href=["']([^"']*\/images\/dmcreports\/[^"']+\.pdf)["'][\s\S]*?<\/tr>/gi;
      const allRows = [];
      let rm;
      while ((rm = rowRegex.exec(html)) !== null) {
        const rTitle = rm[1].replace(/<[^>]+>/g, '').trim() || 'NBRO / DMC Landslide Early Warning';
        const rDate = rm[2].trim();
        const rTime = rm[3].trim();
        const rUrl = rm[4].startsWith('http') ? rm[4] : `https://www.dmc.gov.lk${rm[4].startsWith('/') ? '' : '/'}${rm[4]}`;
        const dm = rDate.match(/(\d{4})-(\d{2})-(\d{2})/);
        const tm = rTime.match(/(\d{1,2}):(\d{2})/);
        const rIssued = dm ? makeColomboDateObj(dm[1], dm[2], dm[3], tm ? Number(tm[1]) : 16, tm ? Number(tm[2]) : 0) : null;
        allRows.push({ title: rTitle, date: rDate, time: rTime, pdfUrl: rUrl, issued: rIssued });
      }

      if (allRows.length > 0) {
        reportTitle = allRows[0].title;
        tableDate = allRows[0].date;
        tableTime = allRows[0].time;
        pdfUrl = allRows[0].pdfUrl;
        recent24hReports = allRows.filter(r => r.issued && (now - r.issued.utcMs) <= 24 * 3600 * 1000 && (now - r.issued.utcMs) >= -3600 * 1000);
      } else {
        const hrefMatch = html.match(/href=["']([^"']*\/images\/dmcreports\/[^"']+\.pdf)["']/i);
        if (hrefMatch) {
          pdfUrl = hrefMatch[1].startsWith('http') ? hrefMatch[1] : `https://www.dmc.gov.lk${hrefMatch[1].startsWith('/') ? '' : '/'}${hrefMatch[1]}`;
        }
      }
    }
  } catch (e) {
    console.warn('DMC list fetch error:', e.message);
  }

  // 2. Also check FloodSupport.org if DMC URL wasn't found or to supplement parsed divisions
  if (!pdfUrl) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 8000);
      const fsRes = await fetch(FLOODSUPPORT_URL, { ...fetchOpts, signal: controller.signal });
      clearTimeout(t);
      if (fsRes.ok) {
        const fsHtml = await fsRes.text();
        floodSupportFallback = parseFloodSupportHtml(fsHtml);
        if (!pdfUrl && floodSupportFallback.pdfUrl) {
          pdfUrl = floodSupportFallback.pdfUrl;
        }
      }
    } catch (e) {
      console.warn('FloodSupport fetch error:', e.message);
    }
  }

  // 3. Download actual official PDF bytes
  let pdfBuffer = null;
  let pdfText = '';
  if (pdfUrl) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 12000);
      const pdfRes = await fetch(pdfUrl, { ...fetchOpts, signal: controller.signal });
      clearTimeout(t);
      if (pdfRes.ok) {
        const arrBuf = await pdfRes.arrayBuffer();
        pdfBuffer = Buffer.from(arrBuf);
        pdfText = await extractTextFromPdfBuffer(pdfBuffer);
      }
    } catch (e) {
      console.warn('DMC PDF download/parse error:', e.message);
    }
  }

  // 4. Parse dates and warning divisions
  const dates = parseDatesFromReport(pdfText, tableDate, tableTime, pdfUrl);
  let parsedByDistrict = parseWarningsFromPdfText(pdfText);

  if (Object.keys(parsedByDistrict).length === 0 && Object.keys(floodSupportFallback.byDistrict).length > 0) {
    parsedByDistrict = floodSupportFallback.byDistrict;
  }

  // Determine whether the latest DMC report is still active or expired
  const isExpired = now > dates.validUntil.utcMs;

  // Overall highest level in report
  let maxReportLevel = 0;
  const affectedMap = {}; // { District: [DS...] } for active warnings (or last report if needed)
  const lastReportAffectedMap = {};
  for (const [dist, info] of Object.entries(parsedByDistrict)) {
    if (info.levelNum > maxReportLevel) maxReportLevel = info.levelNum;
    lastReportAffectedMap[dist] = info.dsDivisions.length > 0 ? info.dsDivisions : ['Reported areas in bulletin'];
    if (!isExpired) {
      affectedMap[dist] = lastReportAffectedMap[dist];
    }
  }

  const pdfFilename = pdfUrl ? pdfUrl.split('/').pop() : `NBRO_DMC_Landslide_${dates.issued.y}-${dates.issued.m}-${dates.issued.d}.pdf`;

  const sourceAvailable = Boolean(pdfUrl || pdfBuffer);
  const overallStatus = !sourceAvailable
    ? 'SOURCE_UNAVAILABLE'
    : (isExpired ? 'EXPIRED' : (maxReportLevel > 0 ? 'ACTIVE' : 'NORMAL'));

  const result = {
    sourceAvailable,
    reportTitle,
    pdfUrl,
    pdfFilename,
    pdfBuffer,
    issued: dates.issued,
    validFrom: dates.validFrom,
    validUntil: dates.validUntil,
    bulletinNo: dates.bulletinNo,
    isExpired,
    overallStatus,
    overallLevelNum: isExpired ? 0 : maxReportLevel,
    overallLevelKey: (!sourceAvailable || isExpired) ? 'safe' : (maxReportLevel > 0 ? `l${maxReportLevel}` : 'safe'),
    byDistrict: parsedByDistrict,
    activeAffectedMap: affectedMap,
    lastReportAffectedMap,
    recent24hReports,
    fetchedAt: new Date(now).toISOString()
  };

  // Cache only if we successfully fetched something, or short 2-minute cache on offline error
  landslideCache.time = result.sourceAvailable ? now : (now - CACHE_TTL_MS + 120000);
  landslideCache.data = result;
  return result;
}

// Get status specifically for one Sri Lanka district
async function getDistrictLandslideStatus(districtInput, forceRefresh = false) {
  const district = normalizeDistrictName(districtInput);
  const province = DISTRICT_TO_PROVINCE[district] || 'Sri Lanka';
  const report = await getLatestLandslideReport(forceRefresh);

  const distEntry = report.byDistrict[district] || null;
  const hasActiveDistrictWarning = report.sourceAvailable && !report.isExpired && Boolean(distEntry && distEntry.levelNum > 0);
  const levelNum = hasActiveDistrictWarning ? distEntry.levelNum : 0;
  const levelKey = levelNum > 0 ? `l${levelNum}` : 'safe';
  const statusState = !report.sourceAvailable
    ? 'SOURCE_UNAVAILABLE'
    : (report.isExpired ? 'EXPIRED' : (levelNum > 0 ? 'ACTIVE' : 'NORMAL'));

  const statusLabel = !report.sourceAvailable
    ? {
        en: 'Source Unavailable — Verify directly with NBRO / DMC (117)',
        si: 'මූලාශ්‍රය ලබාගත නොහැක — NBRO / DMC (117) වෙතින් තහවුරු කරගන්න',
        ta: 'தகவல் மூலம் கிடைக்கவில்லை — NBRO / DMC (117) மூலம் உறுதிப்படுத்தவும்'
      }
    : (report.isExpired
      ? {
          en: 'Expired — Latest Official Bulletin Validity Ended (Verify with DMC 117)',
          si: 'කල් ඉකුත් වී ඇත — අවසන් නිල නිවේදනයේ වලංගු කාලය අවසන් (117 අමතන්න)',
          ta: 'காலாவதியானது — கடைசி அதிகாரப்பூர்வ அறிக்கை முடிந்தது (117-ஐ அழைக்கவும்)'
        }
      : {
          en: levelNum === 3 ? 'Level 3 — Evacuate' : (levelNum === 2 ? 'Level 2 — Alert' : (levelNum === 1 ? 'Level 1 — Watch' : 'Normal — No Active Warning')),
          si: levelNum === 3 ? 'මට්ටම 3 — වහාම ඉවත් වන්න' : (levelNum === 2 ? 'මට්ටම 2 — අවධානයෙන් සිටින්න' : (levelNum === 1 ? 'මට්ටම 1 — විමසිලිමත් වන්න' : 'සාමාන්‍යයි — සක්‍රීය අනතුරු ඇඟවීමක් නැත')),
          ta: levelNum === 3 ? 'நிலை 3 — உடனடியாக வெளியேறுங்கள்' : (levelNum === 2 ? 'நிலை 2 — எச்சரிக்கை' : (levelNum === 1 ? 'நிலை 1 — அவதானிப்பு' : 'இயல்பு — செயலில் எச்சரிக்கை இல்லை'))
        });

  return {
    district,
    province,
    sourceAvailable: report.sourceAvailable,
    isExpired: report.isExpired,
    status: statusState,
    levelNum,
    levelKey,
    statusLabel,
    dsDivisions: hasActiveDistrictWarning ? distEntry.dsDivisions : [],
    lastReportDivisions: distEntry ? distEntry.dsDivisions : [],
    lastReportLevelNum: distEntry ? distEntry.levelNum : 0,
    issued: report.issued,
    validFrom: report.validFrom,
    validUntil: report.validUntil,
    bulletinNo: report.bulletinNo,
    pdfUrl: report.pdfUrl,
    pdfFilename: report.pdfFilename,
    activeAffectedMap: report.activeAffectedMap,
    lastReportAffectedMap: report.lastReportAffectedMap
  };
}

// Get summary of all Landslide bulletins issued in the past 24 hours + latest national breakdown
async function getRecent24hLandslideSummary(forceRefresh = false) {
  const report = await getLatestLandslideReport(forceRefresh);
  const byDistSummary = Object.entries(report.byDistrict || {}).map(([dist, info]) => ({
    district: dist,
    levelNum: info.levelNum,
    dsDivisions: info.dsDivisions
  })).sort((a, b) => b.levelNum - a.levelNum);

  const topDistrict = byDistSummary.length > 0 ? byDistSummary[0].district : 'Ratnapura';

  return {
    sourceAvailable: report.sourceAvailable,
    hasRecent24hReports: (report.recent24hReports || []).length > 0,
    recent24hReports: report.recent24hReports || [],
    latestReport: {
      title: report.reportTitle,
      bulletinNo: report.bulletinNo,
      issued: report.issued,
      validUntil: report.validUntil,
      isExpired: report.isExpired,
      overallLevelNum: report.overallLevelNum,
      overallLevelKey: report.overallLevelKey,
      pdfUrl: report.pdfUrl,
      pdfFilename: report.pdfFilename,
      districts: byDistSummary
    },
    topDistrict
  };
}

module.exports = {
  DISTRICTS_25,
  DISTRICT_TO_PROVINCE,
  normalizeDistrictName,
  getLatestLandslideReport,
  getDistrictLandslideStatus,
  getRecent24hLandslideSummary
};
