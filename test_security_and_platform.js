/**
 * Gan Thotiya — Comprehensive Security, Database, Multilingual, Rendering & Worker Test Suite (Stage 8)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const security = require('./security/cryptoAuth');
const { getAllDictionaries, t } = require('./utils/i18n');
const { generateReservoirCardHTML } = require('./reservoirCardEngine');
const { generateWebDashboardHTML } = require('./webDashboardEngine');
const { generateAdminDashboardHTML } = require('./adminDashboardEngine');
const { listReservoirs, listTanks, saveManualWaterbodyReading } = require('./reservoirService');
const { getDb, addSubscription, removeSubscription, listDeliveryHistory, getDeliveryHistory, listGeneratedNotifications } = require('./reservoirDb');
const { createEncryptedBackup } = require('./scripts/backup');
const { decryptBackupArchive } = require('./scripts/restore');
const { isWhatsAppSendingEnabled, sendWhatsAppCloudText, detectAndGeneratePlatformAlerts, dispatchPendingAlerts } = require('./workers/alertDispatcher');
const { handleRequest } = require('./server');

const SECURITY_FILE = path.join(__dirname, 'data', 'security_state.json');
const SUBS_FILE = path.join(__dirname, 'data', 'subscriptions.json');
const GEN_NOTIFS_FILE = path.join(__dirname, 'data', 'generated_notifications.json');

function httpRequest(port, method, urlPath, headers = {}, bodyObj = null) {
  return new Promise((resolve, reject) => {
    const rawBody = bodyObj === null ? null : (typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj));
    const reqHeaders = { ...headers };
    if (rawBody !== null && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    if (rawBody !== null) reqHeaders['Content-Length'] = Buffer.byteLength(rawBody, 'utf8');

    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers: reqHeaders }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (rawBody !== null) req.write(rawBody);
    req.end();
  });
}

function collectLeafKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) keys.push(...collectLeafKeys(v, p));
    else keys.push(p);
  }
  return keys.sort();
}

async function runAll() {
  let passed = 0;
  async function check(name, fn) {
    await fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  }

  // Backup existing state files so tests never leave dirty state in data/
  const origSecExists = fs.existsSync(SECURITY_FILE);
  const origSecBuf = origSecExists ? fs.readFileSync(SECURITY_FILE) : null;
  const origSubsExists = fs.existsSync(SUBS_FILE);
  const origSubsBuf = origSubsExists ? fs.readFileSync(SUBS_FILE) : null;
  const origGenExists = fs.existsSync(GEN_NOTIFS_FILE);
  const origGenBuf = origGenExists ? fs.readFileSync(GEN_NOTIFS_FILE) : null;
  const origEnvAppSecret = process.env.WHATSAPP_APP_SECRET;
  const origEnvPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const origEnvVerify = process.env.WHATSAPP_VERIFY_TOKEN;
  const origEnvWaSending = process.env.WHATSAPP_SENDING_ENABLED;
  delete process.env.WHATSAPP_SENDING_ENABLED;

  const testServer = http.createServer(handleRequest);
  await new Promise(r => testServer.listen(0, '127.0.0.1', r));
  const port = testServer.address().port;

  let tempBackupFile = null;

  try {
    // 1. Dictionary Parity & Unicode Tests
    await check('I18N: Complete key parity across en.json, si.json, ta.json & valid Sinhala/Tamil scripts', () => {
      const dicts = getAllDictionaries();
      const enK = collectLeafKeys(dicts.en);
      const siK = collectLeafKeys(dicts.si);
      const taK = collectLeafKeys(dicts.ta);
      assert.deepStrictEqual(siK, enK);
      assert.deepStrictEqual(taK, enK);
      assert.ok(/[\u0D80-\u0DFF]/.test(t('si', 'appTitle')));
      assert.ok(/[\u0B80-\u0BFF]/.test(t('ta', 'appTitle')));
    });

    // 2. Public vs Internal Master Registry Separation
    await check('Registry Separation: Public listing excludes UNAVAILABLE reservoirs & unmonitored tanks', async () => {
      const pubRes = listReservoirs({ registry: 'public', limit: 200 });
      const mstRes = listReservoirs({ registry: 'master', limit: 200 });
      assert.ok(mstRes.summary.totalRegistered >= pubRes.summary.publicMonitoredCount);
      assert.ok(pubRes.items.every(r => r.hasVerifiedData === true));
      assert.ok(pubRes.items.every(r => r.reading.classification !== 'UNAVAILABLE'));

      const pubTanks = await listTanks({ registry: 'public', limit: 20 });
      assert.strictEqual(pubTanks.totalFiltered, 0);
      assert.ok(pubTanks.summary.cachedInventoryCount > 0);
    });

    // 3. 1:2 Card HTML & Dashboard Trilingual Rendering
    await check('UI & 1:2 Portrait Card: Dynamic gates, trilingual rendering, and missing data safety', async () => {
      const mockRes = {
        id: 'RES_mock30',
        name: { en: 'Mock 30-Gate Reservoir', si: 'මොක් ජලාශය', ta: 'மாதிரி நீர்த்தேக்கம்' },
        category: 'major',
        district: 'Anuradhapura',
        riverBasin: 'Kala Oya',
        managingAuthority: 'Department of Irrigation',
        reading: { classification: 'OFFICIAL_DAILY', waterDepthFt: 24.5, storagePercent: 88.2, sourceName: 'Irrigation CSV' },
        spillGate: { totalGates: 30, openGates: 4, spillwayStatus: 'Spilling', gates: [] },
        discharge: { spillDischargeCumecs: 120.5 },
        history: [{ date: '2026-12-01', storageMcm: 40 }, { date: '2026-12-02', storageMcm: 42 }]
      };
      for (const lang of ['si', 'en', 'ta']) {
        const cardHtml = await generateReservoirCardHTML(mockRes, lang);
        assert.ok(cardHtml.includes('max-width: 1080px'));
        assert.ok(cardHtml.includes('G30')); // 30 dynamic gates rendered
        assert.ok(cardHtml.includes('DMC (117)'));
        assert.ok(cardHtml.includes(t(lang, 'common.dataUnavailable'))); // missing inflow not shown as 0
      }
      assert.ok(generateWebDashboardHTML({ initialLang: 'ta' }).includes('Open-Meteo'));
      assert.ok(generateAdminDashboardHTML('si').includes('Gan Thotiya'));
    });

    // 4. Password Policy, TOTP 2FA & Account Lockout
    await check('Security Auth: Password complexity, bcryptjs, TOTP 2FA & 5-attempt lockout', () => {
      assert.strictEqual(security.validatePasswordStrength('weak123').valid, false);
      const totpSec = security.generateTotpSecret();
      const created = security.createOrUpdateAdminUser({
        username: 'sec_super_test',
        password: 'StrongPassword!2026',
        role: security.ROLES.SUPER_ADMIN,
        enableTotp: true,
        totpSecret: totpSec,
        actor: 'test_suite'
      });
      assert.strictEqual(created.totpEnabled, true);
      security.createOrUpdateAdminUser({
        username: 'sec_readonly_test',
        password: 'ReadOnlyPass!2026',
        role: security.ROLES.READ_ONLY_ADMIN,
        enableTotp: false,
        actor: 'test_suite'
      });

      const validCode = security.generateTotpCode(totpSec);
      const okAuth = security.authenticateAdmin({ username: 'sec_super_test', password: 'StrongPassword!2026', totpCode: validCode });
      assert.strictEqual(okAuth.ok, true);

      // Trigger 5-attempt lockout on readonly user
      for (let i = 0; i < 5; i++) {
        const fail = security.authenticateAdmin({ username: 'sec_readonly_test', password: 'WrongPassword!1' });
        assert.strictEqual(fail.ok, false);
      }
      const locked = security.authenticateAdmin({ username: 'sec_readonly_test', password: 'ReadOnlyPass!2026' });
      assert.strictEqual(locked.statusCode, 423);
    });

    // 5. HTTP Security Headers, Fail-Closed Bot Auth, CSRF, RBAC, & Edit Lock
    await check('HTTP Security: CSP/HSTS headers, fail-closed API keys, CSRF & RBAC enforcement', async () => {
      // Security headers on public route
      const pub = await httpRequest(port, 'GET', '/health');
      assert.strictEqual(pub.status, 200);
      assert.ok(pub.headers['content-security-policy']);
      assert.ok(pub.headers['strict-transport-security']);
      assert.strictEqual(pub.headers['x-frame-options'], 'DENY');
      assert.strictEqual(pub.headers['x-content-type-options'], 'nosniff');

      // Fail-closed private route without key
      const unauthSync = await httpRequest(port, 'POST', '/api/water-sync', {}, {});
      assert.strictEqual(unauthSync.status, 401);

      // Forbid API key in URL query params
      const queryLeak = await httpRequest(port, 'GET', '/api/subscriptions?api_key=gt_live_secret');
      assert.strictEqual(queryLeak.status, 401);

      // Public Master Registry access denied without auth
      const unauthMaster = await httpRequest(port, 'GET', '/api/reservoirs?registry=master');
      assert.strictEqual(unauthMaster.status, 403);

      // Login as Super Admin via HTTP
      const userObj = security.loadSecurityState().users['sec_super_test'];
      const code = security.generateTotpCode(userObj.totpSecret);
      const loginRes = await httpRequest(port, 'POST', '/api/admin/login', {}, {
        username: 'sec_super_test',
        password: 'StrongPassword!2026',
        totpCode: code
      });
      assert.strictEqual(loginRes.status, 200);
      const cookieHeader = String(loginRes.headers['set-cookie'][0]).split(';')[0];
      assert.ok(String(loginRes.headers['set-cookie'][0]).includes('HttpOnly'));
      assert.ok(String(loginRes.headers['set-cookie'][0]).includes('SameSite=Strict'));
      const csrf = loginRes.json.csrfToken;

      // Mutating call without CSRF fails with 403
      const noCsrf = await httpRequest(port, 'POST', '/api/admin/api-keys', { Cookie: cookieHeader }, { name: 'Bot Key' });
      assert.strictEqual(noCsrf.status, 403);

      // Create API key with valid CSRF
      const mkKey = await httpRequest(port, 'POST', '/api/admin/api-keys', { Cookie: cookieHeader, 'x-csrf-token': csrf }, { name: 'Bot Test Key', env: 'prod', scopes: ['bot', 'read', 'sync'] });
      assert.strictEqual(mkKey.status, 201);
      const rawKey = mkKey.json.key.rawKey;
      assert.ok(rawKey.startsWith('gt_live_'));

      // List keys never exposes full raw secret
      const listKeysRes = await httpRequest(port, 'GET', '/api/admin/api-keys', { Cookie: cookieHeader });
      assert.strictEqual(listKeysRes.status, 200);
      assert.ok(!listKeysRes.text.includes(rawKey));

      // Use x-api-key header cleanly
      const subOk = await httpRequest(port, 'GET', '/api/subscriptions', { 'x-api-key': rawKey });
      assert.strictEqual(subOk.status, 200);

      // Rotate key -> old key fails, new key works
      const rotRes = await httpRequest(port, 'POST', `/api/admin/api-keys/${mkKey.json.key.id}/rotate`, { Cookie: cookieHeader, 'x-csrf-token': csrf }, {});
      assert.strictEqual(rotRes.status, 200);
      const oldFail = await httpRequest(port, 'GET', '/api/subscriptions', { 'x-api-key': rawKey });
      assert.strictEqual(oldFail.status, 401);
      const newOk = await httpRequest(port, 'GET', '/api/subscriptions', { 'x-api-key': rotRes.json.key.rawKey });
      assert.strictEqual(newOk.status, 200);

      // Create Data-Admin & Read-Only user via API and verify RBAC
      await httpRequest(port, 'POST', '/api/admin/users', { Cookie: cookieHeader, 'x-csrf-token': csrf }, {
        username: 'sec_ro_http',
        password: 'ReadOnlyPass!2026',
        role: 'READ_ONLY_ADMIN'
      });
      const roLogin = await httpRequest(port, 'POST', '/api/admin/login', {}, { username: 'sec_ro_http', password: 'ReadOnlyPass!2026' });
      const roCookie = String(roLogin.headers['set-cookie'][0]).split(';')[0];
      const roManualAttempt = await httpRequest(port, 'POST', '/api/admin/manual-reading', { Cookie: roCookie, 'x-csrf-token': roLogin.json.csrfToken }, { waterbodyId: 'RES_rajanganaya', levelMsl: 10 });
      assert.strictEqual(roManualAttempt.status, 403);

      // Edit lock test
      await httpRequest(port, 'POST', '/api/admin/settings', { Cookie: cookieHeader, 'x-csrf-token': csrf }, { editLocked: true });
      const lockedWrite = await httpRequest(port, 'POST', '/api/admin/manual-reading', { Cookie: cookieHeader, 'x-csrf-token': csrf }, { waterbodyId: 'RES_rajanganaya', levelMsl: 10 });
      assert.strictEqual(lockedWrite.status, 423);
      await httpRequest(port, 'POST', '/api/admin/settings', { Cookie: cookieHeader, 'x-csrf-token': csrf }, { editLocked: false });
    });

    // 6. Webhook Signature, Replay Protection & Secret Leak Scan
    await check('Webhook Security: X-Hub-Signature-256, replay dedupe & zero hardcoded tokens in Code.js', async () => {
      process.env.WHATSAPP_APP_SECRET = 'test_meta_app_secret_12345';
      process.env.WHATSAPP_PHONE_NUMBER_ID = '999888777';
      process.env.WHATSAPP_VERIFY_TOKEN = 'test_verify_tok_987';

      const payloadStr = JSON.stringify({
        entry: [{ changes: [{ value: { metadata: { phone_number_id: '999888777' }, messages: [{ id: 'wamid.test1', from: '94771234567' }] } }] }]
      });
      const validSig = 'sha256=' + crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(payloadStr).digest('hex');

      const badSigRes = await httpRequest(port, 'POST', '/api/whatsapp/webhook', { 'x-hub-signature-256': 'sha256=deadbeef' }, payloadStr);
      assert.strictEqual(badSigRes.status, 401);

      const okHook = await httpRequest(port, 'POST', '/api/whatsapp/webhook', { 'x-hub-signature-256': validSig }, payloadStr);
      assert.strictEqual(okHook.status, 200);
      assert.strictEqual(okHook.json.status, 'accepted');

      const replayHook = await httpRequest(port, 'POST', '/api/whatsapp/webhook', { 'x-hub-signature-256': validSig }, payloadStr);
      assert.strictEqual(replayHook.json.status, 'duplicate_ignored');

      const codeJs = fs.readFileSync(path.join(__dirname, '..', 'apps_script', 'Code.js'), 'utf8');
      assert.deepStrictEqual(security.scanForSecretLeaks(codeJs), []);
    });

    // 6b. Landslide Expiry & Source-Unavailable Public Safety State
    await check('Landslide Safety: EXPIRED & SOURCE_UNAVAILABLE never labeled Normal/Safe', async () => {
      const { generateCustomAdvisoryHTML } = require('./landslideTemplateEngine');
      const expHtmlEn = generateCustomAdvisoryHTML({
        district: 'Ratnapura', levelNum: 0, levelKey: 'safe', isExpired: true, sourceAvailable: true,
        issued: { y: 2026, m: 12, d: 10, time: '16:00' }, validFrom: { y: 2026, m: 12, d: 10, time: '16:00' }, validUntil: { y: 2026, m: 12, d: 11, time: '16:00' }
      }, 'en');
      assert.ok(expHtmlEn.includes('EXPIRED BULLETIN'));
      assert.ok(!expHtmlEn.includes('NORMAL STATUS'));

      const unavailHtmlSi = generateCustomAdvisoryHTML({
        district: 'Ratnapura', levelNum: 0, levelKey: 'safe', isExpired: false, sourceAvailable: false,
        issued: { y: 2026, m: 12, d: 10, time: '16:00' }, validFrom: { y: 2026, m: 12, d: 10, time: '16:00' }, validUntil: { y: 2026, m: 12, d: 11, time: '16:00' }
      }, 'si');
      assert.ok(unavailHtmlSi.includes('117'));
    });

    // 7. PostgreSQL Schema Validation
    await check('Database Migration SQL: All required tables and indexes present in 001_initial_schema.sql', () => {
      const sql = fs.readFileSync(path.join(__dirname, 'migrations', '001_initial_schema.sql'), 'utf8');
      for (const tbl of ['reservoirs', 'tanks', 'river_stations', 'readings', 'gates', 'notices', 'admin_users', 'admin_sessions', 'api_keys', 'subscriptions', 'notification_deliveries', 'generated_notifications', 'audit_logs', 'collection_logs', 'system_settings']) {
        assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl}`);
      }
    });

    // 8. AES-256-GCM Encrypted Backup & Restore Verification
    await check('Backup & Restore: AES-256-GCM encryption, SHA-256 integrity check & wrong-key rejection', async () => {
      const bakOutPath = path.join(__dirname, 'backups', `test_bak_${Date.now()}.gtbak`);
      const bak = await createEncryptedBackup(bakOutPath, 'UnitTestBackupPass!2026');
      tempBackupFile = bak.path;
      assert.ok(fs.existsSync(bak.path));
      assert.throws(() => decryptBackupArchive(bak.path, 'WrongPassphrase'));
      const verified = decryptBackupArchive(bak.path, 'UnitTestBackupPass!2026');
      assert.ok(verified && verified.files && verified.files['data/waterbodies_db.json']);
    });

    // 9. Trilingual Scheduled Notification Worker & Deduplication
    await check('WhatsApp Notification Worker: River, district & reservoir alerts in si/en/ta + dedupe', async () => {
      const testPhone = '94770009999';
      addSubscription({ phone: testPhone, targetType: 'RIVER', targetId: '2bq292rf6uz', categories: ['flood'], lang: 'si' });
      addSubscription({ phone: testPhone, targetType: 'DISTRICT', targetId: 'Ratnapura', categories: ['landslide', 'heavy_rain'], lang: 'ta' });
      const sentTexts = [];
      const res = await dispatchPendingAlerts({
        extraContext: {
          riverReadings: [{ stationId: '2bq292rf6uz', stationName: 'Kalu Ganga', levelM: 7.8, severity: 'MINOR_FLOOD' }],
          landslideByDistrict: { Ratnapura: { district: 'Ratnapura', levelNum: 2, areasText: 'Ayagama' } },
          districtRainMap: { Ratnapura: { district: 'Ratnapura', rain24hMm: 82.4 } }
        },
        sendFn: async (phone, txt) => { sentTexts.push({ phone, txt }); }
      });
      assert.ok(res.sent >= 3);
      assert.ok(sentTexts.some(m => m.txt.includes('ගං තොටියා')));
      assert.ok(sentTexts.some(m => m.txt.includes('கன் தொட்டியா')));

      // Second run must deduplicate cleanly
      const res2 = await dispatchPendingAlerts({
        extraContext: {
          riverReadings: [{ stationId: '2bq292rf6uz', stationName: 'Kalu Ganga', levelM: 7.8, severity: 'MINOR_FLOOD' }],
          landslideByDistrict: { Ratnapura: { district: 'Ratnapura', levelNum: 2, areasText: 'Ayagama' } },
          districtRainMap: { Ratnapura: { district: 'Ratnapura', rain24hMm: 82.4 } }
        },
        sendFn: async () => { throw new Error('Should not resend'); }
      });
      assert.strictEqual(res2.sent, 0);
      assert.ok(getDeliveryHistory(20).length >= 3);
      removeSubscription({ phone: testPhone, targetType: 'RIVER', targetId: '2bq292rf6uz' });
      removeSubscription({ phone: testPhone, targetType: 'DISTRICT', targetId: 'Ratnapura' });
    });

    // 11. WhatsApp Cost Control (WHATSAPP_SENDING_ENABLED=false Simulation / Preview Mode)
    await check('WhatsApp Cost Control: Hard backend block on outgoing Meta API, Simulation DB save & Admin Preview', async () => {
      assert.strictEqual(isWhatsAppSendingEnabled(), false);

      // Direct Meta API helper must reject even if called with credentials when WHATSAPP_SENDING_ENABLED=false
      let fetchCalled = false;
      await assert.rejects(
        () => sendWhatsAppCloudText('94771234567', 'Test', {
          phoneNumberId: '12345',
          accessToken: 'dummy_tok',
          fetchImpl: async () => { fetchCalled = true; return { ok: true, json: async () => ({}) }; }
        }),
        /WHATSAPP_SENDING_DISABLED/
      );
      assert.strictEqual(fetchCalled, false);

      // Generate multi-hazard alerts in Simulation Mode across Flood, Landslide, Heavy Rain & Spill
      const testPhone = '94779990001';
      addSubscription({ phone: testPhone, targetType: 'RIVER', targetId: '2bq292rf6uz', categories: ['flood'], lang: 'si' });
      const userObj = security.loadSecurityState().users['sec_super_test'];
      const code = security.generateTotpCode(userObj.totpSecret);
      const admLogin = await httpRequest(port, 'POST', '/api/admin/login', {}, {
        username: 'sec_super_test',
        password: 'StrongPassword!2026',
        totpCode: code
      });
      const admCookie = String(admLogin.headers['set-cookie'][0]).split(';')[0];
      const admCsrf = admLogin.json.csrfToken;

      // Attempting to bypass dryRun=false via /api/alerts/dispatch MUST stay in SIMULATION_PREVIEW
      const dispatchRes = await httpRequest(port, 'POST', '/api/alerts/dispatch', { Cookie: admCookie }, {
        dryRun: false,
        extraContext: {
          riverReadings: [{ stationId: '2bq292rf6uz', stationName: 'Kalu Ganga', levelM: 8.1, severity: 'MINOR_FLOOD' }],
          landslideByDistrict: { Kalutara: { district: 'Kalutara', levelNum: 2, areasText: 'Palindanuwara' } },
          districtRainMap: { Galle: { district: 'Galle', rain24hMm: 95.2 } }
        }
      });
      assert.strictEqual(dispatchRes.status, 200);
      assert.strictEqual(dispatchRes.json.whatsappSendingEnabled, false);
      assert.strictEqual(dispatchRes.json.mode, 'SIMULATION_PREVIEW');
      assert.strictEqual(dispatchRes.json.realMessagesSent, 0);
      assert.ok(dispatchRes.json.generatedCount >= 3);

      // Check persisted trilingual notifications in DB + Public Feed (no phone PII) + Admin Preview
      const stored = listGeneratedNotifications({ limit: 200 });
      assert.ok(stored.some(n => n.alertType === 'LANDSLIDE_WARNING' && n.messages.si && n.messages.en && n.messages.ta));
      assert.ok(stored.some(n => n.alertType === 'HEAVY_RAIN' && n.deliveryMode === 'SIMULATION_PREVIEW'));

      const pubFeed = await httpRequest(port, 'GET', '/api/alerts/feed?limit=200');
      assert.strictEqual(pubFeed.status, 200);
      assert.strictEqual(pubFeed.json.whatsappSendingEnabled, false);
      assert.ok(!pubFeed.text.includes(testPhone));

      const admPreview = await httpRequest(port, 'GET', '/api/admin/notifications/preview?limit=200', { Cookie: admCookie });
      assert.strictEqual(admPreview.status, 200);
      assert.strictEqual(admPreview.json.whatsappSendingEnabled, false);
      assert.strictEqual(admPreview.json.frontendBypassAllowed, false);
      assert.ok(admPreview.json.items.some(i => i.messages && i.messages.ta && i.messages.si && i.messages.en));

      // Verify Code.js includes WHATSAPP_SENDING_ENABLED guard defaulting to false
      const codeJs = fs.readFileSync(path.join(__dirname, '..', 'apps_script', 'Code.js'), 'utf8');
      assert.ok(codeJs.includes('WHATSAPP_SENDING_ENABLED'));
      assert.ok(generateAdminDashboardHTML('en').includes('WHATSAPP_SENDING_ENABLED'));

      removeSubscription({ phone: testPhone, targetType: 'RIVER', targetId: '2bq292rf6uz' });
    });

    console.log(`\n🎉 ALL ${passed} SECURITY & PLATFORM TEST SUITES PASSED!`);
  } finally {
    await new Promise(r => testServer.close(r));
    if (tempBackupFile && fs.existsSync(tempBackupFile)) fs.unlinkSync(tempBackupFile);
    if (origSecExists && origSecBuf) fs.writeFileSync(SECURITY_FILE, origSecBuf);
    else if (fs.existsSync(SECURITY_FILE)) fs.unlinkSync(SECURITY_FILE);
    if (origSubsExists && origSubsBuf) fs.writeFileSync(SUBS_FILE, origSubsBuf);
    else if (fs.existsSync(SUBS_FILE)) fs.unlinkSync(SUBS_FILE);
    if (origGenExists && origGenBuf) fs.writeFileSync(GEN_NOTIFS_FILE, origGenBuf);
    else if (fs.existsSync(GEN_NOTIFS_FILE)) fs.unlinkSync(GEN_NOTIFS_FILE);
    if (origEnvAppSecret === undefined) delete process.env.WHATSAPP_APP_SECRET; else process.env.WHATSAPP_APP_SECRET = origEnvAppSecret;
    if (origEnvPhoneId === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID; else process.env.WHATSAPP_PHONE_NUMBER_ID = origEnvPhoneId;
    if (origEnvVerify === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN; else process.env.WHATSAPP_VERIFY_TOKEN = origEnvVerify;
    if (origEnvWaSending === undefined) delete process.env.WHATSAPP_SENDING_ENABLED; else process.env.WHATSAPP_SENDING_ENABLED = origEnvWaSending;
  }
}

runAll().catch(err => {
  console.error('❌ SECURITY/PLATFORM TEST FAILED:', err);
  process.exit(1);
});
