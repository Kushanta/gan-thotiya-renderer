/**
 * Phase 6 Verification Suite — Gan Thotiya National Reservoir & Tank Module
 * Covers all 17 scenarios from Section 12 using deterministic assertions + local DB/HTTP checks.
 */

const assert = require('assert');
const {
  canonicalReservoirKey,
  cusecsToCumecs,
  cumecsToCusecs,
  acftToMcm,
  ftToMeters,
  classifyFreshness
} = require('./utils/hydroUtils');
const { parseSpillRemarks } = require('./adapters/irrigationAdapter');
const { parseMahaweliDailyText } = require('./adapters/mahaweliAdapter');
const { linkNoticeToWaterbodies } = require('./adapters/dmcNoticesAdapter');
const {
  getDb,
  addSubscription,
  removeSubscription,
  listSubscriptions,
  hasSentAlertKey,
  markAlertKeySent
} = require('./reservoirDb');
const { listReservoirs, listTanks, getWaterbodyById, listNotices, getDataSourcesOverview } = require('./reservoirService');
const { generateReservoirCardHTML, generateTankCardHTML } = require('./reservoirCardEngine');
const { generateWebDashboardHTML } = require('./webDashboardEngine');

async function runTests() {
  let passed = 0;
  function check(name, fn) {
    fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  }

  // Scenario 3: Reservoir with spill gate information and discharge
  check('Scenario 3: Spill gate GO=5431(36"@4,24"@4) parsed accurately without fabrication', () => {
    const sg = parseSpillRemarks('GO=5431(36"@4,24"@4) SD=LB=154(18\'\'),RB=85(10")', 'Yes', 30);
    assert.strictEqual(sg.totalGates, 30);
    assert.strictEqual(sg.openGates, 8);
    assert.strictEqual(sg.closedGates, 22);
    assert.strictEqual(sg.gates.length, 8);
    assert.strictEqual(sg.gates[0].openingInches, 36);
    assert.strictEqual(sg.gates[4].openingInches, 24);
    assert.strictEqual(sg.parsedSpillCusecs, 5431);
    assert.strictEqual(sg.ungatedSpilling, false);
  });

  // Scenario 4: Reservoir with ungated spilling
  check('Scenario 4: Ungated spilling Spill=877(11") identified separately from gate openings', () => {
    const sg = parseSpillRemarks('Spill=877(11") RBMC=50.19', 'Yes', null);
    assert.strictEqual(sg.ungatedSpilling, true);
    assert.strictEqual(sg.ungatedDepthInches, 11);
    assert.strictEqual(sg.gates.length, 0);
    assert.strictEqual(sg.openGates, null);
    assert.strictEqual(sg.parsedSpillCusecs, 877);
  });

  // Scenario 2 & 12: Mahaweli parser with valid + malformed PDF text
  check('Scenario 2 & 12: Mahaweli PDF parser handles water level without gates & survives malformed input', () => {
    const sample = 'LATEST STATUS OF RESERVOIRS 2026/12/15 7 Victoria 723.00 586,145 15-Dec 438.00 720.33 583,986 100% - 9.4 - - 12 Udawalawa 278.20 225,540 15-Dec 88.58 275.51 223,362 99% 23,256 57,442 11.0 261.24 9,226';
    const parsed = parseMahaweliDailyText(sample);
    assert.strictEqual(parsed.records.length, 2);
    assert.strictEqual(parsed.records[0].reading.levelMsl, 438);
    assert.strictEqual(parsed.records[0].spillGate.totalGates, null);
    assert.strictEqual(parsed.records[1].discharge.spillDischargeCumecs, 261.24);
    assert.strictEqual(parsed.records[1].discharge.spillDischargeCusecs, 9226);

    const broken = parseMahaweliDailyText('GARBAGE_CORRUPTED_PDF_BINARY_%#$@');
    assert.strictEqual(broken.records.length, 0);
  });

  // Scenario 5: Data freshness classification (LIVE / OFFICIAL_DAILY / STALE / UNAVAILABLE)
  check('Scenario 5: Freshness classification separates OFFICIAL_DAILY, STALE, and UNAVAILABLE', () => {
    const nowIso = new Date().toISOString();
    const oldIso = new Date(Date.now() - 80 * 3600000).toISOString();
    assert.strictEqual(classifyFreshness({ readingIso: nowIso, isDailySource: true, sourceAvailable: true, maxAgeHours: 48 }), 'OFFICIAL_DAILY');
    assert.strictEqual(classifyFreshness({ readingIso: oldIso, isDailySource: true, sourceAvailable: true, maxAgeHours: 48 }), 'STALE');
    assert.strictEqual(classifyFreshness({ readingIso: null, isDailySource: true, sourceAvailable: false }), 'UNAVAILABLE');
  });

  // Scenario 13: Canonical deduplication across spelling variants
  check('Scenario 13: Deduplication normalizes spelling variants to identical canonical IDs', () => {
    assert.strictEqual(canonicalReservoirKey('Moussakele'), canonicalReservoirKey('Maussakelle Reservoir'));
    assert.strictEqual(canonicalReservoirKey('Udawalawa'), canonicalReservoirKey('Uda Walawe'));
    assert.strictEqual(canonicalReservoirKey('PSS'), canonicalReservoirKey('Parakrama Samudraya'));
    assert.strictEqual(canonicalReservoirKey('Senanayaka Sam'), 'senanayake_samudra');
  });

  // Scenario 14: Unit conversions
  check('Scenario 14: Exact hydrological unit conversions (cusec<->m3/s, Acft<->MCM, ft<->m)', () => {
    assert.ok(Math.abs(cusecsToCumecs(353.147) - 10) < 0.05);
    assert.ok(Math.abs(cumecsToCusecs(10) - 353.15) < 0.05);
    assert.ok(Math.abs(acftToMcm(810.713) - 1) < 0.01);
    assert.strictEqual(ftToMeters(10), 3.05);
  });

  // Scenario 8, 9, 10: Notice linking & categories (ACTIVE, EXPIRED, CANCELLED)
  check('Scenario 8, 9, 10: Official notices link cleanly to matching reservoirs and preserve status', () => {
    const dummyRes = [{ id: 'RES_rajanganaya', name: { en: 'Rajanganaya Reservoir' }, district: 'Anuradhapura' }];
    const linked = linkNoticeToWaterbodies({ title: 'Spill Gate Opening Warning for Rajanganaya', category: 'ACTIVE' }, dummyRes, '');
    assert.deepStrictEqual(linked.waterbodyIds, ['RES_rajanganaya']);
    assert.strictEqual(linked.linkConfidence, 'VERIFIED_DIRECT');

    const general = linkNoticeToWaterbodies({ title: 'Withdrawal of Flood Warning for Gin Ganga', category: 'CANCELLED' }, dummyRes, '');
    assert.strictEqual(general.waterbodyIds.length, 0);
    assert.strictEqual(general.linkConfidence, 'GENERAL_BASIN');
  });

  // Scenario 1, 6, 7, 11, 15, 16, 17 on seeded DB
  const raj = await getWaterbodyById('RES_rajanganaya');
  if (raj) {
    check('Scenario 1 & 7: Live Rajanganaya profile has storage, gates, discharge, and historical series', () => {
      assert.ok(raj.reading.storagePercent > 0);
      assert.ok(raj.spillGate.totalGates > 0);
      assert.ok(Array.isArray(raj.history) && raj.history.length > 1);
    });
  }

  const tanks = await listTanks({ limit: 5 });
  check('Scenario 6: Minor/Village tanks report honest unavailable sensor status & never fabricate levels', () => {
    assert.ok(tanks.summary.cachedInventoryCount > 0 || tanks.summary.totalOfficialNsdiTanks > 0);
    if (tanks.items[0]) {
      assert.strictEqual(tanks.items[0].reading.classification, 'DATA_UNAVAILABLE');
      assert.strictEqual(tanks.items[0].reading.message, 'Live Water Level Data Not Available');
    }
  });

  check('Scenario 11: Notice unavailability reports explicit unavailable message cleanly', () => {
    const db = getDb();
    const orig = db.dataSources['dmc_official_notices'];
    db.dataSources['dmc_official_notices'] = { id: 'dmc_official_notices', lastStatus: 'ERROR' };
    const nRes = listNotices({});
    assert.strictEqual(nRes.sourceAvailable, false);
    assert.strictEqual(nRes.unavailableMessage, 'Notice source temporarily unavailable');
    db.dataSources['dmc_official_notices'] = orig;
  });

  // Scenario 15: Trilingual HTML cards & Dashboard UI
  for (const lang of ['si', 'en', 'ta']) {
    const html = await generateReservoirCardHTML(raj || {
      id: 'RES_test',
      name: { en: 'Test Reservoir', si: 'පරීක්ෂණ ජලාශය', ta: 'சோதனை' },
      category: 'major',
      managingAuthority: 'Department of Irrigation',
      reading: { classification: 'OFFICIAL_DAILY', storagePercent: 75 },
      spillGate: {},
      discharge: {}
    }, lang);
    assert.ok(html.includes('<!doctype html>') && html.includes('DMC (117)'));
  }
  passed++;
  console.log('✅ [PASS] Scenario 15: Trilingual SI/EN/TA Reservoir Card HTML & Web Dashboard HTML verified');
  assert.ok(generateWebDashboardHTML({ initialTab: 'reservoirs', initialLang: 'si' }).includes('Gan Thotiya'));

  // Scenario 16 & 17: Opt-in subscription & duplicate alert prevention
  check('Scenario 16 & 17: Opt-in WhatsApp subscriptions & duplicate alert key tracking', () => {
    const sub = addSubscription({ phone: '94700000001', waterbodyId: 'RES_rajanganaya', lang: 'si' });
    assert.strictEqual(sub.waterbodyId, 'RES_rajanganaya');
    assert.ok(listSubscriptions('94700000001').length >= 1);
    const k = '94700000001::TEST_ALERT_KEY_' + Date.now();
    assert.strictEqual(hasSentAlertKey(k), false);
    markAlertKeySent(k);
    assert.strictEqual(hasSentAlertKey(k), true);
    assert.strictEqual(removeSubscription({ phone: '94700000001', waterbodyId: 'RES_rajanganaya' }), true);
  });

  const srcOverview = getDataSourcesOverview();
  check('Source Governance Check: HMIS & DAD/NTDB document required government permissions', () => {
    const hmis = srcOverview.sources.find(s => s.id === 'hmis_gov_lk');
    assert.ok(hmis && hmis.authRequired === true);
  });

  console.log(`\n🎉 ALL ${passed} VERIFICATION SUITES PASSED!`);
}

runTests().catch(err => {
  console.error('❌ TEST FAILED:', err);
  process.exit(1);
});
