/**
 * Source 05 Adapter — National Spatial Data Infrastructure (NSDI)
 * Layer: https://gisapps.nsdi.gov.lk/server/rest/services/Srilanka/Agriculture/MapServer/11
 *
 * STRICT INVENTORY SOURCE ONLY (21,742+ official minor/village tanks).
 * Never generates synthetic water-level readings.
 */

const { fetchWithRetry } = require('../utils/httpClient');
const { normalizeDistrict, getProvinceForDistrict, sanitizeText } = require('../utils/hydroUtils');

const NSDI_LAYER11_URL = 'https://gisapps.nsdi.gov.lk/server/rest/services/Srilanka/Agriculture/MapServer/11';

function normalizeNsdiFeature(feat) {
  const a = feat.attributes || {};
  const g = feat.geometry || {};
  const name = sanitizeText(a.tank_name, 140) || `Tank #${a.map_id || a.objectid}`;
  const district = normalizeDistrict(a.district) || sanitizeText(a.district, 60) || null;
  const province = district ? getProvinceForDistrict(district) : null;
  const tankFunc = sanitizeText(a.tank_function, 80);
  const remarks = sanitizeText(a.remarks, 120);
  const cascadeMatch = `${tankFunc} ${remarks}`.match(/([A-Za-z\s]+cascade)/i);
  const category = cascadeMatch ? 'cascade' : (/village|minor/i.test(`${tankFunc} ${a.ownership || ''}`) ? 'village' : 'village');

  return {
    id: `TNK_NSDI_${a.map_id || a.objectid}`,
    name: { en: name, si: name, ta: name },
    category,
    sourceIds: { nsdiObjectId: a.objectid, nsdiMapId: a.map_id || null },
    district,
    province,
    dsd: sanitizeText(a.dsd, 80) || null,
    asc: sanitizeText(a.asc_, 80) || null,
    gnd: sanitizeText(a.gnd, 80) || null,
    gndNumber: sanitizeText(a.gnd_number, 30) || null,
    riverBasin: sanitizeText(a.river_basin, 80) || null,
    cascadeName: cascadeMatch ? cascadeMatch[1].trim() : null,
    ownership: sanitizeText(a.ownership, 100) || 'Department of Agrarian Development / Minor Irrigation',
    tankFunction: tankFunc || null,
    remarks: remarks || null,
    coords: (g.y && g.x) ? { lat: Math.round(g.y * 1e6) / 1e6, lng: Math.round(g.x * 1e6) / 1e6 } : null,
    sourceId: 'nsdi_minor_tanks_l11',
    sourceName: 'National Spatial Data Infrastructure (NSDI Layer 11 — Inventory)',
    sourceUrl: NSDI_LAYER11_URL,
    dataClassification: 'DATA_UNAVAILABLE',
    liveLevelMessage: 'Live Water Level Data Not Available'
  };
}

async function fetchNsdiTotalCount() {
  const url = `${NSDI_LAYER11_URL}/query?where=1%3D1&returnCountOnly=true&f=json`;
  const res = await fetchWithRetry(url, { retries: 1, timeoutMs: 20000 });
  const json = JSON.parse(res.text);
  return typeof json.count === 'number' ? json.count : null;
}

/**
 * Fetch paginated slice of NSDI minor/village tanks.
 * Used both for scheduled incremental seeding and live filtered queries (e.g. by district/search).
 */
async function queryNsdiTanks({ where = '1=1', offset = 0, limit = 1000 } = {}) {
  const url = `${NSDI_LAYER11_URL}/query?where=${encodeURIComponent(where)}&outFields=*&outSR=4326&orderByFields=objectid+ASC&resultOffset=${offset}&resultRecordCount=${limit}&f=json`;
  const res = await fetchWithRetry(url, { retries: 1, timeoutMs: 25000 });
  const json = JSON.parse(res.text);
  const features = json.features || [];
  return {
    tanks: features.map(normalizeNsdiFeature),
    exceededTransferLimit: Boolean(json.exceededTransferLimit)
  };
}

async function fetchNsdiInventoryBatch(maxRecords = 3000) {
  const totalAvailable = await fetchNsdiTotalCount();
  const tanks = [];
  for (let offset = 0; offset < maxRecords; offset += 1000) {
    const batch = await queryNsdiTanks({ where: '1=1', offset, limit: 1000 });
    tanks.push(...batch.tanks);
    if (!batch.exceededTransferLimit || batch.tanks.length < 1000) break;
  }
  return { totalAvailable, tanks, retrievedAt: new Date().toISOString() };
}

module.exports = {
  NSDI_LAYER11_URL,
  fetchNsdiTotalCount,
  queryNsdiTanks,
  fetchNsdiInventoryBatch
};
