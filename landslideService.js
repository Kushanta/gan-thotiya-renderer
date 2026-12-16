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
      const pagerender = async (pageData) => {
        const tc = await pageData.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
        const items = (tc && tc.items) ? tc.items : [];
        // Detect NBRO 4-column table header X positions (Level 1 / Level 2 / Level 3)
        let x1 = null, x2 = null, x3 = null, headerY = null;
        for (const it of items) {
          const s = (it.str || '').trim();
          const x = it.transform ? it.transform[4] : 0;
          const y = it.transform ? it.transform[5] : 0;
          if (/^Level\s*1\b/i.test(s) && x1 === null) { x1 = x; headerY = y; }
          else if (/^Level\s*2\b/i.test(s) && x2 === null) { x2 = x; }
          else if (/^Level\s*3\b/i.test(s) && x3 === null) { x3 = x; }
        }
        const hasCols = (x1 !== null && x2 !== null && x3 !== null && headerY !== null);
        let out = '';
        let lastY = null;
        let stopTagging = false;
        for (const it of items) {
          const s = it.str || '';
          const x = it.transform ? it.transform[4] : 0;
          const y = it.transform ? it.transform[5] : 0;
          if (lastY !== null && Math.abs(y - lastY) > 2) out += '\n';
          else if (out && !out.endsWith(' ') && !out.endsWith('\n')) out += ' ';
          if (hasCols && y < headerY - 5 && !stopTagging) {
            if (/^(?:Note\s*:|Special\s+Note\s*:|Areas\s+and\s+places)/i.test(s.trim())) {
              stopTagging = true;
            } else if (s.trim()) {
              if (x >= x3 - 15) out += '[COL_L3] ';
              else if (x >= x2 - 15) out += '[COL_L2] ';
              else if (x >= x1 - 15) out += '[COL_L1] ';
            }
          }
          out += s;
          lastY = y;
        }
        return out + '\n';
      };
      const parsed = await pdfParseFn(buffer, { pagerender });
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

const MONTH_NAME_MAP = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12
};

function parseDateTimeFragment(str, defaultHour = 16, defaultMin = 0) {
  if (!str) return null;
  // "15 December 2026 at 16:00" or "15 Dec 2026 04:00 PM"
  const mNamed = str.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})(?:[^\d]{1,20}?(\d{1,2})[:.](\d{2})\s*(AM|PM|hrs)?)?/i);
  if (mNamed && MONTH_NAME_MAP[mNamed[2].toLowerCase()]) {
    let hh = mNamed[4] ? Number(mNamed[4]) : defaultHour;
    const mm = mNamed[5] ? Number(mNamed[5]) : defaultMin;
    if (mNamed[6] && /PM/i.test(mNamed[6]) && hh < 12) hh += 12;
    if (mNamed[6] && /AM/i.test(mNamed[6]) && hh === 12) hh = 0;
    return makeColomboDateObj(Number(mNamed[3]), MONTH_NAME_MAP[mNamed[2].toLowerCase()], Number(mNamed[1]), hh, mm);
  }
  const mNum = str.match(/(\d{4})[-/](\d{2})[-/](\d{2})(?:[^\d]{1,20}?(\d{1,2})[:.](\d{2})\s*(AM|PM|hrs)?)?/) ||
               str.match(/(\d{2})[-/](\d{2})[-/](\d{4})(?:[^\d]{1,20}?(\d{1,2})[:.](\d{2})\s*(AM|PM|hrs)?)?/);
  if (mNum) {
    const isYmd = mNum[1].length === 4;
    const y = isYmd ? Number(mNum[1]) : Number(mNum[3]);
    const m = Number(mNum[2]);
    const d = isYmd ? Number(mNum[3]) : Number(mNum[1]);
    let hh = mNum[4] ? Number(mNum[4]) : defaultHour;
    const mm = mNum[5] ? Number(mNum[5]) : defaultMin;
    if (mNum[6] && /PM/i.test(mNum[6]) && hh < 12) hh += 12;
    if (mNum[6] && /AM/i.test(mNum[6]) && hh === 12) hh = 0;
    return makeColomboDateObj(y, m, d, hh, mm);
  }
  return null;
}

