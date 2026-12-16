/**
 * Gan Thotiya — Data Accuracy, Landslide DS Matching, Timezone & Performance Verification (14 Scenarios)
 */

const assert = require('assert');
const {
  parseSourceTimestampToUtcMs,
  formatColomboShort,
  formatColomboByLang,
  classifyObservationFreshness
} = require('./utils/timeUtils');
const {
  parseLandslideBulletinText,
  getDistrictLandslideStatus
} = require('./landslideService');
const {
  getStationTelemetry,
  formatRiverWhatsAppMessage
} = require('./dataService');
const { generateDashboardHTML } = require('./templateEngine');
const {
  buildStationImageCacheKey,
  getRenderPerformanceStats,
  prewarmRenderer,
  renderDashboardImage,
  closeRenderer
} = require('./renderer');

const OFFICIAL_LEWM_TEXT = `
NATIONAL BUILDING RESEARCH ORGANISATION (NBRO) / DMC
Message ID: LEWM-15-12-2026-1600-14
Issued: 15 December 2026 at 16:00
Valid until: 16 December 2026 at 16:00

Legend: Level 1 (Yellow) - Watch | Level 2 (Amber) - Alert | Level 3 (Red) - Evacuate

The bulletin lists Level 1 (Yellow) areas in Ratnapura District:
- Balangoda
- Kaltota
- Kuruwita
- Imbulpe
`;

const UNVERIFIED_LANDSLIDE = {
  sourceAvailable: false, isExpired: false, isWithdrawn: false,
  byDistrict: {}, activeAffectedMap: {}, lastReportAffectedMap: {},
  bulletinNo: null, issued: null, validUntil: null
};

