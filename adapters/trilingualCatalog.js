/**
 * Official Trilingual Names, Categories, and Managing Authorities for Sri Lankan Reservoirs.
 */

const CATEGORY_LABELS = {
  major: { en: 'Major Reservoir', si: 'මහා පරිමාණ ජලාශය', ta: 'பாரிய நீர்த்தேக்கம்' },
  medium: { en: 'Medium Reservoir', si: 'මධ්‍යම පරිමාණ ජලාශය', ta: 'நடுத்தர நீர்த்தேக்கம்' },
  mahaweli: { en: 'Mahaweli Reservoir', si: 'මහවැලි ජලාශය', ta: 'மகாவலி நீர்த்தேக்கம்' },
  hydropower: { en: 'Hydropower Reservoir', si: 'ජලවිදුලි ජලාශය', ta: 'நீர்மின் நீர்த்தேக்கம்' },
  minor: { en: 'Minor Irrigation Reservoir', si: 'සුළු වාරිමාර්ග ජලාශය', ta: 'சிறு நீர்ப்பாசனக் குளம்' },
  village: { en: 'Village Tank', si: 'ග්‍රාමීය වැව', ta: 'கிராமியக் குளம்' },
  cascade: { en: 'Tank Cascade System', si: 'එල්ලංගා වැව් පද්ධතිය', ta: 'குளத் தொடர் அமைப்பு' }
};

