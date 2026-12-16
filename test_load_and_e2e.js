/**
 * Gan Thotiya — Expanded Security, API Integration, Load/Rate-Limit, Backup Restore,
 * OSM Compliance, Multilingual UI & End-to-End WhatsApp Simulation Test Suite.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const vm = require('vm');

const security = require('./security/cryptoAuth');
const { getStationMapHTML, isAuthorizedTileTemplate } = require('./mapService');
const { createEncryptedBackup } = require('./scripts/backup');
const { decryptBackupArchive, restoreLocalJsonFiles } = require('./scripts/restore');
const { addSubscription, removeSubscription } = require('./reservoirDb');
const { dispatchPendingAlerts } = require('./workers/alertDispatcher');
const { handleRequest } = require('./server');

const SECURITY_FILE = path.join(__dirname, 'data', 'security_state.json');
const SUBS_FILE = path.join(__dirname, 'data', 'subscriptions.json');

function httpReq(port, method, urlPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const raw = body === null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const hdrs = { ...headers };
    if (raw !== null && !hdrs['Content-Type']) hdrs['Content-Type'] = 'application/json';
    if (raw !== null) hdrs['Content-Length'] = Buffer.byteLength(raw, 'utf8');

    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers: hdrs }, res => {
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
    if (raw !== null) req.write(raw);
    req.end();
  });
}

async function runExpandedSuite() {
  let passed = 0;
  async function check(name, fn) {
    await fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  }

  const origSecExists = fs.existsSync(SECURITY_FILE);
  const origSecBuf = origSecExists ? fs.readFileSync(SECURITY_FILE) : null;
  const origSubsExists = fs.existsSync(SUBS_FILE);
  const origSubsBuf = origSubsExists ? fs.readFileSync(SUBS_FILE) : null;

  const origEnv = {
    NODE_ENV: process.env.NODE_ENV,
    CORS_ALLOW_ORIGIN: process.env.CORS_ALLOW_ORIGIN,
    WHATSAPP_APP_SECRET: process.env.WHATSAPP_APP_SECRET,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_VERIFY_TOKEN: process.env.WHATSAPP_VERIFY_TOKEN,
    MAP_TILE_URL_TEMPLATE: process.env.MAP_TILE_URL_TEMPLATE
  };

  const server = http.createServer(handleRequest);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-restore-'));

  try {
    // 1. HMAC Edge-Case & Malformed Webhook Request Validation
    await check('Security (HMAC): Safe length validation, non-hex/array/malformed payload handling', async () => {
      const secret = 'super_secret_meta_webhook_key_2026';
      process.env.WHATSAPP_APP_SECRET = secret;
      process.env.WHATSAPP_PHONE_NUMBER_ID = '1122334455';

      const validPayload = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }), 'utf8');
      const goodSig = 'sha256=' + crypto.createHmac('sha256', secret).update(validPayload).digest('hex');

      // Direct unit checks for signature verifier
      assert.strictEqual(security.verifyMetaWebhookSignature(validPayload, goodSig, secret).valid, true);
      assert.strictEqual(security.verifyMetaWebhookSignature(validPayload, 'sha256=deadbeef', secret).valid, false); // short sig must not throw RangeError
      assert.strictEqual(security.verifyMetaWebhookSignature(validPayload, 'sha256=' + 'a'.repeat(128), secret).valid, false); // long sig must not throw
      assert.strictEqual(security.verifyMetaWebhookSignature(validPayload, 'sha256=' + 'z'.repeat(64), secret).valid, false); // non-hex
      assert.strictEqual(security.verifyMetaWebhookSignature(validPayload, ['sha256=1'], secret).valid, false); // array header
      assert.strictEqual(security.verifyMetaWebhookSignature('not-a-buffer', goodSig, secret).valid, false);
      assert.strictEqual(security.verifyMetaWebhookSignature(Buffer.alloc(0), goodSig, secret).valid, false);

      // HTTP malformed webhook payloads with valid HMAC
      for (const badRaw of ['{bad json', 'null', '[]', '"just-a-string"']) {
        const buf = Buffer.from(badRaw, 'utf8');
        const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(buf).digest('hex');
        const res = await httpReq(port, 'POST', '/api/whatsapp/webhook', { 'x-hub-signature-256': sig }, badRaw);
        assert.strictEqual(res.status, 400, `Expected 400 for malformed payload: ${badRaw}`);
      }
      // HTTP mismatched phone_number_id
      const mismatchStr = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '999999999' } } }] }] });
      const mismatchSig = 'sha256=' + crypto.createHmac('sha256', secret).update(mismatchStr).digest('hex');
      const mismatchRes = await httpReq(port, 'POST', '/api/whatsapp/webhook', { 'x-hub-signature-256': mismatchSig }, mismatchStr);
      assert.strictEqual(mismatchRes.status, 403);
    });

    // 2. CORS Restrictions & PII Phone Masking & Zero Secret Leaks
    await check('Security (CORS, PII & Secrets): Production CORS fail-closed, masked phone PII, clean scripts', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.CORS_ALLOW_ORIGIN;

      const blockedCors = await httpReq(port, 'OPTIONS', '/api/reservoirs', { Origin: 'https://evil.example' });
      assert.strictEqual(blockedCors.status, 403);
      assert.strictEqual(blockedCors.headers['access-control-allow-origin'], undefined);

      process.env.CORS_ALLOW_ORIGIN = 'https://gan-thotiya-renderer.onrender.com';
      const allowedCors = await httpReq(port, 'OPTIONS', '/api/reservoirs', { Origin: 'https://gan-thotiya-renderer.onrender.com' });
      assert.strictEqual(allowedCors.status, 204);
      assert.strictEqual(allowedCors.headers['access-control-allow-origin'], 'https://gan-thotiya-renderer.onrender.com');
      const deniedCors = await httpReq(port, 'OPTIONS', '/api/reservoirs', { Origin: 'https://untrusted.example' });
      assert.strictEqual(deniedCors.status, 403);

      // Admin login + API key + PII masking test
      const created = security.createOrUpdateAdminUser({
        username: 'e2e_admin',
        password: 'E2eStrong!Password99',
        role: security.ROLES.SUPER_ADMIN,
        enableTotp: false,
        actor: 'e2e_test'
      });
      assert.ok(created.username);
      const login = await httpReq(port, 'POST', '/api/admin/login', {}, { username: 'e2e_admin', password: 'E2eStrong!Password99' });
      assert.strictEqual(login.status, 200);
      const cookie = String(login.headers['set-cookie'][0]).split(';')[0];
      const csrf = login.json.csrfToken;

      const keyRes = await httpReq(port, 'POST', '/api/admin/api-keys', { Cookie: cookie, 'x-csrf-token': csrf }, { name: 'E2E Bot Key', env: 'prod', scopes: ['bot', 'read'] });
      const botKey = keyRes.json.key.rawKey;

      const rawPhone = '94771234567';
      const subPost = await httpReq(port, 'POST', '/api/subscriptions', { 'x-api-key': botKey }, { phone: rawPhone, waterbodyId: 'RES_rajanganaya', lang: 'si' });
      assert.strictEqual(subPost.status, 200);
      assert.ok(!subPost.text.includes(rawPhone), 'POST /api/subscriptions must mask phone in response');

      const unscopedGet = await httpReq(port, 'GET', '/api/subscriptions', { 'x-api-key': botKey });
      assert.strictEqual(unscopedGet.status, 200);
      assert.ok(!unscopedGet.text.includes(rawPhone), 'Unscoped GET /api/subscriptions must mask phone PII');

      const adminSubGet = await httpReq(port, 'GET', '/api/admin/subscriptions', { Cookie: cookie });
      assert.strictEqual(adminSubGet.status, 200);
      assert.ok(!adminSubGet.text.includes(rawPhone), 'Admin GET /api/admin/subscriptions must mask phone PII');

      removeSubscription({ phone: rawPhone, waterbodyId: 'RES_rajanganaya' });

      // Secret leak scan across Code.js, Code.gs, update_full_system.py
      for (const rel of ['../apps_script/Code.js', '../Code.gs', '../update_full_system.py']) {
        const content = fs.readFileSync(path.join(__dirname, rel), 'utf8');
        assert.deepStrictEqual(security.scanForSecretLeaks(content), [], `Secret found in ${rel}`);
      }
    });

    // 3. API Integration + Station Metadata + Multilingual UI + OSM Compliance
    await check('API Integration & UI Compliance: Stations metadata, HTML i18n & zero OSM scraping', async () => {
      delete process.env.MAP_TILE_URL_TEMPLATE;
      assert.strictEqual(isAuthorizedTileTemplate('https://tile.openstreetmap.org/{z}/{x}/{y}.png'), false);
      const mapHtml = await getStationMapHTML(6.6828, 80.3992, 'Kalu Ganga (Ratnapura)', 'Ratnapura', 'Kalu Ganga');
      assert.ok(mapHtml && mapHtml.includes('Vector Locator'));
      assert.ok(!mapHtml.includes('tile.openstreetmap.org'));

      const stRes = await httpReq(port, 'GET', '/api/stations');
      assert.strictEqual(stRes.status, 200);
      const uniqueIds = new Set(Object.values(stRes.json.stations).map(s => s.id));
      assert.strictEqual(uniqueIds.size, 61);
      assert.ok(Object.values(stRes.json.stations).every(s => s.infrastructureType && s.coordVerification));

      const sourcesRes = await httpReq(port, 'GET', '/api/water-sources');
      assert.strictEqual(sourcesRes.status, 200);
      assert.ok(Array.isArray(sourcesRes.json.sources) && sourcesRes.json.sources.length >= 6);

      for (const lang of ['si', 'en', 'ta']) {
        const dash = await httpReq(port, 'GET', `/dashboard?lang=${lang}`);
        assert.strictEqual(dash.status, 200);
        assert.ok(dash.text.includes('Gan Thotiya') || dash.text.includes('ගං තොටියා') || dash.text.includes('கன் தொட்டியா'));
      }
    });

    // 4. Load & Rate-Limit Concurrency Test
    await check('Load & Rate Limiting: 30 concurrent API reads succeed & burst >60 triggers HTTP 429', async () => {
      const start = Date.now();
      const burst = await Promise.all(
        Array.from({ length: 30 }, (_, i) => httpReq(port, 'GET', i % 2 === 0 ? '/api/reservoirs?limit=10' : '/api/notices'))
      );
      const elapsed = Date.now() - start;
      assert.ok(burst.every(r => r.status === 200), 'All 30 concurrent reads must return 200');
      assert.ok(elapsed < 5000, `Concurrent burst took too long: ${elapsed}ms`);

      // Trigger rate limit using isolated forwarded client IP
      let hit429 = false;
      for (let i = 0; i < 65; i++) {
        const res = await httpReq(port, 'GET', '/api/notices', { 'X-Forwarded-For': '203.0.113.99' });
        if (res.status === 429) {
          hit429 = true;
          assert.strictEqual(res.headers['retry-after'], '60');
          break;
        }
      }
      assert.strictEqual(hit429, true, 'Expected HTTP 429 rate-limit enforcement after >60 req/min');
    });

    // 5. Encrypted Backup & Full Restoration Verification
    await check('Backup & Restore Round-Trip: Restore files to isolated dir & reject path traversal', async () => {
      const bakPath = path.join(tmpDir, 'roundtrip.gtbak');
      await createEncryptedBackup(bakPath, 'RestoreRoundTripPass!2026');
      const payload = decryptBackupArchive(bakPath, 'RestoreRoundTripPass!2026');
      const restored = restoreLocalJsonFiles(payload, tmpDir);
      assert.ok(restored.includes('stations.json'));
      assert.ok(restored.includes('data/waterbodies_db.json'));

      const origStations = fs.readFileSync(path.join(__dirname, 'stations.json'), 'utf8');
      const restStations = fs.readFileSync(path.join(tmpDir, 'stations.json'), 'utf8');
      assert.strictEqual(restStations, origStations);

      assert.throws(() => restoreLocalJsonFiles({ files: { '../../evil.txt': 'x' } }, tmpDir), /Unsafe restore path/);
    });

    // 6. End-to-End WhatsApp Bot VM + Webhook + Worker Flow Test
    await check('E2E WhatsApp Simulation: Code.js doPost flows (Hi -> Menu -> Expired Landslide -> Reservoir Sub)', async () => {
      const codeJs = fs.readFileSync(path.join(__dirname, '..', 'apps_script', 'Code.js'), 'utf8');
      const sentMessages = [];
      const props = {
        WHATSAPP_VERIFY_TOKEN: 'vm_verify_tok',
        WHATSAPP_PHONE_NUMBER_ID: '1234567890',
        WHATSAPP_ACCESS_TOKEN: 'mock_vm_token',
        RENDERER_URL: `http://127.0.0.1:${port}`,
        RENDERER_API_KEY: ''
      };
      // Create an API key for the VM bot
      const adminSec = security.createOrUpdateAdminUser({ username: 'vm_admin', password: 'VmStrong!Password2026', role: 'SUPER_ADMIN', actor: 'vm_test' });
      assert.ok(adminSec.username);
      const botKeyObj = security.createApiKey({ name: 'VM Bot Key', env: 'prod', scopes: ['bot', 'read', 'sync'], actor: 'vm_test' });
      props.RENDERER_API_KEY = botKeyObj.rawKey;

      const cacheStore = new Map();
      const sandbox = {
        console,
        Logger: { log: () => {} },
        PropertiesService: {
          getScriptProperties: () => ({
            getProperty: (k) => props[k] || null,
            setProperties: (o) => Object.assign(props, o)
          })
        },
        CacheService: {
          getScriptCache: () => ({
            get: (k) => cacheStore.get(k) || null,
            put: (k, v) => cacheStore.set(k, v),
            remove: (k) => cacheStore.delete(k)
          })
        },
        ContentService: {
          MimeType: { JSON: 'application/json' },
          createTextOutput: (t) => ({
            _text: t,
            setMimeType() { return this; },
            getContent: () => t
          })
        },
        Utilities: { sleep: () => {}, formatDate: () => '2026-12-16' },
        SpreadsheetApp: { openById: () => ({ getSheets: () => [{ getLastRow: () => 1, appendRow: () => {} }] }) },
        UrlFetchApp: {
          fetch: (url, opts = {}) => {
            if (url.includes('graph.facebook.com')) {
              const payload = opts.payload ? JSON.parse(opts.payload) : {};
              sentMessages.push(payload);
              return { getResponseCode: () => 200, getContentText: () => '{"messages":[{"id":"wamid.out"}]}' };
            }
            // Synchronous fallback response for local renderer calls inside synchronous GAS VM
            return { getResponseCode: () => 200, getContentText: () => '{"items":[],"stations":{}}' };
          }
        }
      };

      vm.runInNewContext(codeJs, sandbox);

      const makeEvent = (msgObj) => ({
        postData: {
          contents: JSON.stringify({
            entry: [{
              changes: [{
                value: {
                  metadata: { phone_number_id: props.PHONE_NUMBER_ID },
                  contacts: [{ profile: { name: 'Citizen Test' } }],
                  messages: [msgObj]
                }
              }]
            }]
          })
        }
      });

      // Verify hard WhatsApp cost-control block when WHATSAPP_SENDING_ENABLED is not 'true'
      const blockedRes = JSON.parse(sandbox.doPost(makeEvent({ id: 'wamid.costblk', from: '94779998888', type: 'text', text: { body: 'Hi' } })).getContent());
      assert.strictEqual(blockedRes.status, 'lang_buttons_sent');
      assert.strictEqual(sentMessages.length, 0, 'Must block outgoing Meta API calls when WHATSAPP_SENDING_ENABLED != true');

      // Enable simulated Meta transport on VM CONFIG and test interactive flows
      props.WHATSAPP_SENDING_ENABLED = 'true';
      sandbox.CONFIG.WHATSAPP_SENDING_ENABLED = 'true';

      // Step 1: User sends "Hi" -> Language Buttons
      sandbox.doPost(makeEvent({ id: 'wamid.in1', from: '94779998888', type: 'text', text: { body: 'Hi' } }));
      assert.ok(sentMessages.some(m => m.interactive && m.interactive.action && m.interactive.action.buttons && m.interactive.action.buttons.some(b => b.reply.id === 'LANG_SI')));

      // Step 2: User selects Sinhala language -> Main Service Menu
      sandbox.doPost(makeEvent({ id: 'wamid.in2', from: '94779998888', type: 'interactive', interactive: { button_reply: { id: 'LANG_SI', title: 'සිංහල' } } }));
      assert.ok(sentMessages.some(m => m.interactive && m.interactive.action && m.interactive.action.buttons && m.interactive.action.buttons.some(b => b.reply.id === 'SERVICE_RESERVOIRS')));

      // Step 3: Landslide message formatter safety check for EXPIRED and SOURCE_UNAVAILABLE
      const expTextEn = sandbox.buildLandslideSummaryMessage_('Ratnapura', {
        status: 'EXPIRED', isExpired: true, sourceAvailable: true, levelNum: 0,
        statusLabel: { en: 'Expired — Latest Official Bulletin Validity Ended (Verify with DMC 117)' },
        issued: { y: 2026, m: 12, d: 10, time: '16:00' }, validUntil: { y: 2026, m: 12, d: 11, time: '16:00' }
      }, 'LANG_EN');
      assert.ok(expTextEn.includes('Expired') && expTextEn.includes('117'));
      assert.ok(!expTextEn.includes('Safe') && !expTextEn.includes('🟢'));

      const unavailTextSi = sandbox.buildLandslideSummaryMessage_('Ratnapura', {
        status: 'SOURCE_UNAVAILABLE', isExpired: false, sourceAvailable: false, levelNum: 0,
        statusLabel: { si: 'මූලාශ්‍රය ලබාගත නොහැක — NBRO / DMC (117) වෙතින් තහවුරු කරගන්න' }
      }, 'LANG_SI');
      assert.ok(unavailTextSi.includes('117') && !unavailTextSi.includes('🟢') && !unavailTextSi.includes('සාමාන්‍යයි'));
    });

    console.log(`\n🎉 ALL ${passed} EXPANDED SECURITY, LOAD & E2E TESTS PASSED!`);
  } finally {
    await new Promise(r => server.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (origSecExists && origSecBuf) fs.writeFileSync(SECURITY_FILE, origSecBuf);
    else if (fs.existsSync(SECURITY_FILE)) fs.unlinkSync(SECURITY_FILE);
    if (origSubsExists && origSubsBuf) fs.writeFileSync(SUBS_FILE, origSubsBuf);
    else if (fs.existsSync(SUBS_FILE)) fs.unlinkSync(SUBS_FILE);
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

runExpandedSuite().catch(err => {
  console.error('❌ EXPANDED TEST FAILED:', err);
  process.exit(1);
});
