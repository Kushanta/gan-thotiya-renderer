/**
 * Shared hydrological units, canonical normalization, geo-mapping, CSV parsing,
 * and trilingual localization utilities for Gan Thotiya Reservoirs & Tanks.
 */

const CUSEC_TO_CUMEC = 0.028316846592;
const ACFT_TO_MCM = 0.00123348183754752;
const FT_TO_M = 0.3048;

const PROVINCE_DATA = {
  Western: { si: 'බස්නාහිර පළාත', ta: 'மேல் மாகாணம்', districts: ['Colombo', 'Gampaha', 'Kalutara'] },
  Central: { si: 'මධ්‍යම පළාත', ta: 'மத்திய மாகாணம்', districts: ['Kandy', 'Matale', 'Nuwara Eliya'] },
  Southern: { si: 'දකුණු පළාත', ta: 'தென் மாகாணம்', districts: ['Galle', 'Matara', 'Hambantota'] },
  Sabaragamuwa: { si: 'සබරගමුව පළාත', ta: 'சபரகமுவ மாகாணம்', districts: ['Ratnapura', 'Kegalle'] },
  Uva: { si: 'ඌව පළාත', ta: 'ஊவா மாகாணம்', districts: ['Badulla', 'Moneragala'] },
  'North Western': { si: 'වයඹ පළාත', ta: 'வட மேல் மாகாணம்', districts: ['Kurunegala', 'Puttalam'] },
  'North Central': { si: 'උතුරු මැද පළාත', ta: 'வட மத்திய மாகாணம்', districts: ['Anuradhapura', 'Polonnaruwa'] },
  Northern: { si: 'උතුරු පළාත', ta: 'வடக்கு மாகாணம்', districts: ['Jaffna', 'Kilinochchi', 'Mannar', 'Mullaitivu', 'Vavuniya'] },
  Eastern: { si: 'නැගෙනහිර පළාත', ta: 'கிழக்கு மாகாணம்', districts: ['Ampara', 'Batticaloa', 'Trincomalee'] }
};

const DISTRICT_I18N = {
  Colombo: { en: 'Colombo', si: 'කොළඹ', ta: 'கொழும்பு' },
  Gampaha: { en: 'Gampaha', si: 'ගම්පහ', ta: 'கம்பஹா' },
  Kalutara: { en: 'Kalutara', si: 'කළුතර', ta: 'களுத்துறை' },
  Kandy: { en: 'Kandy', si: 'මහනුවර', ta: 'கண்டி' },
  Matale: { en: 'Matale', si: 'මාතලේ', ta: 'மாத்தளை' },
  'Nuwara Eliya': { en: 'Nuwara Eliya', si: 'නුවරඑළිය', ta: 'நுவரெலியா' },
  Galle: { en: 'Galle', si: 'ගාල්ල', ta: 'காலி' },
  Matara: { en: 'Matara', si: 'මාතර', ta: 'மாத்தறை' },
  Hambantota: { en: 'Hambantota', si: 'හම්බන්තොට', ta: 'அம்பாந்தோட்டை' },
  Ratnapura: { en: 'Ratnapura', si: 'රත්නපුර', ta: 'இரத்தினபுரி' },
  Kegalle: { en: 'Kegalle', si: 'කෑගල්ල', ta: 'கேகாலை' },
  Badulla: { en: 'Badulla', si: 'බදුල්ල', ta: 'பதுளை' },
  Moneragala: { en: 'Moneragala', si: 'මොණරාගල', ta: 'மொணராகலை' },
  Kurunegala: { en: 'Kurunegala', si: 'කුරුණෑගල', ta: 'குருணாகல்' },
  Puttalam: { en: 'Puttalam', si: 'පුත්තලම', ta: 'புத்தளம்' },
  Anuradhapura: { en: 'Anuradhapura', si: 'අනුරාධපුර', ta: 'அநுராதபுரம்' },
  Polonnaruwa: { en: 'Polonnaruwa', si: 'පොළොන්නරුව', ta: 'பொலன்னறுவை' },
  Jaffna: { en: 'Jaffna', si: 'යාපනය', ta: 'யாழ்ப்பாணம்' },
  Kilinochchi: { en: 'Kilinochchi', si: 'කිලිනොච්චිය', ta: 'கிளிநொச்சி' },
  Mannar: { en: 'Mannar', si: 'මන්නාරම', ta: 'மன்னார்' },
  Mullaitivu: { en: 'Mullaitivu', si: 'මුලතිව්', ta: 'முல்லைத்தீவு' },
  Vavuniya: { en: 'Vavuniya', si: 'වව්නියාව', ta: 'வவுனியா' },
  Ampara: { en: 'Ampara', si: 'අම්පාර', ta: 'அம்பாறை' },
  Batticaloa: { en: 'Batticaloa', si: 'මඩකලපුව', ta: 'மட்டக்களப்பு' },
  Trincomalee: { en: 'Trincomalee', si: 'ත්‍රිකුණාමලය', ta: 'திருகோணமலை' }
};

