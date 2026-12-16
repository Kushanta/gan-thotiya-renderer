const { getStationMapHTML, isAuthorizedTileTemplate } = require('./mapService');
const stations = require('./stations.json');

async function preCacheAll() {
  if (!isAuthorizedTileTemplate(process.env.MAP_TILE_URL_TEMPLATE)) {
    console.log('ℹ️ Skipping tile pre-cache: MAP_TILE_URL_TEMPLATE is not configured for an authorized tile provider (OSM bulk scraping disabled per OSMF policy). Built-in Vector Geo-Locator will be used.');
    return;
  }

  const targetStations = [
    'Galathura Oya (Ayagama)',
    'Kalu Ganga (Ratnapura)',
    'Kuru Ganga (Kuruvita)',
    'Denawaka Ganga (Pelmadulla)',
    'Kukule Ganga (Kalawana)',
    'Wey Ganga (Kahawaththa)',
    'Niriella Ganga (Elapatha)',
    'Kelani Ganga Level at Mapitigama',
    'Kelani Ganga Level at Pugoda',
    'Mahaweli River Peradeniya'
  ];

  for (const name of targetStations) {
    const st = stations[name];
    if (st && st.coordinates) {
      console.log(`Generating locator/tiles for ${name}...`);
      await getStationMapHTML(st.coordinates.latitude, st.coordinates.longitude, st.location, st.district, st.i18n.river_en);
    }
  }
  console.log('Authorized map pre-cache completed!');
}

preCacheAll();
