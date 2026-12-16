const fs = require('fs');
const path = require('path');

const TEMPLATE_DIR = path.join(__dirname, 'advisory_template');
const TEMPLATE_HTML = fs.readFileSync(path.join(TEMPLATE_DIR, 'Advisory-safe.dc.html'), 'utf8');

// Extract the base data object once from Advisory-safe.dc.html
const dataMatch = TEMPLATE_HTML.match(/if \(!this\._d\) \{ this\._d = (\{[\s\S]*?\}); \}/);
if (!dataMatch) {
  throw new Error('Could not parse this._d JSON from Advisory-safe.dc.html');
}
const BASE_TEMPLATE_DATA = JSON.parse(dataMatch[1]);

function buildLocalizedLandslideI18n(levelNum, isExpired, sourceAvailable = true) {
  const i18n = JSON.parse(JSON.stringify(BASE_TEMPLATE_DATA.i18n));

  // English
  i18n.en.title = 'Landslide Early Warning · District Layers';
  i18n.en.org = 'National Building Research Organisation (NBRO) · Disaster Management Centre (DMC)';
  i18n.en.dutyMet = 'Issued by';
  i18n.en.source = 'Source: NBRO / DMC Sri Lanka — Bulletin';
  i18n.en.legendAff = 'Districts under Landslide Warning';
  i18n.en.legendNo = !sourceAvailable ? 'Status unverified (Source unavailable)' : (isExpired ? 'Bulletin Expired (Verify with DMC 117)' : 'Normal (No active warning)');
  i18n.en.noteAll = 'All DS divisions in this district are under NBRO landslide advisory.';
  i18n.en.noteSome = '{n} DS division(s) under active NBRO landslide warning.';
  i18n.en.noteNone = !sourceAvailable
    ? 'Official NBRO/DMC source temporarily unavailable. Verify status with DMC (117).'
    : (isExpired
      ? 'Latest official DMC bulletin has expired — verify current conditions with DMC (117).'
      : 'No active landslide warning for this district.');
  if (levelNum === 0) {
    i18n.en.headline = !sourceAvailable
      ? 'SOURCE UNAVAILABLE · VERIFY 117'
      : (isExpired ? 'EXPIRED BULLETIN · VERIFY 117' : 'NORMAL STATUS');
    i18n.en.desc = !sourceAvailable
      ? 'Could not retrieve the latest NBRO/DMC official landslide bulletin right now. Follow official DMC (117) announcements.'
      : (isExpired
        ? 'The latest official NBRO/DMC report validity period has expired. Expiry does not guarantee slope safety during rain.'
        : 'No active NBRO landslide early warnings are in effect across Sri Lanka.');
    i18n.en.matrixResult = !sourceAvailable ? 'Unverified status — call 117 in emergency' : (isExpired ? 'Expired bulletin — check latest update' : 'Low likelihood, normal conditions');
    i18n.en.damage = [
      'No landslide threat currently reported under NBRO thresholds.',
      'Continue normal activities while staying alert during heavy rain.',
      'Keep drainage channels clear near sloped land.'
    ];
  } else if (levelNum === 1) {
    i18n.en.headline = 'LEVEL 1 · WATCH';
    i18n.en.desc = 'Cumulative rainfall has exceeded 75 mm in 24 hours. Be vigilant if rain continues.';
    i18n.en.matrixResult = 'Low-to-medium likelihood, watch slopes';
  } else if (levelNum === 2) {
    i18n.en.headline = 'LEVEL 2 · ALERT';
    i18n.en.desc = 'Rainfall has exceeded 100 mm in 24 hours. Be ready to evacuate if signs of landslide appear.';
    i18n.en.matrixResult = 'Medium-to-high likelihood, prepare to evacuate';
  } else {
    i18n.en.headline = 'LEVEL 3 · EVACUATE';
    i18n.en.desc = 'CRITICAL: Rainfall exceeded 150 mm (or 75 mm/hr). Evacuate high-risk slopes immediately!';
    i18n.en.matrixResult = 'High likelihood, immediate evacuation required';
  }

  // Sinhala
  i18n.si.title = 'නායයෑම් පූර්ව අනතුරු ඇඟවීම · දිස්ත්‍රික්ක ස්ථර';
  i18n.si.org = 'ජාතික ගොඩනැගිලි පර්යේෂණ සංවිධානය (NBRO) · ආපදා කළමනාකරණ මධ්‍යස්ථානය (DMC)';
  i18n.si.dutyMet = 'නිකුත් කළ ආයතනය';
  i18n.si.source = 'මූලාශ්‍රය: NBRO / ආපදා කළමනාකරණ මධ්‍යස්ථානය (DMC) — නිවේදනය';
  i18n.si.legendAff = 'නායයෑම් අනතුරු ඇඟවීම් ඇති දිස්ත්‍රික්ක';
  i18n.si.legendNo = 'සාමාන්‍යයි (අනතුරු ඇඟවීම් නැත)';
  i18n.si.noteAll = 'මෙම දිස්ත්‍රික්කයේ සියලුම ප්‍රාදේශීය ලේකම් කොට්ඨාස සඳහා NBRO නායයෑම් අනතුරු ඇඟවීම බලපැවැත්වේ.';
  i18n.si.noteSome = 'ප්‍රාදේශීය ලේකම් කොට්ඨාස {n} ක නායයෑම් අනතුරු ඇඟවීම ක්‍රියාත්මකයි.';
  i18n.si.noteNone = isExpired
    ? 'දැනට සක්‍රීය අනතුරු ඇඟවීමක් නොමැත (අවසන් නිවේදනය කල් ඉකුත් වී ඇත).'
    : 'මෙම දිස්ත්‍රික්කය සඳහා දැනට නායයෑම් අනතුරු ඇඟවීමක් නොමැත.';
  if (levelNum === 0) {
    i18n.si.headline = !sourceAvailable
      ? 'මූලාශ්‍රය නොමැත · 117 අමතන්න'
      : (isExpired ? 'කල් ඉකුත් වූ නිවේදනය · 117 අමතන්න' : 'සාමාන්‍ය තත්ත්වය');
    i18n.si.desc = !sourceAvailable
      ? 'නිල NBRO/DMC නායයෑම් වාර්තාව මේ මොහොතේ ලබාගත නොහැක. හදිසි තත්ත්වයකදී 117 අමතන්න.'
      : (isExpired
        ? 'අවසන් NBRO/DMC නිවේදනයේ වලංගු කාලය අවසන් වී ඇත. නවතම නිවේදනය නිකුත් වන තෙක් විමසිලිමත් වන්න.'
        : 'දැනට ශ්‍රී ලංකාවේ කිසිදු දිස්ත්‍රික්කයකට NBRO නායයෑම් අනතුරු ඇඟවීමක් නොමැත.');
    i18n.si.matrixResult = !sourceAvailable ? 'තත්ත්වය තහවුරු නැත · 117 අමතන්න' : (isExpired ? 'වලංගු කාලය අවසන් — නව නිවේදන බලන්න' : 'අවදානම අඩුයි · සාමාන්‍ය තත්ත්වය');
    i18n.si.damage = [
      'දැනට NBRO නිල සීමා අනුව නායයෑම් අවදානමක් වාර්තා වී නොමැත.',
      'තද වැසි ඇති වුවහොත් කඳු බෑවුම් පිළිබඳ විමසිලිමත් වන්න.',
      'නිවාස අවට වැසි ජල කාණු අවහිර නොවී පිරිසිදුව තබා ගන්න.'
    ];
  } else if (levelNum === 1) {
    i18n.si.headline = 'මට්ටම 1 · විමසිලිමත් වන්න';
    i18n.si.desc = 'පැය 24 තුළ වර්ෂාපතනය මි.මී. 75 ඉක්මවා ඇත. වැසි තවදුරටත් පැවතුණහොත් විමසිලිමත් වන්න.';
    i18n.si.matrixResult = 'අවදානම් ලක්ෂණ ගැන විමසිලිමත් වන්න';
  } else if (levelNum === 2) {
    i18n.si.headline = 'මට්ටම 2 · අවධානයෙන් සිටින්න';
    i18n.si.desc = 'වර්ෂාපතනය මි.මී. 100 ඉක්මවා ඇත. නායයෑම් ලක්ෂණ දුටුවහොත් ඉවත් වීමට සූදානම් වන්න.';
    i18n.si.matrixResult = 'මධ්‍යම-ඉහළ අවදානමක් · ඉවත් වීමට සූදානම් වන්න';
  } else {
    i18n.si.headline = 'මට්ටම 3 · වහාම ඉවත් වන්න';
    i18n.si.desc = 'අධි අවදානම්! වර්ෂාපතනය මි.මී. 150 ඉක්මවා ඇත. අවදානම් ප්‍රදේශවලින් වහාම ආරක්ෂිත ස්ථාන වෙත ඉවත් වන්න.';
    i18n.si.matrixResult = 'ඉහළ අවදානමක් · වහාම ඉවත් වන්න';
  }

  // Tamil
  i18n.ta.title = 'மண்சரிவு முன்னெச்சரிக்கை · மாவட்ட அடுக்குகள்';
  i18n.ta.org = 'தேசிய கட்டிட ஆராய்ச்சி நிறுவனம் (NBRO) · அனர்த்த முகாமைத்துவ நிலையம் (DMC)';
  i18n.ta.dutyMet = 'வெளியிட்டது';
  i18n.ta.source = 'மூலம்: NBRO / DMC இலங்கை — அறிக்கை';
  i18n.ta.legendAff = 'மண்சரிவு எச்சரிக்கை உள்ள மாவட்டங்கள்';
  i18n.ta.legendNo = 'இயல்பு (எச்சரிக்கை இல்லை)';
  i18n.ta.noteAll = 'இந்த மாவட்டத்தின் அனைத்து DS பிரிவுகளிலும் NBRO மண்சரிவு எச்சரிக்கை நடைமுறையில் உள்ளது.';
  i18n.ta.noteSome = '{n} DS பிரிவுகளில் செயலில் மண்சரிவு எச்சரிக்கை உள்ளது.';
  i18n.ta.noteNone = isExpired
    ? 'தற்போது செயலில் எச்சரிக்கை இல்லை (கடைசி அறிக்கை காலாவதியானது).'
    : 'இந்த மாவட்டத்திற்கு தற்போது மண்சரிவு எச்சரிக்கை இல்லை.';
  if (levelNum === 0) {
    i18n.ta.headline = !sourceAvailable
      ? 'தகவல் மூலம் இல்லை · 117'
      : (isExpired ? 'காலாவதியான அறிக்கை · 117' : 'இயல்பான நிலை');
    i18n.ta.desc = !sourceAvailable
      ? 'தற்போது NBRO/DMC அறிக்கையைப் பெற முடியவில்லை. அவசர நிலைமையில் 117-ஐ அழைக்கவும்.'
      : (isExpired
        ? 'கடைசி NBRO/DMC அறிக்கையின் செல்லுபடியாகும் நேரம் முடிவடைந்துள்ளது. புதிய அறிக்கையைச் சரிபார்க்கவும்.'
        : 'தற்போது இலங்கையில் எங்கும் NBRO மண்சரிவு எச்சரிக்கை இல்லை.');
    i18n.ta.matrixResult = !sourceAvailable ? 'உறுதிப்படுத்த முடியவில்லை' : (isExpired ? 'காலாவதியானது · 117-ஐ அழைக்கவும்' : 'குறைந்த சாத்தியம் · இயல்பான நிலை');
    i18n.ta.damage = [
      'தற்போது NBRO வரம்புகளின் கீழ் மண்சரிவு அபாயம் இல்லை.',
      'கனமழை பெய்தால் சரிவுப் பகுதிகளில் கவனமாக இருக்கவும்.',
      'மழை நீர் வடிகால்களைத் தெளிவாக வைத்திருக்கவும்.'
    ];
  } else if (levelNum === 1) {
    i18n.ta.headline = 'நிலை 1 · அவதானிப்பு';
    i18n.ta.desc = '24 மணி நேரத்தில் 75 மி.மீ மழை பதிவாகியுள்ளது. மழை தொடர்ந்தால் கவனமாக இருக்கவும்.';
    i18n.ta.matrixResult = 'அறிகுறிகளைக் கவனமாகக் கண்காணிக்கவும்';
  } else if (levelNum === 2) {
    i18n.ta.headline = 'நிலை 2 · எச்சரிக்கை';
    i18n.ta.desc = '100 மி.மீ-க்கு மேல் மழை பதிவாகியுள்ளது. மண்சரிவு அறிகுறிகள் தென்பட்டால் வெளியேறத் தயாராக இருங்கள்.';
    i18n.ta.matrixResult = 'வெளியேறத் தயாராக இருங்கள்';
  } else {
    i18n.ta.headline = 'நிலை 3 · வெளியேறுங்கள்';
    i18n.ta.desc = 'மிக ஆபத்து! 150 மி.மீ-க்கு மேல் மழை பதிவாகியுள்ளது. அபாயப் பகுதிகளிலிருந்து உடனடியாக வெளியேறுங்கள்.';
    i18n.ta.matrixResult = 'உடனடியாக வெளியேற வேண்டும்';
  }

  return i18n;
}