const DISTRICT_ALIASES = {
  monaragala: 'Moneragala',
  rathnapura: 'Ratnapura',
  killinochchi: 'Kilinochchi',
  mullaitivu: 'Mullaitivu',
  mulaitivu: 'Mullaitivu',
  nuwaraeliya: 'Nuwara Eliya',
  'nuwara-eliya': 'Nuwara Eliya',
  batticalo: 'Batticaloa',
  baticoloa: 'Batticaloa',
  ampara: 'Ampara',
  polonnaruwa: 'Polonnaruwa',
  puttalam: 'Puttalam',
  puththalam: 'Puttalam',
  trincomalee: 'Trincomalee',
  anuradhapura: 'Anuradhapura',
  kurunegala: 'Kurunegala',
  hambantota: 'Hambantota',
  hambanthota: 'Hambantota',
  badulla: 'Badulla',
  kandy: 'Kandy',
  matale: 'Matale',
  gampaha: 'Gampaha',
  colombo: 'Colombo',
  kalutara: 'Kalutara',
  kaluthara: 'Kalutara',
  galle: 'Galle',
  matara: 'Matara',
  kegalle: 'Kegalle',
  jaffna: 'Jaffna',
  mannar: 'Mannar',
  vavuniya: 'Vavuniya'
};

// Map Irrigation Department Ranges / Divisions to Districts
const RANGE_TO_DISTRICT = {
  ampara: 'Ampara',
  anuradhapura: 'Anuradhapura',
  badulla: 'Badulla',
  batticaloa: 'Batticaloa',
  galle: 'Galle',
  hambantota: 'Hambantota',
  kandy: 'Kandy',
  kurunegala: 'Kurunegala',
  monaragala: 'Moneragala',
  moneragala: 'Moneragala',
  polonnaruwa: 'Polonnaruwa',
  puttalam: 'Puttalam',
  trincomalee: 'Trincomalee',
  vauniya: 'Vavuniya',
  vavuniya: 'Vavuniya',
  kilinochchi: 'Kilinochchi',
  killinochchi: 'Kilinochchi',
  colombo: 'Colombo',
  gampaha: 'Gampaha',
  ratnapura: 'Ratnapura',
  matara: 'Matara',
  mannar: 'Mannar',
  mullaitivu: 'Mullaitivu'
};

const DISTRICT_TO_PROVINCE = {};
for (const [prov, info] of Object.entries(PROVINCE_DATA)) {
  for (const d of info.districts) DISTRICT_TO_PROVINCE[d] = prov;
}