// Parse issued & valid-until dates and exact Message ID from DMC row + PDF text
function parseDatesFromReport(pdfText, tableDateStr, tableTimeStr, pdfUrl) {
  let issued = null;
  let validUntil = null;

  // 0. Parse explicit NBRO "Validity Period : From 16:00 hrs on 15.12.2026 To 16:00 hrs on 16.12.2026"
  if (pdfText) {
    const vpMatch = pdfText.match(/Validity\s+Period\s*[:\-]\s*From\s+(\d{1,2})[:.](\d{2})\s*(?:hrs)?\s*(?:on\s+)?(\d{1,2})[./-](\d{1,2})[./-](\d{4})\s+To\s+(\d{1,2})[:.](\d{2})\s*(?:hrs)?\s*(?:on\s+)?(\d{1,2})[./-](\d{1,2})[./-](\d{4})/i);
    if (vpMatch) {
      issued = makeColomboDateObj(vpMatch[5], vpMatch[4], vpMatch[3], Number(vpMatch[1]), Number(vpMatch[2]));
      validUntil = makeColomboDateObj(vpMatch[10], vpMatch[9], vpMatch[8], Number(vpMatch[6]), Number(vpMatch[7]));
    }
  }

  // 1. Parse Issued from explicit text ("Issued: 15 December 2026 at 16:00" or "15-12-2026, 16:00 hrs. Date and time issued"), ignoring "First warning issued date"
  if (!issued && pdfText) {
    const cleanedForIssued = pdfText.replace(/First\s+warning\s+issued\s+date\s*[:\-][^\r\n]*/gi, '');
    const footerIssued = cleanedForIssued.match(/(\d{1,2})[-./](\d{1,2})[-./](\d{4}),?\s*(\d{1,2})[:.](\d{2})\s*(?:hrs)?\.?\s*[\r\n]+\s*Date\s+and\s+time\s+issued/i);
    if (footerIssued) {
      issued = makeColomboDateObj(footerIssued[3], footerIssued[2], footerIssued[1], Number(footerIssued[4]), Number(footerIssued[5]));
    } else {
      const issLine = cleanedForIssued.match(/(?:Message\s+Issued|Issued\s*(?:Date|On|At)?|Date\s+of\s+Issue)[:\-\s]+([^\r\n]{6,60})/i);
      if (issLine) {
        issued = parseDateTimeFragment(issLine[1], 16, 0);
      }
    }
  }

  // 2. Fallback to DMC table row date & time (e.g., "2026-12-15", "16:00")
  if (!issued && tableDateStr) {
    const dm = tableDateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
    const tm = (tableTimeStr || '16:00').match(/(\d{1,2}):(\d{2})/);
    if (dm) {
      issued = makeColomboDateObj(dm[1], dm[2], dm[3], tm ? Number(tm[1]) : 16, tm ? Number(tm[2]) : 0);
    }
  }

  // 3. Fallback from PDF URL / LEWM-DD-MM-YYYY-HHMM-seq
  if (!issued && (pdfUrl || pdfText)) {
    const src = `${pdfText || ''}\n${pdfUrl || ''}`;
    const m1 = src.match(/LEWM[-_](\d{2})[-_](\d{2})[-_](\d{4})[-_](\d{2})[-_]?(\d{2})/i);
    if (m1) {
      issued = makeColomboDateObj(m1[3], m1[2], m1[1], Number(m1[4]), Number(m1[5]));
    }
  }

  // 4. Generic date in text
  if (!issued && pdfText) {
    issued = parseDateTimeFragment(pdfText, 16, 0);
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

  // Parse explicit Valid Until date/time ("Valid until: 16 December 2026 at 16:00")
  if (!validUntil && pdfText) {
    const valLine = pdfText.match(/(?:Valid\s+(?:until|up\s*to|till|upto))[:\-\s]+([^\r\n]{6,60})/i);
    if (valLine) {
      validUntil = parseDateTimeFragment(valLine[1], issued.hour24, issued.minute);
    }
  }
  if (!validUntil) {
    validUntil = addHoursToColomboObj(issued, 24);
  }

  // Extract official Message ID verbatim (e.g., LEWM-15-12-2026-1600-14)
  let bulletinNo = null;
  if (pdfText) {
    const normPdf = pdfText.replace(/\s*-\s*/g, '-');
    const explicitId = normPdf.match(/Message\s*(?:ID|No\.?)?\s*[:\-]\s*([A-Z]{2,8}[-_/][A-Z0-9\-_/]{5,32})/i);
    const lewmMatch = normPdf.match(/\b(?:LEWM|LEW|NBRO|LRA)[-_/](?:[A-Z0-9]{2,6}[-_/]){1,5}[A-Z0-9]{1,8}\b/i);
    bulletinNo = (explicitId && explicitId[1]) || (lewmMatch && lewmMatch[0]) || null;
  }
  if (!bulletinNo && pdfUrl) {
    const urlId = pdfUrl.match(/(LEWM[-_0-9]+)/i);
    if (urlId) bulletinNo = urlId[1];
  }
  const pad = n => String(n).padStart(2, '0');
  if (!bulletinNo) {
    bulletinNo = `NBRO/LEW/${issued.y}/${pad(issued.m)}/${pad(issued.d)}`;
  }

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
    c = c.replace(/^[\s\-–.:()]+|[\s\-–.:()]+$/g, '').replace(/\s+and$/i, '').trim();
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

function normalizeDsDivisionToken(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/divisional\s+secretariat/gi, '')
    .replace(/\bdsd?\b/gi, '')
    .replace(/w/g, 'v') // Normalize Kuruvita <-> Kuruwita, Balangoda, etc.
    .replace(/[^a-z0-9]/g, '');
}

function isDsDivisionMatch(stationDs, dsList) {
  if (!stationDs || !Array.isArray(dsList) || dsList.length === 0) return false;
  const target = normalizeDsDivisionToken(stationDs);
  if (!target) return false;
  return dsList.some(item => {
    const low = String(item || '').toLowerCase();
    if (/^all\b|all\s+ds/i.test(low)) return true;
    const tok = normalizeDsDivisionToken(item);
    return tok === target || (tok.length >= 5 && (tok.includes(target) || target.includes(tok)));
  });
}

// Parse Level 3 / Level 2 / Level 1 districts and DS divisions from PDF text (also detects Withdrawn)
function parseWarningsFromPdfText(pdfText) {
  const byDistrict = {}; // district -> { levelNum, levelKey, dsDivisions: [], byLevel: {1:[],2:[],3:[]} }
  if (!pdfText || pdfText.trim().length < 20) return byDistrict;

  // Check if entire bulletin is officially Withdrawn / Cancelled
  const headText = pdfText.slice(0, 600);
  if (/\b(?:warning\s+(?:is\s+)?withdrawn|officially\s+withdrawn|bulletin\s+cancelled|landslide\s+warning\s+cancelled)\b/i.test(headText)) {
    return byDistrict;
  }

  const lines = pdfText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let currentLevel = 0; // 1=Watch, 2=Alert, 3=Evacuate
  let currentDistrict = null;

  for (const rawLine of lines) {
    let line = rawLine.replace(/^[-•▪►*]+\s*/, '').trim();
    // Detect geometric PDF column tags injected by pagerender ([COL_L1], [COL_L2], [COL_L3])
    const colMatches = [...line.matchAll(/\[COL_L([123])\]/g)];
    if (colMatches.length > 0) {
      currentLevel = Number(colMatches[colMatches.length - 1][1]);
      line = line.replace(/\[COL_L[123]\]\s*/g, '').replace(/^[-•▪►*]+\s*/, '').trim();
    }
    const lower = line.toLowerCase();

    // Stop collecting when reaching NBRO table footer/notes sections
    if (/^(?:note\s*:|special\s+note\s*:|areas\s+and\s+places|specially\s*:|previous\s+message\s+id)/i.test(lower)) {
      currentLevel = 0;
      currentDistrict = null;
      continue;
    }

    // Detect NBRO 4-column table header ("District Level 1 (Yellow) Level 2 (Amber) Level 3 (Red)") -> default column is Level 1
    const mentionsMultipleLevels = [/\blevel\s*1\b/i, /\blevel\s*2\b/i, /\blevel\s*3\b/i].filter(rx => rx.test(lower)).length >= 2;
    if (mentionsMultipleLevels) {
      if (/\bdistrict\b/i.test(lower)) {
        currentLevel = 1;
        currentDistrict = null;
      }
      continue;
    }

    if (/^(?:\*|•|↓|newly\s+added|places\s+which|areas\s+to\s+be|steep\s+slopes|people\s+living|duty\s+officer|landslide\s+research|issued\s+by|signed\b|date\s*&?\s*time|legend\s*:)/i.test(lower) ||
        /divisional\s+secretariat\s*$/i.test(lower) ||
        /^division\s*\(s\)/i.test(lower)) {
      if (/^(?:newly\s+added|duty\s+officer|landslide\s+research|legend\s*:)/i.test(lower)) {
        currentLevel = 0;
        currentDistrict = null;
      }
      continue;
    }

    // Detect explicit single-level heading AND extract inline district on the same line (e.g. "Level 1 (Yellow) areas in Ratnapura District:")
    let detectedLevelOnLine = 0;
    if (/level\s*3\b|red\s+warning|\bevacuate\s*\(level\s*3\)|\bred\s*[-–:]\s*evacuat/i.test(lower)) {
      detectedLevelOnLine = 3;
    } else if (/level\s*2\b|amber\s+warning|orange\s+warning|\balert\s*\(level\s*2\)/i.test(lower)) {
      detectedLevelOnLine = 2;
    } else if (/level\s*1\b|yellow\s+warning|\bwatch\s*\(level\s*1\)|\byellow\b/i.test(lower)) {
      detectedLevelOnLine = 1;
    }

    if (detectedLevelOnLine > 0) {
      currentLevel = detectedLevelOnLine;
      currentDistrict = null;
      // Check if same line also names a district! (e.g. "The bulletin lists Level 1 (Yellow) areas in Ratnapura District:")
      for (const dist of DISTRICTS_25) {
        const v = dist === 'Moneragala' ? '(?:moneragala|monaragala)' : dist;
        if (new RegExp(`\\b${v}(?:\\s+district)?\\b`, 'i').test(line)) {
          currentDistrict = dist;
          if (!byDistrict[dist]) {
            byDistrict[dist] = { levelNum: currentLevel, levelKey: `l${currentLevel}`, dsDivisions: [], byLevel: { 1: [], 2: [], 3: [] } };
          } else if (currentLevel > byDistrict[dist].levelNum) {
            byDistrict[dist].levelNum = currentLevel;
            byDistrict[dist].levelKey = `l${currentLevel}`;
          }
          break;
        }
      }
      continue;
    }

    if (currentLevel === 0) continue;

    // Explicit "No warning" / "None" resets continuation under current district/level
    if (/^(?:no\s+warnings?|none|nil|-+)$/i.test(lower)) {
      currentDistrict = null;
      continue;
    }

    // Check if line starts with or clearly names a district
    let matchedDistrict = null;
    for (const dist of DISTRICTS_25) {
      const variants = dist === 'Moneragala' ? ['moneragala', 'monaragala'] : [dist.toLowerCase()];
      for (const v of variants) {
        const re = new RegExp(`^${v}(?:\\s+district)?\\b[:\\-–\\s]*`, 'i');
        if (re.test(line)) {
          matchedDistrict = dist;
          const remainder = line.replace(re, '').trim();
          if (!byDistrict[dist]) {
            byDistrict[dist] = {
              levelNum: currentLevel,
              levelKey: `l${currentLevel}`,
              dsDivisions: [],
              byLevel: { 1: [], 2: [], 3: [] }
            };
          } else if (currentLevel > byDistrict[dist].levelNum) {
            byDistrict[dist].levelNum = currentLevel;
            byDistrict[dist].levelKey = `l${currentLevel}`;
          }
          for (const p of cleanDsParts(remainder)) {
            if (!byDistrict[dist].dsDivisions.includes(p)) byDistrict[dist].dsDivisions.push(p);
            if (!byDistrict[dist].byLevel[currentLevel].includes(p)) byDistrict[dist].byLevel[currentLevel].push(p);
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

    // Continuation / bullet line of DS divisions under currentDistrict
    if (currentDistrict && !/^(issued|valid|note|page\s+\d|national\s+building|disaster\s+management|remarks|call\s+117)/i.test(lower)) {
      for (const p of cleanDsParts(line)) {
        if (!byDistrict[currentDistrict].dsDivisions.includes(p)) byDistrict[currentDistrict].dsDivisions.push(p);
        if (!byDistrict[currentDistrict].byLevel[currentLevel].includes(p)) byDistrict[currentDistrict].byLevel[currentLevel].push(p);
      }
    }
  }

  return byDistrict;
}

function parseLandslideBulletinText(pdfText, { tableDate = null, tableTime = null, pdfUrl = null, reportTitle = 'NBRO / DMC Landslide Early Warning Bulletin', nowMs = Date.now() } = {}) {
  const dates = parseDatesFromReport(pdfText, tableDate, tableTime, pdfUrl);
  const isWithdrawn = /\b(?:warning\s+(?:is\s+)?withdrawn|officially\s+withdrawn|bulletin\s+cancelled|landslide\s+warning\s+cancelled|withdrawn)\b/i.test(`${reportTitle}\n${(pdfText || '').slice(0, 600)}`);
  const isUpdated = /\b(?:updated|revised|amendment)\b/i.test(`${reportTitle}\n${(pdfText || '').slice(0, 600)}`);
  const parsedByDistrict = isWithdrawn ? {} : parseWarningsFromPdfText(pdfText);
  const isExpired = nowMs > dates.validUntil.utcMs;

  let maxReportLevel = 0;
  const affectedMap = {};
  const lastReportAffectedMap = {};
  for (const [dist, info] of Object.entries(parsedByDistrict)) {
    if (info.levelNum > maxReportLevel) maxReportLevel = info.levelNum;
    lastReportAffectedMap[dist] = info.dsDivisions.length > 0 ? info.dsDivisions : ['Reported areas in bulletin'];
    if (!isExpired && !isWithdrawn) {
      affectedMap[dist] = lastReportAffectedMap[dist];
    }
  }

  const overallStatus = isWithdrawn
    ? 'WITHDRAWN'
    : (isExpired ? 'EXPIRED' : (maxReportLevel > 0 ? (isUpdated ? 'UPDATED' : 'ACTIVE') : 'NORMAL'));

  return {
    sourceAvailable: true,
    reportTitle,
    pdfUrl,
    pdfFilename: pdfUrl ? pdfUrl.split('/').pop() : `NBRO_DMC_Landslide_${dates.issued.y}-${dates.issued.m}-${dates.issued.d}.pdf`,
    issued: dates.issued,
    validFrom: dates.validFrom,
    validUntil: dates.validUntil,
    bulletinNo: dates.bulletinNo,
    messageId: dates.bulletinNo,
    isExpired,
    isWithdrawn,
    isUpdated,
    overallStatus,
    overallLevelNum: (isExpired || isWithdrawn) ? 0 : maxReportLevel,
    overallLevelKey: (isExpired || isWithdrawn) ? 'safe' : (maxReportLevel > 0 ? `l${maxReportLevel}` : 'safe'),
    byDistrict: parsedByDistrict,
    activeAffectedMap: affectedMap,
    lastReportAffectedMap
  };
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

  // 4. Parse dates, withdrawn flag, and warning divisions via unified parser
  const parsedReport = parseLandslideBulletinText(pdfText, {
    tableDate,
    tableTime,
    pdfUrl,
    reportTitle,
    nowMs: now
  });
  let parsedByDistrict = parsedReport.byDistrict;

  if (Object.keys(parsedByDistrict).length === 0 && !parsedReport.isWithdrawn && Object.keys(floodSupportFallback.byDistrict).length > 0) {
    parsedByDistrict = floodSupportFallback.byDistrict;
  }

  const isExpired = parsedReport.isExpired;
  const isWithdrawn = parsedReport.isWithdrawn;

  // Overall highest level in report
  let maxReportLevel = 0;
  const affectedMap = {};
  const lastReportAffectedMap = {};
  for (const [dist, info] of Object.entries(parsedByDistrict)) {
    if (info.levelNum > maxReportLevel) maxReportLevel = info.levelNum;
    lastReportAffectedMap[dist] = info.dsDivisions.length > 0 ? info.dsDivisions : ['Reported areas in bulletin'];
    if (!isExpired && !isWithdrawn) {
      affectedMap[dist] = lastReportAffectedMap[dist];
    }
  }

  const pdfFilename = pdfUrl ? pdfUrl.split('/').pop() : parsedReport.pdfFilename;
  const sourceAvailable = Boolean(pdfUrl || pdfBuffer);
  const overallStatus = !sourceAvailable
    ? 'SOURCE_UNAVAILABLE'
    : (isWithdrawn ? 'WITHDRAWN' : (isExpired ? 'EXPIRED' : (maxReportLevel > 0 ? (parsedReport.isUpdated ? 'UPDATED' : 'ACTIVE') : 'NORMAL')));

  const result = {
    sourceAvailable,
    reportTitle,
    pdfUrl,
    pdfFilename,
    pdfBuffer,
    issued: parsedReport.issued,
    validFrom: parsedReport.validFrom,
    validUntil: parsedReport.validUntil,
    bulletinNo: parsedReport.bulletinNo,
    messageId: parsedReport.bulletinNo,
    isExpired,
    isWithdrawn,
    isUpdated: parsedReport.isUpdated,
    overallStatus,
    overallLevelNum: (isExpired || isWithdrawn) ? 0 : maxReportLevel,
    overallLevelKey: (!sourceAvailable || isExpired || isWithdrawn) ? 'safe' : (maxReportLevel > 0 ? `l${maxReportLevel}` : 'safe'),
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

// Get status specifically for one Sri Lanka district (and optionally a specific DS Division)
async function getDistrictLandslideStatus(districtInput, optionsOrForce = false) {
  const opts = typeof optionsOrForce === 'object' && optionsOrForce !== null
    ? optionsOrForce
    : { forceRefresh: Boolean(optionsOrForce) };
  const district = normalizeDistrictName(districtInput);
  const province = DISTRICT_TO_PROVINCE[district] || 'Sri Lanka';
  const report = opts.reportOverride || await getLatestLandslideReport(Boolean(opts.forceRefresh));
  const dsDivision = opts.dsDivision ? String(opts.dsDivision).trim() : null;

  const distEntry = report.byDistrict[district] || null;
  const hasDistrictWarning = Boolean(report.sourceAvailable && !report.isExpired && !report.isWithdrawn && distEntry && distEntry.levelNum > 0);
  const districtLevelNum = hasDistrictWarning ? distEntry.levelNum : 0;
  const dsList = hasDistrictWarning ? (distEntry.dsDivisions || []) : [];

  // Strict DS Division check when dsDivision is specified (never assign district warning blindly to an unlisted DS)
  let levelNum = districtLevelNum;
  let localAffected = hasDistrictWarning;
  if (dsDivision && hasDistrictWarning) {
    if (dsList.length === 0) {
      localAffected = true;
    } else if (isDsDivisionMatch(dsDivision, dsList)) {
      localAffected = true;
      if (distEntry.byLevel) {
        if (isDsDivisionMatch(dsDivision, distEntry.byLevel[3])) levelNum = 3;
        else if (isDsDivisionMatch(dsDivision, distEntry.byLevel[2])) levelNum = 2;
        else if (isDsDivisionMatch(dsDivision, distEntry.byLevel[1])) levelNum = 1;
      }
    } else {
      localAffected = false;
      levelNum = 0;
    }
  }

  const levelKey = levelNum > 0 ? `l${levelNum}` : 'safe';
  const statusState = !report.sourceAvailable
    ? 'SOURCE_UNAVAILABLE'
    : (report.isWithdrawn
      ? 'WITHDRAWN'
      : (report.isExpired
        ? 'EXPIRED'
        : (levelNum > 0
          ? (report.isUpdated ? 'UPDATED' : 'ACTIVE')
          : (districtLevelNum > 0 && dsDivision ? 'ACTIVE_OTHER_DS' : 'NORMAL'))));

  const dsSummaryStr = dsList.join(', ');
  let statusLabel;
  if (!report.sourceAvailable) {
    statusLabel = {
      en: 'Official landslide advisory data cannot be verified right now. Verify with DMC (117).',
      si: 'නිල නායයෑම් නිවේදන දත්ත මේ මොහොතේ තහවුරු කළ නොහැක.',
      ta: 'அதிகாரப்பூர்வ மண்சரிவு எச்சரிக்கை தரவை தற்போது உறுதிப்படுத்த முடியாது.'
    };
  } else if (report.isWithdrawn) {
    statusLabel = {
      en: 'Withdrawn — Official Landslide Warning Withdrawn / Cancelled',
      si: 'නිවේදනය ඉවත් කර ඇත (Withdrawn) — අවලංගු කළ නිල නිවේදනයකි',
      ta: 'நீக்கப்பட்டது (Withdrawn) — அதிகாரப்பூர்வ எச்சரிக்கை திரும்பப் பெறப்பட்டது'
    };
  } else if (report.isExpired) {
    statusLabel = {
      en: 'Expired — Latest Official Bulletin Validity Ended (Verify with DMC 117)',
      si: 'කල් ඉකුත් වී ඇත — අවසන් නිල නිවේදනයේ වලංගු කාලය අවසන් (117 අමතන්න)',
      ta: 'காலாவதியானது — கடைசி அதிகாரப்பூர்வ அறிக்கை முடிந்தது (117-ஐ அழைக்கவும்)'
    };
  } else if (statusState === 'ACTIVE_OTHER_DS') {
    statusLabel = {
      en: `No active warning for ${dsDivision} DS Division (Level ${districtLevelNum} in ${district}: ${dsSummaryStr})`,
      si: `${dsDivision} ප්‍රා.ලේ. කොට්ඨාසයට අනතුරු ඇඟවීමක් නොමැත (${district} මට්ටම ${districtLevelNum}: ${dsSummaryStr})`,
      ta: `${dsDivision} பிரிவிற்கு எச்சரிக்கை இல்லை (${district} நிலை ${districtLevelNum}: ${dsSummaryStr})`
    };
  } else {
    statusLabel = {
      en: levelNum === 3 ? 'Level 3 — Evacuate (Red)' : (levelNum === 2 ? 'Level 2 — Alert (Amber)' : (levelNum === 1 ? 'Level 1 — Watch (Yellow)' : 'Normal — No Active Warning')),
      si: levelNum === 3 ? 'මට්ටම 3 — වහාම ඉවත් වන්න (රතු)' : (levelNum === 2 ? 'මට්ටම 2 — අවධානයෙන් සිටින්න (තැඹිලි)' : (levelNum === 1 ? 'මට්ටම 1 — විමසිලිමත් වන්න (කහ)' : 'සාමාන්‍යයි — සක්‍රීය අනතුරු ඇඟවීමක් නැත')),
      ta: levelNum === 3 ? 'நிலை 3 — உடனடியாக வெளியேறுங்கள் (சிவப்பு)' : (levelNum === 2 ? 'நிலை 2 — எச்சரிக்கை (செம்மஞ்சள்)' : (levelNum === 1 ? 'நிலை 1 — அவதானிப்பு (மஞ்சள்)' : 'இயல்பு — செயலில் எச்சரிக்கை இல்லை'))
    };
  }

  return {
    district,
    province,
    dsDivision,
    localAffected,
    sourceAvailable: report.sourceAvailable,
    isExpired: Boolean(report.isExpired),
    isWithdrawn: Boolean(report.isWithdrawn),
    status: statusState,
    levelNum,
    districtLevelNum,
    levelKey,
    statusLabel,
    dsDivisions: dsList,
    lastReportDivisions: distEntry ? distEntry.dsDivisions : [],
    lastReportLevelNum: distEntry ? distEntry.levelNum : 0,
    issued: report.issued,
    validFrom: report.validFrom,
    validUntil: report.validUntil,
    bulletinNo: report.bulletinNo,
    messageId: report.messageId || report.bulletinNo,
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
  normalizeDsDivisionToken,
  isDsDivisionMatch,
  parseLandslideBulletinText,
  parseWarningsFromPdfText,
  getLatestLandslideReport,
  getDistrictLandslideStatus,
  getRecent24hLandslideSummary
};
