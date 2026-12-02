import json

with open(r'C:\Users\vidu2\.gemini\antigravity\scratch\ratnapura_live.json', 'r', encoding='utf-8') as f:
    d = json.load(f)

res = d.get('results', {})
basin_rivers = res.get('basinRiverDevices', {})

# Accurate coordinates, administrative districts & provinces for all 61 RiverNet stations
coords_map = {
    # Ratnapura (Kalu Ganga Basin)
    "1kp1hhh7zbu": {"lat": 6.6215, "lng": 80.5455, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": True},   # Denawaka Ganga (Pelmadulla)
    "2bq292rf6uz": {"lat": 6.6828, "lng": 80.3992, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": False},  # Kalu Ganga (Ratnapura)
    "2q6uiwmovjcw": {"lat": 6.6316, "lng": 80.3656, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": True},  # Niriella Ganga (Elapatha)
    "5asknpp28bs": {"lat": 6.5440, "lng": 80.4020, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": True},   # Kukule Ganga (Kalawana)
    "5f4al4atv8ws": {"lat": 6.5817, "lng": 80.5736, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": True},  # Wey Ganga (Kahawaththa)
    "6nb2troqa5c0": {"lat": 6.6492, "lng": 80.2979, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": True},  # Galathura Oya (Ayagama / Pallekada)
    "76k6cqo0ipwk": {"lat": 6.7987, "lng": 80.3684, "district": "Ratnapura", "province": "Sabaragamuwa", "tributary": True},  # Kuru Ganga (Kuruvita)

    # Kelaniya
    "m1wy7g3guyo": {"lat": 6.9427, "lng": 80.0831, "district": "Gampaha", "province": "Western", "tributary": False},
    "693ymeaky0ow": {"lat": 6.9634, "lng": 80.1256, "district": "Gampaha", "province": "Western", "tributary": False},

    # Gampaha
    "2ul37w3w6zy8": {"lat": 7.0864, "lng": 80.0075, "district": "Gampaha", "province": "Western", "tributary": True},
    "17mccyydrhus": {"lat": 6.9933, "lng": 79.8912, "district": "Gampaha", "province": "Western", "tributary": True},

    # Andella Oya (Ampara / Batticaloa)
    "27nlhe05n2m8": {"lat": 7.4649, "lng": 81.5959, "district": "Ampara", "province": "Eastern", "tributary": False},      # Navakiri Tank
    "q9noz41qfio":  {"lat": 7.4920, "lng": 81.6520, "district": "Batticaloa", "province": "Eastern", "tributary": True},   # Maalayarkattu Bridge
    "64crg0rih544": {"lat": 7.4450, "lng": 81.5150, "district": "Ampara", "province": "Eastern", "tributary": True},       # Rajagalathenna Bridge
    "70lg29s65f0o": {"lat": 7.5150, "lng": 81.7750, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Kallaru Lagoon

    # Maduru Oya (Batticaloa / Polonnaruwa border)
    "62ltbd3wueos": {"lat": 7.9636, "lng": 81.3872, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Punani Anicut
    "5fiuhs4nj74s": {"lat": 7.9000, "lng": 81.2833, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Vadamunai Bridge
    "3s4d6vws8mww": {"lat": 7.8250, "lng": 81.2650, "district": "Batticaloa", "province": "Eastern", "tributary": True},   # Pulipanchakal Bridge

    # Magalawattuwan Oya (Batticaloa)
    "5xk3xuphh6c":  {"lat": 7.6067, "lng": 81.5387, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Unnichchai Tank
    "73higlche8co": {"lat": 7.6650, "lng": 81.6150, "district": "Batticaloa", "province": "Eastern", "tributary": True},   # Mullamunai Bridge
    "5efvurfjjz8k": {"lat": 7.7100, "lng": 81.7000, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Kallady Lagoon

    # Mundeni Aru (Batticaloa / Ampara)
    "7lbmw7cxt8so": {"lat": 7.6100, "lng": 81.4600, "district": "Batticaloa", "province": "Eastern", "tributary": True},   # Lavanai Aru Bridge
    "39j7dqwvfwqo": {"lat": 7.5900, "lng": 81.4100, "district": "Ampara", "province": "Eastern", "tributary": True},       # Galodaya Bridge
    "rs73sla93og":  {"lat": 7.6450, "lng": 81.4789, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Rugam Tank
    "2o642o3nyhk":  {"lat": 7.7350, "lng": 81.5550, "district": "Batticaloa", "province": "Eastern", "tributary": False},  # Mawadiodai Anicut

    # Nilwala (Matara / Hambantota)
    "3pwu4tc3qk2s": {"lat": 6.1452, "lng": 80.4148, "district": "Matara", "province": "Southern", "tributary": False},     # Bangama Bridge
    "1j5z9k1s0f0g": {"lat": 6.0718, "lng": 80.5482, "district": "Matara", "province": "Southern", "tributary": False},     # Polothugama Bridge
    "4tfs2kfjrpc0": {"lat": 6.1760, "lng": 80.4712, "district": "Matara", "province": "Southern", "tributary": True},      # Hulandawa Bridge
    "i37lz6443qg":  {"lat": 6.2102, "lng": 80.6329, "district": "Hambantota", "province": "Southern", "tributary": True},  # Kirama Tank Warapitiya
    "6rxlmp8lutwc": {"lat": 6.1917, "lng": 80.6430, "district": "Hambantota", "province": "Southern", "tributary": True},  # Kekiriobada Reservoir

    # Gal Oya (Ampara)
    "2tb2fa5jupmo": {"lat": 7.2333, "lng": 81.5667, "district": "Ampara", "province": "Eastern", "tributary": False},      # Wawinna Bridge
    "5cfzv6bus5s8": {"lat": 7.2950, "lng": 81.6950, "district": "Ampara", "province": "Eastern", "tributary": False},      # Gal Oya Bridge
    "4lr2qrunqdk4": {"lat": 7.2600, "lng": 81.7450, "district": "Ampara", "province": "Eastern", "tributary": True},       # Waripathanchena Bridge

    # Yan Oya (Anuradhapura / Trincomalee)
    "1ftm7vz3oyxw": {"lat": 8.4200, "lng": 80.8700, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Sellige Oya
    "5sdawm2eys8w": {"lat": 8.3150, "lng": 80.7900, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Inginimitiya Spill (Yan Oya)
    "yb7lsez1640":  {"lat": 8.3500, "lng": 80.7800, "district": "Anuradhapura", "province": "North Central", "tributary": False}, # Ellepothana Anicut
    "44xbq20gmb6s": {"lat": 8.0330, "lng": 80.7500, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Habarana Wewa - Spill Canal
    "4708j8ynvpk4": {"lat": 8.2160, "lng": 80.7160, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Hurulu Wewa Spill Canal
    "g439qrwbsog":  {"lat": 8.2950, "lng": 80.7550, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Ilukwewa Anicut

    # Malwathu Oya (Anuradhapura / Vavuniya / Mannar)
    "tdys76ez7n4":  {"lat": 8.8663, "lng": 80.0397, "district": "Mannar", "province": "Northern", "tributary": True},          # Giant's Tank Inlet Channel
    "28e918n0eqf4": {"lat": 8.3800, "lng": 80.3200, "district": "Anuradhapura", "province": "North Central", "tributary": False}, # Galgumuwa
    "66ismfi8w084": {"lat": 8.4100, "lng": 80.4200, "district": "Anuradhapura", "province": "North Central", "tributary": False}, # Medawala - Siyabaladamana Bridge
    "543z5hkkfb40": {"lat": 8.3600, "lng": 80.3900, "district": "Anuradhapura", "province": "North Central", "tributary": False}, # German Bridge
    "4ffolqpqp7uo": {"lat": 8.7666, "lng": 79.9833, "district": "Mannar", "province": "Northern", "tributary": True},          # Akathimurippu Inlet Canal
    "6d4vd2rhml0c": {"lat": 8.4900, "lng": 80.2600, "district": "Anuradhapura", "province": "North Central", "tributary": False}, # Sinhakanuwa Bridge
    "5bxvn1zzqm0w": {"lat": 8.3550, "lng": 80.4750, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Eruwewa Spill Cannel
    "2hvcljqmwl2c": {"lat": 8.4523, "lng": 80.5048, "district": "Anuradhapura", "province": "North Central", "tributary": True},  # Weli Oya Junction, Rambewa
    "3cy11nem68ys": {"lat": 8.6900, "lng": 80.4950, "district": "Vavuniya", "province": "Northern", "tributary": True},        # Boo Oya Bridge, Poonawa
    "fx3y8o667co":  {"lat": 8.7450, "lng": 80.2850, "district": "Vavuniya", "province": "Northern", "tributary": False},       # Malwathu Oya Bridge - Veappankulam
    "1gklguljyqck": {"lat": 8.5850, "lng": 79.9550, "district": "Mannar", "province": "Northern", "tributary": True},          # Kallaru Bridge - Marichukatti

    # Mi Oya (Puttalam / Kurunegala)
    "65w743281ukg": {"lat": 7.9440, "lng": 80.1310, "district": "Puttalam", "province": "North Western", "tributary": True},   # Inginimitiya Deduru RB Canal
    "5jkxrru3evc4": {"lat": 8.1050, "lng": 80.0130, "district": "Puttalam", "province": "North Western", "tributary": False},  # Pahariya
    "5wpq0tpv14ow": {"lat": 8.1800, "lng": 79.8800, "district": "Puttalam", "province": "North Western", "tributary": False},  # Wanathawilluwa Mannar Bridge
    "5qp65kzxgpc8": {"lat": 8.0350, "lng": 79.8250, "district": "Puttalam", "province": "North Western", "tributary": False},  # Puttalam Lagoon
    "4p2fzl62po6c": {"lat": 8.0550, "lng": 79.8750, "district": "Puttalam", "province": "North Western", "tributary": False},  # Puttalam - Anuradhapura Road Mie-Oya Bridge

    # Badulu Oya (Badulla)
    "5z10uc2ex58o": {"lat": 6.9680, "lng": 81.0420, "district": "Badulla", "province": "Uva", "tributary": True},             # Hali-Ela Bridge

    # Mahakarachchi (Batticaloa)
    "c564rtzyyko":  {"lat": 8.1371, "lng": 81.3262, "district": "Batticaloa", "province": "Eastern", "tributary": False},      # Kaddumurivu

    # Deduru Oya (Kurunegala / Puttalam)
    "3v3j8whpigsg": {"lat": 7.8020, "lng": 80.2870, "district": "Kurunegala", "province": "North Western", "tributary": False}, # Ridibendiella Bridge
    "6p9gxoy9vww8": {"lat": 7.5700, "lng": 80.0500, "district": "Kurunegala", "province": "North Western", "tributary": True},  # Sengaloya Anicut Bridge
    "3qptc8vf0fgg": {"lat": 7.5810, "lng": 79.8820, "district": "Puttalam", "province": "North Western", "tributary": False},   # Deduru Oya Bridge

    # Mahaweli River (Kandy)
    "1914pvgcfeqs": {"lat": 7.2608, "lng": 80.5964, "district": "Kandy", "province": "Central", "tributary": False},           # Mahaweli River Peradeniya
}

basin_i18n = {
    "ratnapura": {"en": "Kalu Ganga Basin", "si": "කළු ගං ද්‍රෝණිය", "ta": "களு கங்கை படுகை"},
    "kelaniya": {"en": "Kelani Ganga Basin", "si": "කැලණි ගං ද්‍රෝණිය", "ta": "களனி கங்கை படுகை"},
    "gampaha": {"en": "Gampaha / Attanagalu Basin", "si": "ගම්පහ කලාපය", "ta": "கம்பஹா பிராந்தியம்"},
    "andella_oya": {"en": "Andella Oya Basin", "si": "අන්දෙල්ල ඔය ද්‍රෝණිය", "ta": "அந்தெல்ல ஓயா படுகை"},
    "maduru_oya": {"en": "Maduru Oya Basin", "si": "මාදුරු ඔය ද්‍රෝණිය", "ta": "மதுரு ஓயா படுகை"},
    "magalawattuwan_oya": {"en": "Magalawattuwan Oya Basin", "si": "මඩකලපුව ද්‍රෝණිය", "ta": "மட்டக்களப்பு படுகை"},
    "mundeni_aru": {"en": "Mundeni Aru Basin", "si": "මුන්දෙනි ආරු ද්‍රෝණිය", "ta": "முந்தெனி ஆறு படுகை"},
    "nilwala": {"en": "Nilwala Ganga Basin", "si": "නිල්වලා ගං ද්‍රෝණිය", "ta": "நில்வலா கங்கை படுகை"},
    "galoya": {"en": "Gal Oya Basin", "si": "ගල්ඔය ද්‍රෝණිය", "ta": "கல்ஓயா படுகை"},
    "yan_oya": {"en": "Yan Oya Basin", "si": "යාන් ඔය ද්‍රෝණිය", "ta": "யான் ஓயா படுகை"},
    "malwathu_oya": {"en": "Malwathu Oya Basin", "si": "මල්වතු ඔය ද්‍රෝණිය", "ta": "மல்வத்து ஓயா படுகை"},
    "mi_oya": {"en": "Mi Oya Basin", "si": "මී ඔය ද්‍රෝණිය", "ta": "மீ ஓயா படுகை"},
    "badulu_oya": {"en": "Badulu Oya Basin", "si": "බදුලු ඔය ද්‍රෝණිය", "ta": "பதுளை ஓயா படுகை"},
    "mahakarachchi": {"en": "Mahakarachchi Basin", "si": "මහකරච්චි ද්‍රෝණිය", "ta": "மகாகரச்சி படுகை"},
    "deduru_oya": {"en": "Deduru Oya Basin", "si": "දැදුරු ඔය ද්‍රෝණිය", "ta": "தெதுரு ஓயா படுகை"},
    "mahaweli_river": {"en": "Mahaweli Ganga Basin", "si": "මහවැලි ගං ද්‍රෝණිය", "ta": "மகாவலி கங்கை படுகை"},
}

tr_names = {
    "Galathura Oya (Ayagama)": {
        "en": "Galatura Oya — Ayagama Station, Sri Lanka",
        "si": "ගලතුර ඔය — අයගම මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "கலதுர ஓயா — அயகம நிலையம், இலங்கை",
        "river_en": "Galatura Oya", "river_si": "ගලතුර ඔය", "river_ta": "கலதுர ஓயா",
        "station_en": "Ayagama Station", "station_si": "අයගම මධ්‍යස්ථානය", "station_ta": "அயகம நிலையம்"
    },
    "Kalu Ganga (Ratnapura)": {
        "en": "Kalu Ganga — Ratnapura Station, Sri Lanka",
        "si": "කළු ගඟ — රත්නපුර මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "களு கங்கை — இரத்தினபுரி நிலையம், இலங்கை",
        "river_en": "Kalu Ganga", "river_si": "කළු ගඟ", "river_ta": "களு கங்கை",
        "station_en": "Ratnapura Station", "station_si": "රත්නපුර මධ්‍යස්ථානය", "station_ta": "இரத்தினபுரி நிலையம்"
    },
    "Kukule Ganga (Kalawana)": {
        "en": "Kukule Ganga — Kalawana Station, Sri Lanka",
        "si": "කුකුළේ ගඟ — කලවාන මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "குகுலே கங்கை — கலவான நிலையம், இலங்கை",
        "river_en": "Kukule Ganga", "river_si": "කුකුළේ ගඟ", "river_ta": "குகுலே கங்கை",
        "station_en": "Kalawana Station", "station_si": "කලවාන මධ්‍යස්ථානය", "station_ta": "கலவான நிலையம்"
    },
    "Kuru Ganga (Kuruvita)": {
        "en": "Kuru Ganga — Kuruwita Station, Sri Lanka",
        "si": "කුරු ගඟ — කුරුවිට මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "குரு கங்கை — குருவிட்ட நிலையம், இலங்கை",
        "river_en": "Kuru Ganga", "river_si": "කුරු ගඟ", "river_ta": "குரு கங்கை",
        "station_en": "Kuruwita Station", "station_si": "කුරුවිට මධ්‍යස්ථානය", "station_ta": "குருவிட்ட நிலையம்"
    },
    "Denawaka Ganga (Pelmadulla)": {
        "en": "Denawaka Ganga — Pelmadulla Station, Sri Lanka",
        "si": "දෙනවක ගඟ — පැල්මඩුල්ල මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "தெனவக கங்கை — பெல்மடுல்ல நிலையம், இலங்கை",
        "river_en": "Denawaka Ganga", "river_si": "දෙනවක ගඟ", "river_ta": "தெனவக கங்கை",
        "station_en": "Pelmadulla Station", "station_si": "පැල්මඩුල්ල මධ්‍යස්ථානය", "station_ta": "பெல்மடுல்ல நிலையம்"
    },
    "Wey Ganga (Kahawaththa)": {
        "en": "Wee Ganga — Kahawatta Station, Sri Lanka",
        "si": "වී ගඟ — කහවත්ත මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "வீ கங்கை — கஹவத்த நிலையம், இலங்கை",
        "river_en": "Wee Ganga", "river_si": "වී ගඟ", "river_ta": "வீ கங்கை",
        "station_en": "Kahawatta Station", "station_si": "කහවත්ත මධ්‍යස්ථානය", "station_ta": "கஹவத்த நிலையம்"
    },
    "Niriella Ganga (Elapatha)": {
        "en": "Niriella Ganga — Elapatha Station, Sri Lanka",
        "si": "නිරිඇල්ල ගඟ — ඇලපාත මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "நிரியெல்ல கங்கை — எலபாத நிலையம், இலங்கை",
        "river_en": "Niriella Ganga", "river_si": "නිරිඇල්ල ගඟ", "river_ta": "நிரியெல்ல கங்கை",
        "station_en": "Elapatha Station", "station_si": "ඇලපාත මධ්‍යස්ථානය", "station_ta": "எலபாத நிலையம்"
    },
    "Kelani Ganga Level at Mapitigama": {
        "en": "Kelani Ganga — Mapitigama Station, Sri Lanka",
        "si": "කැලණි ගඟ — මාපිටිගම මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "களனி கங்கை — மாபிடிகம நிலையம், இலங்கை",
        "river_en": "Kelani Ganga", "river_si": "කැලණි ගඟ", "river_ta": "களனி கங்கை",
        "station_en": "Mapitigama Station", "station_si": "මාපිටිගම මධ්‍යස්ථානය", "station_ta": "மாபிடிகம நிலையம்"
    },
    "Kelani Ganga Level at Pugoda": {
        "en": "Kelani Ganga — Pugoda Station, Sri Lanka",
        "si": "කැලණි ගඟ — පූගොඩ මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "களனி கங்கை — பூகொட நிலையம், இலங்கை",
        "river_en": "Kelani Ganga", "river_si": "කැලණි ගඟ", "river_ta": "களனி கங்கை",
        "station_en": "Pugoda Station", "station_si": "පූගොඩ මධ්‍යස්ථානය", "station_ta": "பூகொட நிலையம்"
    },
    "Miriswatta Uruwal Oya": {
        "en": "Uruwal Oya — Miriswatta Station, Sri Lanka",
        "si": "උරුවල් ඔය — මිරිස්වත්ත මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "உருவல் ஓயா — மிரிஸ்வத்த நிலையம், இலங்கை",
        "river_en": "Uruwal Oya", "river_si": "උරුවල් ඔය", "river_ta": "உருவல் ஓயா",
        "station_en": "Miriswatta Station", "station_si": "මිරිස්වත්ත මධ්‍යස්ථානය", "station_ta": "மிரிஸ்வத்த நிலையம்"
    },
    "Wattala Kalu Ela": {
        "en": "Kalu Ela — Wattala Station, Sri Lanka",
        "si": "කළු ඇල — වත්තල මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "களு எல — வத்தளை நிலையம், இலங்கை",
        "river_en": "Kalu Ela", "river_si": "කළු ඇල", "river_ta": "களு எல",
        "station_en": "Wattala Station", "station_si": "වත්තල මධ්‍යස්ථානය", "station_ta": "வத்தளை நிலையம்"
    },
    "Bangama Bridge": {
        "en": "Nilwala Ganga — Bangama Bridge, Sri Lanka",
        "si": "නිල්වලා ගඟ — බංගම පාලම, ශ්‍රී ලංකාව",
        "ta": "நில்வலா கங்கை — பங்கம பாலம், இலங்கை",
        "river_en": "Nilwala Ganga", "river_si": "නිල්වලා ගඟ", "river_ta": "நில்வலா கங்கை",
        "station_en": "Bangama Bridge", "station_si": "බංගම පාලම", "station_ta": "பங்கம பாலம்"
    },
    "Polothugama Bridge": {
        "en": "Nilwala Ganga — Polothugama Bridge, Sri Lanka",
        "si": "නිල්වලා ගඟ — පොලොතුගම පාලම, ශ්‍රී ලංකාව",
        "ta": "நில்வலா கங்கை — பொலொத்துகம பாலம், இலங்கை",
        "river_en": "Nilwala Ganga", "river_si": "නිල්වලා ගඟ", "river_ta": "நில்வலா கங்கை",
        "station_en": "Polothugama Bridge", "station_si": "පොලොතුගම පාලම", "station_ta": "பொலொத்துகம பாலம்"
    },
    "Hulandawa Bridge": {
        "en": "Hulandawa Ela — Hulandawa Bridge, Sri Lanka",
        "si": "හුලන්දාව ඇල — හුලන්දාව පාලම, ශ්‍රී ලංකාව",
        "ta": "ஹுலந்தாவ எல — ஹுலந்தாவ பாலம், இலங்கை",
        "river_en": "Hulandawa Ela", "river_si": "හුලන්දාව ඇල", "river_ta": "ஹுலந்தாவ எல",
        "station_en": "Hulandawa Bridge", "station_si": "හුලන්දාව පාලම", "station_ta": "ஹுலந்தாவ பாலம்"
    },
    "Kirama Tank Warapitiya": {
        "en": "Kirama Tank — Warapitiya, Sri Lanka",
        "si": "කිරම වැව — වරාපිටිය, ශ්‍රී ලංකාව",
        "ta": "கிரம குளம் — வரப்பிட்டிய, இலங்கை",
        "river_en": "Kirama Oya", "river_si": "කිරම ඔය", "river_ta": "கிரம ஓயா",
        "station_en": "Kirama Tank (Warapitiya)", "station_si": "කිරම වැව (වරාපිටිය)", "station_ta": "கிரம குளம்"
    },
    "Kekiriobada Reservoir": {
        "en": "Kekiriobada Reservoir, Sri Lanka",
        "si": "කැකිරිඕබඩ ජලාශය, ශ්‍රී ලංකාව",
        "ta": "கெக்கிரிஓபட நீர்த்தேக்கம், இலங்கை",
        "river_en": "Kirama Oya", "river_si": "කිරම ඔය", "river_ta": "கிரம ஓயா",
        "station_en": "Kekiriobada Reservoir", "station_si": "කැකිරිඕබඩ ජලාශය", "station_ta": "கெக்கிரிஓபட நீர்த்தேக்கம்"
    },
    "Gal Oya Bridge": {
        "en": "Gal Oya — Gal Oya Bridge, Sri Lanka",
        "si": "ගල්ඔය — ගල්ඔය පාලම, ශ්‍රී ලංකාව",
        "ta": "கல்ஓயா — கல்ஓயா பாலம், இலங்கை",
        "river_en": "Gal Oya", "river_si": "ගල්ඔය", "river_ta": "கல்ஓயா",
        "station_en": "Gal Oya Bridge", "station_si": "ගල්ඔය පාලම", "station_ta": "கல்ஓயா பாலம்"
    },
    "Wawinna Bridge": {
        "en": "Gal Oya — Wawinna Bridge, Sri Lanka",
        "si": "ගල්ඔය — වැවින්න පාලම, ශ්‍රී ලංකාව",
        "ta": "கல்ஓயா — வெவின பாலம், இலங்கை",
        "river_en": "Gal Oya", "river_si": "ගල්ඔය", "river_ta": "கல்ஓயா",
        "station_en": "Wawinna Bridge", "station_si": "වැවින්න පාලම", "station_ta": "வெவின பாலம்"
    },
    "Waripathanchena Bridge": {
        "en": "Gal Oya — Waripathanchena Bridge, Sri Lanka",
        "si": "ගල්ඔය — වාරිපතන්චේන පාලම, ශ්‍රී ලංකාව",
        "ta": "கல்ஓயா — வாரிபத்தன்சேனை பாலம், இலங்கை",
        "river_en": "Gal Oya", "river_si": "ගල්ඔය", "river_ta": "கல்ஓயா",
        "station_en": "Waripathanchena Bridge", "station_si": "වාරිපතන්චේන පාලම", "station_ta": "வாரிபத்தன்சேனை பாலம்"
    },
    "Ridibendiella Bridge": {
        "en": "Deduru Oya — Ridibendiella Bridge, Sri Lanka",
        "si": "දැදුරු ඔය — රිදීබැඳිඇල්ල පාලම, ශ්‍රී ලංකාව",
        "ta": "தெதுரு ஓயா — ரிதீபெந்திஎல்ல பாலம், இலங்கை",
        "river_en": "Deduru Oya", "river_si": "දැදුරු ඔය", "river_ta": "தெதுரு ஓயா",
        "station_en": "Ridibendiella Bridge", "station_si": "රිදීබැඳිඇල්ල පාලම", "station_ta": "ரிதீபெந்திஎல்ல பாலம்"
    },
    "Sengaloya Anicut Bridge": {
        "en": "Sengal Oya — Anicut Bridge, Sri Lanka",
        "si": "සෙංගල් ඔය — අමුණ පාලම, ශ්‍රී ලංකාව",
        "ta": "செங்கல் ஓயா — அணைக்கட்டு பாலம், இலங்கை",
        "river_en": "Sengal Oya", "river_si": "සෙංගල් ඔය", "river_ta": "செங்கல் ஓயா",
        "station_en": "Sengaloya Anicut Bridge", "station_si": "සෙංගල් ඔය පාලම", "station_ta": "செங்கல் ஓயா பாலம்"
    },
    "Deduru Oya Bridge": {
        "en": "Deduru Oya — Deduru Oya Bridge, Sri Lanka",
        "si": "දැදුරු ඔය — දැදුරු ඔය පාලම, ශ්‍රී ලංකාව",
        "ta": "தெதுரு ஓயா — தெதுரு ஓயா பாலம், இலங்கை",
        "river_en": "Deduru Oya", "river_si": "දැදුරු ඔය", "river_ta": "தெதுரு ஓயா",
        "station_en": "Deduru Oya Bridge", "station_si": "දැදුරු ඔය පාලම", "station_ta": "தெதுரு ஓயா பாலம்"
    },
    "Hali-Ela Bridge": {
        "en": "Badulu Oya — Hali-Ela Bridge, Sri Lanka",
        "si": "බදුලු ඔය — හාලිඇල පාලම, ශ්‍රී ලංකාව",
        "ta": "பதுளை ஓயா — ஹாலி-எல பாலம், இலங்கை",
        "river_en": "Badulu Oya", "river_si": "බදුලු ඔය", "river_ta": "பதுளை ஓயா",
        "station_en": "Hali-Ela Bridge", "station_si": "හාලිඇල පාලම", "station_ta": "ஹாலி-எல பாலம்"
    },
    "Mahaweli River Peradeniya": {
        "en": "Mahaweli River — Peradeniya Station, Sri Lanka",
        "si": "මහවැලි ගඟ — පේරාදෙණිය මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "மகாவலி ஆறு — பேராதனை நிலையம், இலங்கை",
        "river_en": "Mahaweli River", "river_si": "මහවැලි ගඟ", "river_ta": "மகாவலி ஆறு",
        "station_en": "Peradeniya Station", "station_si": "පේරාදෙණිය මධ්‍යස්ථානය", "station_ta": "பேராதனை நிலையம்"
    },
    "Navakiri Tank": {
        "en": "Andella Oya — Navakiri Tank, Sri Lanka",
        "si": "නවාකිරි වැව — අම්පාර/මඩකලපුව, ශ්‍රී ලංකාව",
        "ta": "நாவற்கிரி குளம் — அம்பாறை/மட்டக்களப்பு, இலங்கை",
        "river_en": "Andella Oya", "river_si": "අන්දෙල්ල ඔය", "river_ta": "அந்தெல்ல ஓயா",
        "station_en": "Navakiri Tank", "station_si": "නවාකිරි වැව", "station_ta": "நாவற்கிரி குளம்"
    },
    "Kallaru Lagoon": {
        "en": "Kallaru Lagoon — Batticaloa, Sri Lanka",
        "si": "කල්ලාරු කලපුව — මඩකලපුව, ශ්‍රී ලංකාව",
        "ta": "கல்லாறு வாவி — மட்டக்களப்பு, இலங்கை",
        "river_en": "Andella Oya", "river_si": "අන්දෙල්ල ඔය", "river_ta": "அந்தெல்ல ஓயா",
        "station_en": "Kallaru Lagoon", "station_si": "කල්ලාරු කලපුව", "station_ta": "கல்லாறு வாவி"
    },
    "Punani Anicut": {
        "en": "Maduru Oya — Punani Anicut, Sri Lanka",
        "si": "මාදුරු ඔය — පුනානි අමුණ, ශ්‍රී ලංකාව",
        "ta": "மதுரு ஓயா — புனானை அணைக்கட்டு, இலங்கை",
        "river_en": "Maduru Oya", "river_si": "මාදුරු ඔය", "river_ta": "மதுரு ஓயா",
        "station_en": "Punani Anicut", "station_si": "පුනානි අමුණ", "station_ta": "புனானை அணைக்கட்டு"
    },
    "Unnichchai Tank": {
        "en": "Magalawattuwan Oya — Unnichchai Tank, Sri Lanka",
        "si": "උන්නිච්චෛ වැව — මඩකලපුව, ශ්‍රී ලංකාව",
        "ta": "உன்னிச்சை குளம் — மட்டக்களப்பு, இலங்கை",
        "river_en": "Magalawattuwan Oya", "river_si": "මගලවට්ටුවාන් ඔය", "river_ta": "மகலவட்டுவான் ஓயா",
        "station_en": "Unnichchai Tank", "station_si": "උන්නිච්චෛ වැව", "station_ta": "உன்னிச்சை குளம்"
    },
    "Rugam Tank": {
        "en": "Mundeni Aru — Rugam Tank, Sri Lanka",
        "si": "රුගම් වැව — මඩකලපුව, ශ්‍රී ලංකාව",
        "ta": "றுகம் குளம் — மட்டக்களப்பு, இலங்கை",
        "river_en": "Mundeni Aru", "river_si": "මුන්දෙනි ආරු", "river_ta": "முந்தெனி ஆறு",
        "station_en": "Rugam Tank", "station_si": "රුගම් වැව", "station_ta": "றுகம் குளம்"
    },
    "Sellige Oya": {
        "en": "Yan Oya — Sellige Oya, Sri Lanka",
        "si": "සෙල්ලිගේ ඔය — යාන් ඔය ද්‍රෝණිය, ශ්‍රී ලංකාව",
        "ta": "செல்லிகே ஓயா — யான் ஓயா படுகை, இலங்கை",
        "river_en": "Sellige Oya", "river_si": "සෙල්ලිගේ ඔය", "river_ta": "செல்லிகே ஓயா",
        "station_en": "Sellige Oya Station", "station_si": "සෙල්ලිගේ ඔය", "station_ta": "செல்லிகே ஓயா"
    },
    "Ellepothana Anicut": {
        "en": "Yan Oya — Ellepothana Anicut, Sri Lanka",
        "si": "යාන් ඔය — ඇල්ලේපොතාන අමුණ, ශ්‍රී ලංකාව",
        "ta": "யான் ஓயா — எல்லெபொத்தான அணைக்கட்டு, இலங்கை",
        "river_en": "Yan Oya", "river_si": "යාන් ඔය", "river_ta": "யான் ஓயா",
        "station_en": "Ellepothana Anicut", "station_si": "ඇල්ලේපොතාන අමුණ", "station_ta": "எல்லெபொத்தான அணைக்கட்டு"
    }
}

# Aliases used by WhatsApp bot (Code.js) so both spellings resolve cleanly
alias_keys = {
    "Galatura Oya (Ayagama)": "Galathura Oya (Ayagama)",
    "Kuru Ganga (Kuruwita)": "Kuru Ganga (Kuruvita)",
    "Wee Ganga (Kahawatta)": "Wey Ganga (Kahawaththa)",
    "Denawaka Ganga (Palmadulla)": "Denawaka Ganga (Pelmadulla)",
    "Kiriella Ganga (Elapatha)": "Niriella Ganga (Elapatha)",
}

registry = {}
for basin_name, dev_list in basin_rivers.items():
    b_info = basin_i18n.get(basin_name, {
        "en": basin_name.replace("_", " ").title(),
        "si": basin_name.replace("_", " ").title(),
        "ta": basin_name.replace("_", " ").title()
    })

    for d_item in dev_list:
        loc = d_item.get('location')
        key = d_item.get('deviceKey')
        unit = d_item.get('unitId')
        max_lvl = d_item.get('maxLevel', 12)
        raw_alerts = d_item.get('alertLevels', [])
        show_alerts = bool(d_item.get('showAlertLevels', False))

        alerts = {}
        for a in raw_alerts:
            name = a.get('name')
            val = a.get('value')
            if name in ['alert', 'minor', 'major', 'critical'] and val is not None:
                alerts[name] = float(val)

        has_official = len(alerts) > 0 and show_alerts
        # If RiverNet returned alertLevels even when showAlertLevels flag wasn't set, mark official
        if len(alerts) > 0:
            has_official = True

        c_info = coords_map.get(key, {
            "lat": 7.50, "lng": 80.50, "district": "Sri Lanka", "province": "Sri Lanka", "tributary": False
        })

        t_info = tr_names.get(loc, {
            "en": f"{loc} ({b_info['en']}), Sri Lanka",
            "si": f"{loc} ({b_info['si']}), ශ්‍රී ලංකාව",
            "ta": f"{loc} ({b_info['ta']}), இலங்கை",
            "river_en": loc.split('(')[0].strip() if '(' in loc else loc,
            "river_si": loc.split('(')[0].strip() if '(' in loc else loc,
            "river_ta": loc.split('(')[0].strip() if '(' in loc else loc,
            "station_en": loc,
            "station_si": loc,
            "station_ta": loc
        })

        t_info["basin_en"] = b_info["en"]
        t_info["basin_si"] = b_info["si"]
        t_info["basin_ta"] = b_info["ta"]

        station_record = {
            "id": key,
            "location": loc,
            "unitId": unit,
            "deviceKey": key,
            "basin": basin_name,
            "isTributary": bool(c_info.get("tributary", False)),
            "maxLevel": max_lvl,
            "hasOfficialThresholds": has_official,
            "thresholds": alerts if has_official else {},
            "coordinates": {
                "latitude": c_info["lat"],
                "longitude": c_info["lng"]
            },
            "district": c_info["district"],
            "province": c_info["province"],
            "i18n": t_info
        }

        registry[key] = station_record
        registry[loc] = station_record

# Add WhatsApp spelling aliases pointing to exact same record
for alias_loc, target_loc in alias_keys.items():
    if target_loc in registry:
        registry[alias_loc] = registry[target_loc]

out_path = r'C:\Users\vidu2\.gemini\antigravity\scratch\gan-thotiya-renderer\stations.json'
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(registry, f, indent=2, ensure_ascii=False)

unique_ids = set(v["id"] for v in registry.values())
official_count = len(set(v["id"] for v in registry.values() if v["hasOfficialThresholds"]))
print(f"Generated stations.json: {len(unique_ids)} unique stations ({official_count} with official thresholds), {len(registry)} total lookup keys.")