function normalizeDistrict(raw, fallbackRange = '') {
  const candidates = [raw, fallbackRange].filter(Boolean);
  for (const c of candidates) {
    const clean = String(c).trim().toLowerCase().replace(/\s+/g, ' ');
    if (DISTRICT_ALIASES[clean]) return DISTRICT_ALIASES[clean];
    const compact = clean.replace(/\s+/g, '');
    if (DISTRICT_ALIASES[compact]) return DISTRICT_ALIASES[compact];
    if (RANGE_TO_DISTRICT[clean]) return RANGE_TO_DISTRICT[clean];
    for (const d of Object.keys(DISTRICT_I18N)) {
      if (clean === d.toLowerCase() || clean.includes(d.toLowerCase())) return d;
    }
  }
  return null;
}

function getProvinceForDistrict(district) {
  return DISTRICT_TO_PROVINCE[district] || null;
}

function slugifyId(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Canonical reservoir name normalizer to prevent duplicate entries across spelling variants
const CANONICAL_NAME_ALIASES = {
  moussakele: 'maussakelle',
  maussakelle: 'maussakelle',
  maussakele: 'maussakelle',
  castlereagh: 'castlereigh',
  castlereigh: 'castlereigh',
  udawalawa: 'udawalawe',
  udawalawe: 'udawalawe',
  uda_walawe: 'udawalawe',
  uda_walawa: 'udawalawe',
  maduruoya: 'maduru_oya',
  maduru_oya: 'maduru_oya',
  dambuluoya: 'dambulu_oya',
  dambulu_oya: 'dambulu_oya',
  loggaloya: 'loggal_oya',
  loggal_oya: 'loggal_oya',
  hepolaoya: 'heppola_oya',
  heppola_oya: 'heppola_oya',
  kaluganga: 'kalu_ganga_mahaweli',
  kalu_ganga_mahaweli: 'kalu_ganga_mahaweli',
  chandrikawewa: 'chandrika_wewa',
  chandrika_wewa: 'chandrika_wewa',
  pss: 'parakrama_samudra',
  parakrama_samudraya: 'parakrama_samudra',
  parakrama_samudra: 'parakrama_samudra',
  senanayaka_sam: 'senanayake_samudra',
  senanayake_sam: 'senanayake_samudra',
  senanayaka_samudraya: 'senanayake_samudra',
  senanayake_samudraya: 'senanayake_samudra',
  senanayake_samudra: 'senanayake_samudra',
  senanayaka_samudra: 'senanayake_samudra',
  tissawewa: 'tissa_wewa',
  thissa_wewa: 'tissa_wewa',
  tissa_wewa: 'tissa_wewa',
  thuruvila: 'thuruwila',
  thuruwila: 'thuruwila',
  thuruwila_tank: 'thuruwila',
  nuwarawewa: 'nuwara_wewa',
  nuwara_wewa: 'nuwara_wewa',
  nachchaduwa: 'nachchaduwa',
  nachchaduwa_wewa: 'nachchaduwa',
  basawakkulama: 'basawakkulama',
  huruluwewa: 'hurulu_wewa',
  hurulu_wewa: 'hurulu_wewa',
  kalawewa: 'kala_wewa',
  kala_wewa: 'kala_wewa',
  rajanganaya: 'rajanganaya',
  rajangana: 'rajanganaya',
  kanthale: 'kantale',
  kantale: 'kantale',
  tampitiya: 'tempitiya',
  tempitiya: 'tempitiya',
  ranthabe: 'rantambe',
  rantambe: 'rantambe',
  ndk: 'nalanda',
  nalanda: 'nalanda',
  mahakandarawa: 'maha_kanadarawa',
  maha_kanadarawa: 'maha_kanadarawa',
  mahavilachchiya: 'maha_vilachchiya',
  maha_vilachchiya: 'maha_vilachchiya',
  irnamadu: 'iranamadu',
  iranamadu: 'iranamadu',
  kandalama: 'kandalama',
  bowatenna: 'bowatenna',
  moragahakanda: 'moragahakanda',
  victoria: 'victoria',
  randenigala: 'randenigala',
  kotmale: 'kotmale',
  upper_kotmale: 'upper_kotmale',
  polgolla: 'polgolla',
  samanalawewa: 'samanalawewa',
  inginimitiya: 'inginimitiya',
  deduru_oya: 'deduru_oya',
  deduruoya: 'deduru_oya',
  tabbowa: 'tabbowa',
  lunugamwehera: 'lunugamwehera',
  weheragala: 'weheragala',
  muruthawela: 'muruthawela',
  ridiyagama: 'ridiyagama',
  minneriya: 'minneriya',
  kaudulla: 'kaudulla',
  giritale: 'giritale',
  kumbukkan_oya: 'kumbukkan_oya',
  vehersgala: 'weheragala'
};

function canonicalReservoirKey(name) {
  let s = slugifyId(name)
    .replace(/_?(reservoir|tank|dam|wewa|kulam|kulama|scheme)$/, (m, word) => {
      // Preserve distinguishing suffix for common village names only when needed, otherwise normalize
      return word === 'wewa' ? '_wewa' : '';
    });
  s = s.replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (CANONICAL_NAME_ALIASES[s]) return CANONICAL_NAME_ALIASES[s];
  const noWewa = s.replace(/_wewa$/, '');
  if (CANONICAL_NAME_ALIASES[noWewa]) return CANONICAL_NAME_ALIASES[noWewa];
  return s;
}

function parseNum(val) {
  if (val === null || val === undefined) return null;
  const str = String(val).replace(/[,%()\s]/g, '').trim();
  if (!str || str === '-' || /^n\/?a$/i.test(str) || str === '--') return null;
  const n = Number(str);
  return Number.isFinite(n) ? n : null;
}

function round2(n) {
  return n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 100) / 100;
}

