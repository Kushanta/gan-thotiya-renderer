import json

with open(r'C:\Users\vidu2\.gemini\antigravity\scratch\ratnapura_live.json', 'r', encoding='utf-8') as f:
    d = json.load(f)

res = d.get('results', {})
basin_rivers = res.get('basinRiverDevices', {})

# We also have coordinates from all_live_readings.json for the 7 primary stations,
# and we can map coordinates for all other stations
coords_map = {
    "1kp1hhh7zbu": {"lat": 6.70926, "lng": 80.29092, "district": "Ratnapura", "province": "Sabaragamuwa"},
    "2bq292rf6uz": {"lat": 6.72820, "lng": 80.19878, "district": "Ratnapura", "province": "Sabaragamuwa"},
    "2q6uiwmovjcw": {"lat": 6.63163, "lng": 80.36560, "district": "Ratnapura", "province": "Sabaragamuwa"},
    "5asknpp28bs": {"lat": 6.58019, "lng": 80.32701, "district": "Ratnapura", "province": "Sabaragamuwa"},
    "5f4al4atv8ws": {"lat": 6.58173, "lng": 80.57361, "district": "Ratnapura", "province": "Sabaragamuwa"},
    "6nb2troqa5c0": {"lat": 6.69500, "lng": 80.38500, "district": "Ratnapura", "province": "Sabaragamuwa"},
    "76k6cqo0ipwk": {"lat": 6.79874, "lng": 80.36843, "district": "Ratnapura", "province": "Sabaragamuwa"},
    # Kelaniya
    "m1wy7g3guyo": {"lat": 6.94270, "lng": 80.08310, "district": "Gampaha", "province": "Western"},
    "693ymeaky0ow": {"lat": 6.96340, "lng": 80.12560, "district": "Gampaha", "province": "Western"},
    # Gampaha
    "2ul37w3w6zy8": {"lat": 7.08640, "lng": 80.00750, "district": "Gampaha", "province": "Western"},
    "17mccyydrhus": {"lat": 6.99330, "lng": 79.89120, "district": "Gampaha", "province": "Western"},
    # Nilwala
    "3pwu4tc3qk2s": {"lat": 6.13420, "lng": 80.52110, "district": "Matara", "province": "Southern"},
    "1j5z9k1s0f0g": {"lat": 6.07180, "lng": 80.54820, "district": "Matara", "province": "Southern"},
    "4tfs2kfjrpc0": {"lat": 6.10890, "lng": 80.57140, "district": "Matara", "province": "Southern"},
    # Mahaweli River
    "1914pvgcfeqs": {"lat": 7.26080, "lng": 80.59640, "district": "Kandy", "province": "Central"},
    # Deduru Oya
    "3v3j8whpigsg": {"lat": 7.64010, "lng": 80.24500, "district": "Kurunegala", "province": "North Western"},
    "6p9gxoy9vww8": {"lat": 7.57000, "lng": 80.05000, "district": "Kurunegala", "province": "North Western"},
    "3qptc8vf0fgg": {"lat": 7.58100, "lng": 79.88200, "district": "Puttalam", "province": "North Western"},
    # Badulu Oya
    "5z10uc2ex58o": {"lat": 6.96800, "lng": 81.04200, "district": "Badulla", "province": "Uva"},
}

# Sinhala and Tamil name translations for rivers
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
        "en": "Kiriella Ganga — Elapatha Station, Sri Lanka",
        "si": "කිරිඇල්ල ගඟ — ඇලපාත මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "கிரியெல்ல கங்கை — எலபாத நிலையம், இலங்கை",
        "river_en": "Kiriella Ganga", "river_si": "කිරිඇල්ල ගඟ", "river_ta": "கிரியெல்ல கங்கை",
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
    "Mahaweli River Peradeniya": {
        "en": "Mahaweli River — Peradeniya Station, Sri Lanka",
        "si": "මහවැලි ගඟ — පේරාදෙණිය මධ්‍යස්ථානය, ශ්‍රී ලංකාව",
        "ta": "மகாவலி ஆறு — பேராதனை நிலையம், இலங்கை",
        "river_en": "Mahaweli River", "river_si": "මහවැලි ගඟ", "river_ta": "மகாவலி ஆறு",
        "station_en": "Peradeniya Station", "station_si": "පේරාදෙණිය මධ්‍යස්ථානය", "station_ta": "பேராதனை நிலையம்"
    }
}

registry = {}
for basin_name, dev_list in basin_rivers.items():
    for d in dev_list:
        loc = d.get('location')
        key = d.get('deviceKey')
        unit = d.get('unitId')
        max_lvl = d.get('maxLevel', 12)
        raw_alerts = d.get('alertLevels', [])

        alerts = {}
        for a in raw_alerts:
            name = a.get('name')
            val = a.get('value')
            if name in ['alert', 'minor', 'major', 'critical']:
                alerts[name] = val

        # Default standard thresholds if not configured in RiverNet
        if not alerts:
            # Smart defaults based on maxLevel
            if max_lvl == 12:
                alerts = {"alert": 5.2, "minor": 7.5, "major": 9.5, "critical": 10.5}
            elif max_lvl == 10:
                alerts = {"alert": 5.0, "minor": 7.0, "major": 8.5, "critical": 9.5}
            elif max_lvl == 6:
                alerts = {"alert": 2.5, "minor": 3.5, "major": 4.5, "critical": 5.5}
            elif max_lvl == 4:
                alerts = {"alert": 2.0, "minor": 2.8, "major": 3.4, "critical": 3.8}
            else:
                alerts = {"alert": max_lvl * 0.45, "minor": max_lvl * 0.65, "major": max_lvl * 0.85, "critical": max_lvl * 0.95}

        # If station is Galatura Oya, reference image specific thresholds:
        if "galat" in loc.lower():
            alerts = {"alert": 2.50, "minor": 3.20, "major": 4.20, "critical": 5.00}

        c_info = coords_map.get(key, {
            "lat": 6.8 + (len(registry) * 0.02),
            "lng": 80.4 + (len(registry) * 0.02),
            "district": basin_name.capitalize(),
            "province": "Sri Lanka"
        })

        t_info = tr_names.get(loc, {
            "en": f"{loc}, Sri Lanka",
            "si": f"{loc}, ශ්‍රී ලංකාව",
            "ta": f"{loc}, இலங்கை",
            "river_en": loc.split('(')[0].strip() if '(' in loc else loc,
            "river_si": loc.split('(')[0].strip() if '(' in loc else loc,
            "river_ta": loc.split('(')[0].strip() if '(' in loc else loc,
            "station_en": loc,
            "station_si": loc,
            "station_ta": loc
        })

        station_record = {
            "id": key,
            "location": loc,
            "unitId": unit,
            "deviceKey": key,
            "basin": basin_name,
            "maxLevel": max_lvl,
            "thresholds": alerts,
            "coordinates": {
                "latitude": c_info["lat"],
                "longitude": c_info["lng"]
            },
            "district": c_info.get("district", "Ratnapura"),
            "province": c_info.get("province", "Sabaragamuwa"),
            "i18n": t_info
        }

        registry[key] = station_record
        registry[loc] = station_record

out_path = r'C:\Users\vidu2\.gemini\antigravity\scratch\gan-thotiya-renderer\stations.json'
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(registry, f, indent=2, ensure_ascii=False)

print(f"✅ Generated stations.json with {len(registry)} station references! Saved to {out_path}")