// Generate self-contained HTML from Advisory-safe.dc.html + support.js + React with live NBRO/DMC data injected
function generateCustomAdvisoryHTML(status, lang = 'si') {
  const validLang = ['si', 'en', 'ta'].includes(lang) ? lang : 'si';
  const levelKey = status.levelKey || 'safe';
  const levelNum = status.levelNum || 0;
  const selectedDistrict = status.district || 'Ratnapura';

  const matrixCoords = levelNum === 3
    ? { likelihood: 4, impact: 4 }
    : (levelNum === 2
      ? { likelihood: 3, impact: 3 }
      : (levelNum === 1 ? { likelihood: 2, impact: 2 } : { likelihood: 1, impact: 1 }));

  const customData = {
    geo: BASE_TEMPLATE_DATA.geo,
    aff: status.activeAffectedMap || {},
    levels: BASE_TEMPLATE_DATA.levels,
    i18n: buildLocalizedLandslideI18n(levelNum, status.isExpired, status.sourceAvailable !== false),
    b: {
      number: status.bulletinNo || 'NBRO/LEW',
      issued: { y: status.issued.y, m: status.issued.m, d: status.issued.d, time: status.issued.time },
      validFrom: { y: status.validFrom.y, m: status.validFrom.m, d: status.validFrom.d, time: status.validFrom.time },
      validUntil: { y: status.validUntil.y, m: status.validUntil.m, d: status.validUntil.d, time: status.validUntil.time },
      nextUpdate: status.validUntil.time,
      dutyMeteorologist: 'NBRO / DMC',
      phone: '117',
      website: 'www.dmc.gov.lk',
      matrix: matrixCoords,
      districts: status.activeAffectedMap || {}
    },
    matrix: BASE_TEMPLATE_DATA.matrix
  };

  let html = TEMPLATE_HTML;

  // Adjust top-left card height slightly so wrapped Sinhala/Tamil dates never clip "Next update"
  html = html.replace(
    'grid-template-rows:250px 210px 1fr;',
    'grid-template-rows:276px 204px 1fr;'
  );
  html = html.replace(
    '.v{font-size:13.5px;font-weight:700;margin-top:3px;line-height:1.3}',
    '.v{font-size:12.5px;font-weight:700;margin-top:3px;line-height:1.28}'
  );

  // Remove relative external script tags; renderer.js injects them cleanly via page.addScriptTag
  html = html.replace('<script src="./vendor/react.js"></script>', '');
  html = html.replace('<script src="./vendor/react-dom.js"></script>', '');
  html = html.replace('<script src="./support.js"></script>', '');

  // Inject dynamic level & lang into data-props
  html = html.replace(
    /data-props="[^"]*"/,
    () => `data-props="${JSON.stringify({
      level: { editor: 'enum', options: ['safe', 'l1', 'l2', 'l3'], default: levelKey },
      lang: { editor: 'enum', options: ['en', 'si', 'ta'], default: validLang },
      $preview: { width: 1600, height: 900 }
    }).replace(/"/g, '&quot;')}"`
  );

  // Inject live data payload into this._d
  html = html.replace(
    /if \(!this\._d\) \{ this\._d = \{[\s\S]*?\}; \}/,
    () => `if (!this._d) { this._d = ${JSON.stringify(customData)}; }`
  );

  // Inject default selected district & explicit level fallback
  html = html.replace(
    "const sel = this.state.sel || 'Ratnapura';",
    () => `const sel = this.state.sel || ${JSON.stringify(selectedDistrict)};`
  );
  html = html.replace(
    "const L = D.levels[this.props.level || 'safe'] || D.levels.l1;",
    () => `const L = D.levels[this.props.level || ${JSON.stringify(levelKey)}] || D.levels.safe;`
  );

  return html;
}

module.exports = {
  generateCustomAdvisoryHTML
};