function round3(n) {
  return n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 1000) / 1000;
}

function cusecsToCumecs(cusecs) {
  return cusecs === null || !Number.isFinite(cusecs) ? null : round2(cusecs * CUSEC_TO_CUMEC);
}

function cumecsToCusecs(cumecs) {
  return cumecs === null || !Number.isFinite(cumecs) ? null : round2(cumecs / CUSEC_TO_CUMEC);
}

function acftToMcm(acft) {
  return acft === null || !Number.isFinite(acft) ? null : round3(acft * ACFT_TO_MCM);
}

function mcmToAcft(mcm) {
  return mcm === null || !Number.isFinite(mcm) ? null : Math.round(mcm / ACFT_TO_MCM);
}

function ftToMeters(ft) {
  return ft === null || !Number.isFinite(ft) ? null : round2(ft * FT_TO_M);
}

// RFC 4180 compliant CSV parser handling quoted multiline cells and commas
function parseCsvText(csvText) {
  if (!csvText) return [];
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

function sanitizeText(str, maxLen = 500) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

// Compute data freshness status strictly according to source age and expected period
function classifyFreshness({ readingIso, isDailySource = false, sourceAvailable = true, maxAgeHours = 36 }) {
  if (!sourceAvailable || !readingIso) return 'UNAVAILABLE';
  const ts = Date.parse(readingIso);
  if (isNaN(ts)) return isDailySource ? 'OFFICIAL_DAILY' : 'UNAVAILABLE';
  const ageHrs = (Date.now() - ts) / 3600000;
  if (ageHrs > maxAgeHours) return 'STALE';
  return isDailySource ? 'OFFICIAL_DAILY' : 'LIVE';
}

module.exports = {
  CUSEC_TO_CUMEC,
  ACFT_TO_MCM,
  FT_TO_M,
  PROVINCE_DATA,
  DISTRICT_I18N,
  normalizeDistrict,
  getProvinceForDistrict,
  slugifyId,
  canonicalReservoirKey,
  parseNum,
  round2,
  round3,
  cusecsToCumecs,
  cumecsToCusecs,
  acftToMcm,
  mcmToAcft,
  ftToMeters,
  parseCsvText,
  sanitizeText,
  classifyFreshness
};