// Known canonical reservoir overrides (Sinhala, Tamil, Authority, Category, Basin, District, Coords)
const RESERVOIR_I18N_CATALOG = {
  victoria: {
    en: 'Victoria Reservoir', si: 'වික්ටෝරියා ජලාශය', ta: 'விக்டோரியா நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Mahaweli Ganga', district: 'Kandy',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.2414, lng: 80.7847
  },
  randenigala: {
    en: 'Randenigala Reservoir', si: 'රන්දෙණිගල ජලාශය', ta: 'ரந்தெனிகல நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Mahaweli Ganga', district: 'Kandy',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.2064, lng: 80.9228
  },
  rantambe: {
    en: 'Rantambe Reservoir', si: 'රන්ටැඹේ ජලාශය', ta: 'ரந்தம்பே நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Mahaweli Ganga', district: 'Kandy',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.2008, lng: 80.9508
  },
  kotmale: {
    en: 'Kotmale Reservoir', si: 'කොත්මලේ ජලාශය', ta: 'கொத்மலை நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Mahaweli Ganga', district: 'Nuwara Eliya',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.0628, lng: 80.5978
  },
  upper_kotmale: {
    en: 'Upper Kotmale Reservoir', si: 'ඉහළ කොත්මලේ ජලාශය', ta: 'மேல் கொத்மலை நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Mahaweli Ganga', district: 'Nuwara Eliya',
    authority: 'Mahaweli Authority of Sri Lanka (MASL) / CEB', lat: 6.9497, lng: 80.6636
  },
  polgolla: {
    en: 'Polgolla Barrage', si: 'පොල්ගොල්ල ජලාශය', ta: 'பொல்கொல்ல நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga', district: 'Kandy',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.3219, lng: 80.6442
  },
  castlereigh: {
    en: 'Castlereagh Reservoir', si: 'කාසල්රි ජලාශය', ta: 'காசல்ரீ நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Kelani Ganga', district: 'Nuwara Eliya',
    authority: 'Ceylon Electricity Board / MASL WMS', lat: 6.8672, lng: 80.5681
  },
  maussakelle: {
    en: 'Maussakelle Reservoir', si: 'මාවුස්සාකැලේ ජලාශය', ta: 'மவுசாகெலே நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Kelani Ganga', district: 'Nuwara Eliya',
    authority: 'Ceylon Electricity Board / MASL WMS', lat: 6.8436, lng: 80.5514
  },
  samanalawewa: {
    en: 'Samanalawewa Reservoir', si: 'සමනලවැව ජලාශය', ta: 'சமநலவெவ நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Walawe Ganga', district: 'Ratnapura',
    authority: 'Ceylon Electricity Board / MASL WMS', lat: 6.6789, lng: 80.7994
  },
  bowatenna: {
    en: 'Bowatenna Reservoir', si: 'බෝවතැන්න ජලාශය', ta: 'போவதென்ன நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga (Amban Ganga)', district: 'Matale',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.6644, lng: 80.6656
  },
  moragahakanda: {
    en: 'Moragahakanda Reservoir', si: 'මොරගහකන්ද ජලාශය', ta: 'மொரகஹகந்த நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Amban Ganga (Mahaweli)', district: 'Matale',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.7014, lng: 80.7717
  },
  kalu_ganga_mahaweli: {
    en: 'Kalu Ganga Reservoir (Mahaweli)', si: 'කළු ගඟ ජලාශය (මහවැලි)', ta: 'களு கங்கை நீர்த்தேக்கம் (மகாவலி)',
    category: 'mahaweli', basin: 'Kalu Ganga (Amban Sub-Basin)', district: 'Matale',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.6242, lng: 80.8406
  },
  udawalawe: {
    en: 'Udawalawe Reservoir', si: 'උඩවලව ජලාශය', ta: 'உடவளவை நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Walawe Ganga', district: 'Ratnapura',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 6.4392, lng: 80.8442
  },
  maduru_oya: {
    en: 'Maduru Oya Reservoir', si: 'මාදුරු ඔය ජලාශය', ta: 'மதுரு ஓயா நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Maduru Oya', district: 'Polonnaruwa',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.6489, lng: 81.2131
  },
  chandrika_wewa: {
    en: 'Chandrika Wewa', si: 'චන්ද්‍රිකා වැව', ta: 'சந்திரிகா வெவ',
    category: 'mahaweli', basin: 'Walawe Ganga', district: 'Ratnapura',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 6.3228, lng: 80.8586
  },
  ulhitiya: {
    en: 'Ulhitiya Reservoir', si: 'උල්හිටිය ජලාශය', ta: 'உல்ஹிட்டிய நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga', district: 'Badulla',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.4567, lng: 81.0442
  },
  dambulu_oya: {
    en: 'Dambulu Oya Reservoir', si: 'දඹුලු ඔය ජලාශය', ta: 'தம்புள்ளை ஓயா நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Kala Oya', district: 'Matale',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.8939, lng: 80.6194
  },
  kandalama: {
    en: 'Kandalama Reservoir', si: 'කණ්ඩලම ජලාශය', ta: 'கந்தளமை நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Kala Oya', district: 'Matale',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.8919, lng: 80.7069
  },
  kala_wewa: {
    en: 'Kala Wewa', si: 'කලා වැව', ta: 'கலாவெவ',
    category: 'mahaweli', basin: 'Kala Oya', district: 'Anuradhapura',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 8.0189, lng: 80.5256
  },
  nalanda: {
    en: 'Nalanda Reservoir (NDK)', si: 'නාලන්දා ජලාශය', ta: 'நாளந்தா நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga', district: 'Matale',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.6744, lng: 80.6403
  },
  dayaraba: {
    en: 'Dayaraba Reservoir (Uma Oya)', si: 'ඩයරබා ජලාශය (උමා ඔය)', ta: 'தயரபா நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Uma Oya (Mahaweli)', district: 'Badulla',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 6.8906, lng: 80.9317
  },
  puhulpola: {
    en: 'Puhulpola Reservoir (Uma Oya)', si: 'පුහුල්පොල ජලාශය', ta: 'புஹுல்போல நீர்த்தேக்கம்',
    category: 'hydropower', basin: 'Uma Oya (Mahaweli)', district: 'Badulla',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 6.9158, lng: 80.9161
  },
  loggal_oya: {
    en: 'Loggal Oya Reservoir', si: 'ලොග්ගල් ඔය ජලාශය', ta: 'லொக்கல் ஓயா நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga', district: 'Badulla',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.2131, lng: 81.0319
  },
  heppola_oya: {
    en: 'Heppola Oya Reservoir', si: 'හෙප්පොල ඔය ජලාශය', ta: 'ஹெப்போல ஓயா நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga', district: 'Badulla',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.2836, lng: 81.0339
  },
  diyabana: {
    en: 'Diyabana Reservoir', si: 'දියබාන ජලාශය', ta: 'தியபான நீர்த்தேக்கம்',
    category: 'mahaweli', basin: 'Mahaweli Ganga', district: 'Badulla',
    authority: 'Mahaweli Authority of Sri Lanka (MASL)', lat: 7.365, lng: 81.045
  },
  senanayake_samudra: {
    en: 'Senanayake Samudraya', si: 'සේනානායක සමුද්‍රය', ta: 'சேனாநாயக்க சமுத்திரம்',
    category: 'major', basin: 'Gal Oya', district: 'Ampara',
    authority: 'Department of Irrigation', lat: 7.2136, lng: 81.5314
  },
  parakrama_samudra: {
    en: 'Parakrama Samudraya', si: 'පරාක්‍රම සමුද්‍රය', ta: 'பராக்கிரம சமுத்திரம்',
    category: 'major', basin: 'Mahaweli Ganga', district: 'Polonnaruwa',
    authority: 'Department of Irrigation', lat: 7.9178, lng: 80.9856
  },
  minneriya: {
    en: 'Minneriya Tank', si: 'මින්නේරිය වැව', ta: 'மின்னேரியா குளம்',
    category: 'major', basin: 'Mahaweli Ganga', district: 'Polonnaruwa',
    authority: 'Department of Irrigation', lat: 8.0375, lng: 80.8964
  },
  kaudulla: {
    en: 'Kaudulla Tank', si: 'කවුඩුල්ල වැව', ta: 'கவுடுல்ல குளம்',
    category: 'major', basin: 'Kaudulla Oya', district: 'Polonnaruwa',
    authority: 'Department of Irrigation', lat: 8.1517, lng: 80.9231
  },
  giritale: {
    en: 'Giritale Tank', si: 'ගිරිතලේ වැව', ta: 'கிரித்தலே குளம்',
    category: 'major', basin: 'Mahaweli Ganga', district: 'Polonnaruwa',
    authority: 'Department of Irrigation', lat: 7.9978, lng: 80.9219
  },
  kantale: {
    en: 'Kantale Tank', si: 'කන්තලේ වැව', ta: 'கந்தளாய் குளம்',
    category: 'major', basin: 'Mahaweli / Kantale', district: 'Trincomalee',
    authority: 'Department of Irrigation', lat: 8.3689, lng: 80.9767
  },
  rajanganaya: {
    en: 'Rajanganaya Reservoir', si: 'රාජාංගනය ජලාශය', ta: 'இராஜாங்கனை நீர்த்தேக்கம்',
    category: 'major', basin: 'Kala Oya', district: 'Anuradhapura',
    authority: 'Department of Irrigation', lat: 8.1464, lng: 80.2267
  },
  nachchaduwa: {
    en: 'Nachchaduwa Tank', si: 'නාච්චාදූව වැව', ta: 'நாச்சாதூவ குளம்',
    category: 'major', basin: 'Malwathu Oya', district: 'Anuradhapura',
    authority: 'Department of Irrigation', lat: 8.2506, lng: 80.4714
  },
  nuwara_wewa: {
    en: 'Nuwara Wewa', si: 'නුවර වැව', ta: 'நுவர வெவ',
    category: 'major', basin: 'Malwathu Oya', district: 'Anuradhapura',
    authority: 'Department of Irrigation', lat: 8.3389, lng: 80.4281
  },
  tissa_wewa: {
    en: 'Tissa Wewa (Anuradhapura)', si: 'තිසා වැව', ta: 'திஸ்ஸ வெவ',
    category: 'medium', basin: 'Malwathu Oya', district: 'Anuradhapura',
    authority: 'Department of Irrigation', lat: 8.3348, lng: 80.3794
  },
  hurulu_wewa: {
    en: 'Hurulu Wewa', si: 'හුරුළු වැව', ta: 'ஹுருளு வெவ',
    category: 'major', basin: 'Yan Oya', district: 'Anuradhapura',
    authority: 'Department of Irrigation', lat: 8.2119, lng: 80.7136
  },
  deduru_oya: {
    en: 'Deduru Oya Reservoir', si: 'දැදුරු ඔය ජලාශය', ta: 'தெதுறு ஓயா நீர்த்தேக்கம்',
    category: 'major', basin: 'Deduru Oya', district: 'Kurunegala',
    authority: 'Department of Irrigation', lat: 7.7214, lng: 80.2814
  },
  inginimitiya: {
    en: 'Inginimitiya Reservoir', si: 'ඉඟිනිමිටිය ජලාශය', ta: 'இங்கினிமிட்டிய நீர்த்தேக்கம்',
    category: 'major', basin: 'Mi Oya', district: 'Puttalam',
    authority: 'Department of Irrigation', lat: 7.9358, lng: 80.1456
  },
  tabbowa: {
    en: 'Tabbowa Tank', si: 'තබ්බෝව වැව', ta: 'தப்போவா குளம்',
    category: 'major', basin: 'Mi Oya', district: 'Puttalam',
    authority: 'Department of Irrigation', lat: 8.0758, lng: 79.9481
  },
  lunugamwehera: {
    en: 'Lunugamvehera Reservoir', si: 'ලුණුගම්වෙහෙර ජලාශය', ta: 'லுணுகம்வெஹெர நீர்த்தேக்கம்',
    category: 'major', basin: 'Kirindi Oya', district: 'Hambantota',
    authority: 'Department of Irrigation', lat: 6.3578, lng: 81.2019
  },
  ridiyagama: {
    en: 'Ridiyagama Tank', si: 'රිදියගම වැව', ta: 'ரிதியகம குளம்',
    category: 'major', basin: 'Walawe Ganga', district: 'Hambantota',
    authority: 'Department of Irrigation', lat: 6.2181, lng: 80.9964
  },
  iranamadu: {
    en: 'Iranamadu Tank', si: 'ඉරණමඩු වැව', ta: 'இரணைமடுக் குளம்',
    category: 'major', basin: 'Kanagarayan Aru', district: 'Kilinochchi',
    authority: 'Department of Irrigation', lat: 9.3094, lng: 80.4369
  },
  rambakan_oya: {
    en: 'Rambakan Oya Reservoir', si: 'රඹකැන් ඔය ජලාශය', ta: 'ரம்பக்கன் ஓயா நீர்த்தேக்கம்',
    category: 'major', basin: 'Maha Oya (East)', district: 'Ampara',
    authority: 'Department of Irrigation', lat: 7.5214, lng: 81.3686
  }
};

module.exports = {
  CATEGORY_LABELS,
  RESERVOIR_I18N_CATALOG
};