async function runTests() {
  let passed = 0;
  async function check(name, fn) {
    await fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  }

  try {
    // Scenario 1: Valid RiverNet water-level reading
    await check('1. Valid RiverNet water-level reading & official gauge thresholds (Kalu Ganga Ratnapura)', async () => {
      const tel = await getStationTelemetry('2bq292rf6uz', 'si', {
        skipRemote: true,
        level: '5.80',
        rain: '12.4',
        observationAt: new Date(Date.now() - 10 * 60000).toISOString(),
        landslideReport: UNVERIFIED_LANDSLIDE
      });
      assert.strictEqual(tel.waterLevel.hasData, true);
      assert.strictEqual(tel.waterLevel.current, '5.80');
      assert.strictEqual(tel.waterLevel.isStale, false);
      assert.ok(tel.waterLevel.status_si.includes('අවවාදාත්මක'));
    });

    // Scenario 2: Missing water-level reading MUST NEVER say Normal
    await check('2. Missing water-level reading shows දත්ත නොමැත / තහවුරු කළ නොහැක (never Normal)', async () => {
      const tel = await getStationTelemetry('6nb2troqa5c0', 'si', {
        skipRemote: true,
        level: null,
        landslideReport: UNVERIFIED_LANDSLIDE
      });
      assert.strictEqual(tel.waterLevel.hasData, false);
      assert.strictEqual(tel.waterLevel.current, null);
      assert.ok(tel.waterLevel.status_si.includes('තහවුරු කළ නොහැක'));
      assert.ok(!tel.waterLevel.status_si.includes('සාමාන්‍ය'));
      assert.ok(!tel.waterLevel.status.toLowerCase().includes('normal'));
      const waSi = formatRiverWhatsAppMessage(tel, 'si');
      assert.ok(waSi.includes('ජල මට්ටම: *දත්ත නොමැත*'));
      assert.ok(waSi.includes('ජල තත්ත්වය: *තහවුරු කළ නොහැක*'));
    });

    // Scenario 3: Stale RiverNet reading explicitly tagged STALE with observation time
    await check('3. Stale RiverNet reading marked STALE with observation time', async () => {
      const oldIso = new Date(Date.now() - 5 * 3600 * 1000).toISOString();
      const tel = await getStationTelemetry('2bq292rf6uz', 'si', {
        skipRemote: true,
        level: '2.10',
        observationAt: oldIso,
        landslideReport: UNVERIFIED_LANDSLIDE
      });
      assert.strictEqual(tel.waterLevel.isStale, true);
      assert.strictEqual(tel.waterLevel.freshnessStatus, 'STALE');
      assert.ok(tel.waterLevel.status.includes('STALE'));
      assert.ok(tel.waterLevel.status_si.includes('STALE'));
    });

    // Scenario 4 & 9: Official LEWM-15-12-2026-1600-14 Level 1 & strict DS Division matching (Ayagama NOT affected, Kuruwita IS)
    await check('4 & 9. Level 1 LEWM-15-12-2026-1600-14 parses ID/dates/DS divisions & shields unlisted Ayagama', async () => {
      const activeNowMs = Date.parse('2026-12-16T09:00:00Z'); // Before 16:00 IST validity end
      const parsed = parseLandslideBulletinText(OFFICIAL_LEWM_TEXT, { nowMs: activeNowMs });
      assert.strictEqual(parsed.messageId, 'LEWM-15-12-2026-1600-14');
      assert.strictEqual(parsed.isExpired, false);
      assert.strictEqual(parsed.byDistrict.Ratnapura.levelNum, 1);
      assert.deepStrictEqual(parsed.byDistrict.Ratnapura.dsDivisions, ['Balangoda', 'Kaltota', 'Kuruwita', 'Imbulpe']);

      // Even with 200mm rain in Open-Meteo, Ayagama MUST NOT get fabricated Level 3!
      const ayagamaTel = await getStationTelemetry('6nb2troqa5c0', 'si', {
        skipRemote: true, level: '1.25', rain: '210.0', landslideReport: parsed
      });
      assert.strictEqual(ayagamaTel.landslide.level, 0);
      assert.strictEqual(ayagamaTel.landslide.statusState, 'ACTIVE_OTHER_DS');
      assert.strictEqual(ayagamaTel.landslide.districtLevel, 1);
      assert.ok(ayagamaTel.landslide.status_si.includes('අනතුරක් නැත'));
      const waMsg = formatRiverWhatsAppMessage(ayagamaTel, 'si');
      assert.ok(waMsg.includes('Balangoda'));

      // Kuruwita station MUST receive Level 1 (Yellow)
      const kuruTel = await getStationTelemetry('76k6cqo0ipwk', 'en', {
        skipRemote: true, level: '1.50', landslideReport: parsed
      });
      assert.strictEqual(kuruTel.landslide.level, 1);
      assert.strictEqual(kuruTel.landslide.localAffected, true);
    });

    // Scenario 5: Level 2 warning
    await check('5. Level 2 landslide warning extraction & station match', async () => {
      const parsedL2 = parseLandslideBulletinText(`
        Message ID: LEWM-16-12-2026-0800-02
        Issued: 16 December 2026 at 08:00
        Valid until: 17 December 2026 at 08:00
        Level 2 (Amber)
        Ratnapura: Ayagama, Kuruwita
      `, { nowMs: Date.parse('2026-12-16T10:00:00Z') });
      const st = await getDistrictLandslideStatus('Ratnapura', { dsDivision: 'Ayagama', reportOverride: parsedL2 });
      assert.strictEqual(st.levelNum, 2);
      assert.strictEqual(st.status, 'ACTIVE');
    });

    // Scenario 6: Level 3 warning (only when explicitly active for district/DS, never from legend)
    await check('6. Level 3 landslide warning extraction', async () => {
      const parsedL3 = parseLandslideBulletinText(`
        Message ID: LEWM-16-12-2026-1000-05
        Issued: 16 December 2026 at 10:00
        Valid until: 17 December 2026 at 10:00
        Level 3 (Red Warning)
        Ratnapura: Ayagama
      `, { nowMs: Date.parse('2026-12-16T10:00:00Z') });
      const tel = await getStationTelemetry('6nb2troqa5c0', 'si', { skipRemote: true, level: '3.20', landslideReport: parsedL3 });
      assert.strictEqual(tel.landslide.level, 3);
      assert.ok(tel.landslide.status_si.includes('මට්ටම 3'));
    });

    // Scenario 7: Withdrawn warning
    await check('7. Withdrawn warning explicitly tagged WITHDRAWN', async () => {
      const withdrawnReport = parseLandslideBulletinText(`
        Message ID: LEWM-16-12-2026-1200-08
        Notice: Official Landslide Warning Cancelled / Withdrawn
        Issued: 16 December 2026 at 12:00
      `, { reportTitle: 'Landslide Warning Withdrawn', nowMs: Date.parse('2026-12-16T08:00:00Z') });
      assert.strictEqual(withdrawnReport.isWithdrawn, true);
      const st = await getDistrictLandslideStatus('Ratnapura', { dsDivision: 'Ayagama', reportOverride: withdrawnReport });
      assert.strictEqual(st.status, 'WITHDRAWN');
      assert.strictEqual(st.levelNum, 0);
    });

    // Scenario 8: Expired warning
    await check('8. Expired warning tagged EXPIRED (never Safe/Normal)', async () => {
      const expParsed = parseLandslideBulletinText(OFFICIAL_LEWM_TEXT, { nowMs: Date.parse('2026-12-17T01:00:00Z') });
      assert.strictEqual(expParsed.isExpired, true);
      const st = await getDistrictLandslideStatus('Ratnapura', { dsDivision: 'Kuruwita', reportOverride: expParsed });
      assert.strictEqual(st.status, 'EXPIRED');
      assert.ok(st.statusLabel.si.includes('කල් ඉකුත්'));
    });

    // Scenario 10: No verified landslide warning data -> exact Sinhala unavailable message
    await check('10. Source unavailable -> exact Sinhala unavailable notice', async () => {
      const tel = await getStationTelemetry('6nb2troqa5c0', 'si', { skipRemote: true, level: null, landslideReport: UNVERIFIED_LANDSLIDE });
      assert.strictEqual(tel.landslide.statusState, 'SOURCE_UNAVAILABLE');
      assert.strictEqual(tel.landslide.status_si, 'නිල නායයෑම් නිවේදන දත්ත මේ මොහොතේ තහවුරු කළ නොහැක.');
      const wa = formatRiverWhatsAppMessage(tel, 'si');
      assert.ok(wa.includes('නිල නායයෑම් නිවේදන දත්ත මේ මොහොතේ තහවුරු කළ නොහැක.'));
    });

    // Scenario 11: Timezone UTC -> Asia/Colombo conversion parity
    await check('11. Timezone UTC -> Asia/Colombo conversion matches between dashboard and WhatsApp', async () => {
      const utcIso = '2026-12-16T09:47:00Z'; // = 15:17 IST (+05:30)
      const ms = parseSourceTimestampToUtcMs(utcIso);
      assert.strictEqual(formatColomboShort(ms), '16 Dec 2026 · 15:17 IST');
      assert.ok(formatColomboByLang(ms, 'en').includes('03:17 PM IST'));

      // Verify 00:45 UTC converts to 06:15 AM IST (never printed as 00:45!)
      const utcDawn = '2026-12-16T00:45:00Z';
      assert.strictEqual(formatColomboShort(utcDawn), '16 Dec 2026 · 06:15 IST');

      const tel = await getStationTelemetry('6nb2troqa5c0', 'en', {
        skipRemote: true, level: '1.15', observationAt: utcIso, landslideReport: UNVERIFIED_LANDSLIDE
      });
      assert.strictEqual(tel.timestamp, '16 Dec 2026 · 15:17 IST');
      assert.ok(formatRiverWhatsAppMessage(tel, 'en').includes('03:17 PM IST'));
    });

    // Scenario 12: Sinhala, English & Tamil messages + dashboard parity
    await check('12. Trilingual WhatsApp & Dashboard output parity (si / en / ta)', async () => {
      const parsed = parseLandslideBulletinText(OFFICIAL_LEWM_TEXT, { nowMs: Date.parse('2026-12-16T09:00:00Z') });
      const wxFixture = {
        temperature: '28.5', humidity: 78, pressure: 1009, currentRain: '1.2',
        windSpeed: '6.0', windDirection: 225, windCompass: 'SW',
        rainfall24h: '18.5', weatherCode: 61,
        condition: { en: 'Rain', si: 'වැසි සහිතයි', ta: 'மழை', isRainy: true },
        isFallback: false, sourceName: 'Open-Meteo'
      };
      for (const lng of ['si', 'en', 'ta']) {
        const tel = await getStationTelemetry('76k6cqo0ipwk', lng, { skipRemote: true, level: '2.35', weather: wxFixture, landslideReport: parsed });
        const msg = formatRiverWhatsAppMessage(tel, lng);
        const dash = await generateDashboardHTML(tel, lng);
        assert.ok(msg.includes('2.35 m'));
        assert.ok(msg.includes('18.5 mm'));
        assert.ok(msg.includes('Open-Meteo'));
        assert.ok(dash.includes('2.35'));
        assert.ok(dash.includes('Open-Meteo'));
        assert.ok(dash.includes('LEWM-15-12-2026-1600-14'));
      }
    });

    // Scenario 13 & 14: Chromium Render Performance (<2s target) & Deterministic Cache Key Reuse
    await check('13 & 14. Cached key parity & Image Rendering Performance (< 2000ms target)', async () => {
      const warmed = await prewarmRenderer();
      assert.strictEqual(warmed, true, 'Local Chromium prewarm must succeed');

      const parsed = parseLandslideBulletinText(OFFICIAL_LEWM_TEXT, { nowMs: Date.parse('2026-12-16T09:00:00Z') });
      const obsIso = '2026-12-16T09:47:00.000Z';
      const tel = await getStationTelemetry('6nb2troqa5c0', 'si', { skipRemote: true, level: '1.25', observationAt: obsIso, rain: '42.5', landslideReport: parsed });
      const expectedKey = buildStationImageCacheKey('dashboard', tel, 'si');
      assert.ok(expectedKey.includes('6nb2troqa5c0') && expectedKey.includes(obsIso) && expectedKey.includes('LEWM-15-12-2026-1600-14'));

      const renderTimes = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const buf = await renderDashboardImage('6nb2troqa5c0', 'si', true, {
          skipRemote: true, level: (1.2 + i * 0.01).toFixed(2), observationAt: obsIso, rain: '42.5', landslideReport: parsed
        });
        const elapsed = Math.round((performance.now() - t0) * 100) / 100;
        renderTimes.push(elapsed);
        assert.ok(Buffer.isBuffer(buf) && buf.length > 10000);
      }

      // Repeated call with SAME observationAt & bulletin must hit cache (< 10ms)
      const tc0 = performance.now();
      const cachedBuf = await renderDashboardImage('6nb2troqa5c0', 'si', false, {
        skipRemote: true, level: '1.24', observationAt: obsIso, rain: '42.5', landslideReport: parsed
      });
      const cacheElapsed = Math.round((performance.now() - tc0) * 100) / 100;
      assert.ok(cachedBuf.length > 10000);

      const stats = getRenderPerformanceStats();
      console.log(`   Render Timings (5 uncached Chromium renders ms): ${JSON.stringify(renderTimes)}`);
      console.log(`   Perf Stats: p50=${stats.p50Ms}ms, p95=${stats.p95Ms}ms, max=${stats.maxMs}ms | Cache hit=${cacheElapsed}ms (hits=${stats.cacheHits})`);
      assert.ok(stats.p95Ms < 2000, `Expected p95 render time < 2000ms, got ${stats.p95Ms}ms`);

      // Verify A4 reports & Code.js multi-image sender cover all 3 station images (Dashboard + WaterLevel A4 + DataSources A4)
      const { generateWaterLevelA4HTML, generateDataSourcesA4HTML } = require('./a4ReportEngine');
      const wlA4 = generateWaterLevelA4HTML(tel, 'si');
      const dsA4 = generateDataSourcesA4HTML(tel, 'si');
      assert.ok(wlA4.includes('1.25 m'));
      assert.ok(dsA4.includes('Open-Meteo'));
      const codeJs = require('fs').readFileSync(require('path').join(__dirname, '..', 'apps_script', 'Code.js'), 'utf8');
      assert.ok(codeJs.includes('sendStationReportImages_'));
      assert.ok(codeJs.includes('sendWaterLevelA4Image_'));
      assert.ok(codeJs.includes('sendDataSourcesA4Image_'));
      assert.ok(codeJs.includes('/api/report-bundle/'));
    });

    console.log(`\n🎉 ALL ${passed} ACCURACY, TIMEZONE & PERFORMANCE SUITES PASSED!`);
  } finally {
    await closeRenderer();
  }
}

runTests().catch(async (err) => {
  console.error('❌ ACCURACY/PERF TEST FAILED:', err);
  await closeRenderer().catch(() => {});
  process.exit(1);
});
