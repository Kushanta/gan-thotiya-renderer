/**
 * Gan Thotiya — Secure Administration & Security Control Panel (/admin)
 * Supports trilingual UI (si / en / ta), TOTP 2FA login, CSRF protection,
 * Internal Master Registry inspection, manual readings (with audit trail),
 * API Key lifecycle, RBAC users, Official Notices, Subscriptions, Audit Logs, and Backups.
 */

const { getAllDictionaries, normalizeLang } = require('./utils/i18n');

function generateAdminDashboardHTML(initialLang = 'si') {
  const dicts = getAllDictionaries();
  const normLang = normalizeLang(initialLang);

  return `<!doctype html>
<html lang="${normLang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Gan Thotiya — Administration & Security Control Panel</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700;800&display=swap" rel="stylesheet"/>
<style>
:root{--bg:#F1F5F9;--card:#FFFFFF;--border:#E2E8F0;--text:#0F172A;--muted:#475569;--blue:#1D4ED8;--red:#DC2626;--green:#15803D;--amber:#B45309;}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif;line-height:1.45}
header{background:#0F172A;color:#fff;padding:14px 24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
main{max-width:1360px;margin:20px auto;padding:0 20px 60px}
.card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:18px 20px;margin-bottom:16px}
.login-box{max-width:440px;margin:60px auto}
.field{margin-bottom:12px}
.field label{display:block;font-size:12.5px;font-weight:700;margin-bottom:4px;color:var(--muted)}
input,select,textarea{width:100%;padding:9px 12px;border:1px solid #CBD5E1;border-radius:8px;font:500 13.5px inherit}
.btn{border:1px solid var(--border);background:#fff;padding:8px 14px;border-radius:8px;font:700 13px inherit;cursor:pointer;color:var(--text)}
.btn-primary{background:var(--blue);border-color:var(--blue);color:#fff}
.btn-danger{background:var(--red);border-color:var(--red);color:#fff}
.nav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
.nav .btn.active{background:#0F172A;color:#fff;border-color:#0F172A}
table{width:100%;border-collapse:collapse;font-size:12.5px}
th{text-align:left;padding:9px 10px;background:#F8FAFC;border-bottom:1px solid var(--border)}
td{padding:9px 10px;border-bottom:1px solid #F1F5F9;vertical-align:top}
.grid-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.lang-pill{border:1px solid #334155;background:#1E293B;color:#fff;padding:5px 10px;border-radius:7px;cursor:pointer;font:700 12px inherit}
.lang-pill.active{background:#2563EB;border-color:#2563EB}
.secret-once{background:#FEF3C7;border:1.5px solid #F59E0B;padding:12px;border-radius:10px;font-family:monospace;font-size:13px;word-break:break-all;margin-top:10px}
</style>
</head>
<body>
<header>
  <div>
    <div style="font-size:17px;font-weight:800" id="admTitle">🔐 Gan Thotiya Admin & Security</div>
    <div style="font-size:12px;opacity:.8" id="admUserBadge">Not signed in</div>
  </div>
  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    <button class="lang-pill" onclick="setLang('si')" id="lang-si">සිංහල</button>
    <button class="lang-pill" onclick="setLang('en')" id="lang-en">English</button>
    <button class="lang-pill" onclick="setLang('ta')" id="lang-ta">தமிழ்</button>
    <a class="btn" href="/dashboard">🌐 Dashboard</a>
    <button class="btn btn-danger" id="btnLogout" style="display:none" onclick="doLogout()">Sign Out</button>
  </div>
</header>

<main id="appRoot"></main>

<script>
const DICT = ${JSON.stringify(dicts)};
const ADMIN_STATE = {
  lang: ${JSON.stringify(normLang)},
  user: null,
  csrfToken: null,
  tab: 'overview',
  latestRawKey: null
};

function t(keyPath) {
  const parts = keyPath.split('.');
  const pick = (l) => { let c = DICT[l]; for (const p of parts) { if (!c || c[p] === undefined) return null; c = c[p]; } return c; };
  return pick(ADMIN_STATE.lang) ?? pick('en') ?? keyPath;
}
function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

function setLang(l) {
  ADMIN_STATE.lang = ['si','en','ta'].includes(l) ? l : 'si';
  document.querySelectorAll('.lang-pill').forEach(b => b.classList.toggle('active', b.id === 'lang-' + ADMIN_STATE.lang));
  document.getElementById('admTitle').textContent = '🔐 ' + t('admin.title');
  render();
}

async function req(url, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (ADMIN_STATE.csrfToken && opts.method && opts.method !== 'GET') {
    headers['x-csrf-token'] = ADMIN_STATE.csrfToken;
  }
  const r = await fetch(url, { ...opts, headers, credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data;
}

async function checkSession() {
  try {
    const me = await req('/api/admin/me');
    ADMIN_STATE.user = me.user;
    ADMIN_STATE.csrfToken = me.csrfToken;
  } catch (e) {
    ADMIN_STATE.user = null;
    ADMIN_STATE.csrfToken = null;
  }
  render();
}

async function doLogin(ev) {
  ev.preventDefault();
  const username = document.getElementById('loginUser').value;
  const password = document.getElementById('loginPass').value;
  const totpCode = document.getElementById('loginTotp').value;
  const errEl = document.getElementById('loginErr');
  errEl.textContent = '';
  try {
    const res = await req('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, totpCode: totpCode || undefined })
    });
    ADMIN_STATE.user = res.user;
    ADMIN_STATE.csrfToken = res.csrfToken;
    render();
  } catch (e) {
    errEl.textContent = e.message;
  }
}

async function doLogout() {
  try { await req('/api/admin/logout', { method: 'POST', body: '{}' }); } catch (e) {}
  ADMIN_STATE.user = null;
  ADMIN_STATE.csrfToken = null;
  render();
}

function render() {
  const root = document.getElementById('appRoot');
  const badge = document.getElementById('admUserBadge');
  const logoutBtn = document.getElementById('btnLogout');
  if (!ADMIN_STATE.user) {
    badge.textContent = 'Not signed in';
    logoutBtn.style.display = 'none';
    root.innerHTML =
      '<div class="card login-box">' +
        '<h2 style="margin-bottom:14px">🔐 ' + esc(t('admin.loginHeading')) + '</h2>' +
        '<form onsubmit="doLogin(event)">' +
          '<div class="field"><label>' + esc(t('admin.username')) + '</label><input id="loginUser" required autocomplete="username"/></div>' +
          '<div class="field"><label>' + esc(t('admin.password')) + '</label><input id="loginPass" type="password" required autocomplete="current-password"/></div>' +
          '<div class="field"><label>' + esc(t('admin.totpCode')) + '</label><input id="loginTotp" placeholder="000000" maxlength="6" autocomplete="one-time-code"/></div>' +
          '<div id="loginErr" style="color:var(--red);font-size:13px;font-weight:700;margin-bottom:10px"></div>' +
          '<button class="btn btn-primary" style="width:100%">' + esc(t('admin.signIn')) + '</button>' +
        '</form>' +
      '</div>';
    return;
  }
  badge.textContent = ADMIN_STATE.user.username + ' · ' + ADMIN_STATE.user.role;
  logoutBtn.style.display = 'inline-block';
  logoutBtn.textContent = t('admin.logout');

  const tabs = [
    ['overview', t('admin.tabOverview')],
    ['master', t('admin.tabMaster')],
    ['keys', t('admin.tabKeys')],
    ['users', t('admin.tabUsers')],
    ['notices', t('admin.tabNotices')],
    ['subs', t('admin.tabSubs')],
    ['preview', t('admin.tabPreview')],
    ['audit', t('admin.tabAudit')],
    ['backups', t('admin.tabBackups')]
  ];

  root.innerHTML =
    '<div class="nav">' +
      tabs.map(([id, lbl]) => '<button class="btn ' + (ADMIN_STATE.tab === id ? 'active' : '') + '" onclick="ADMIN_STATE.tab=\\'' + id + '\\';render()">' + esc(lbl) + '</button>').join('') +
    '</div>' +
    '<div id="tabBody" class="card">' + esc(t('common.loading')) + '</div>';

  loadTab(ADMIN_STATE.tab);
}

async function loadTab(tab) {
  const el = document.getElementById('tabBody');
  try {
    if (tab === 'overview') {
      const d = await req('/api/admin/overview');
      const s = d.settings || {};
      el.innerHTML =
        '<h3>⚙️ ' + esc(t('admin.tabOverview')) + '</h3>' +
        '<div class="grid-2" style="margin-top:12px">' +
          '<div class="card"><strong>Health & Storage</strong><p>Mode: ' + esc(d.storageMode) + '</p><p>RSS Memory: ' + esc(d.memoryMb) + ' MB</p><p>Verified Reservoirs: ' + esc(d.reservoirSummary.publicMonitoredCount) + ' / ' + esc(d.reservoirSummary.totalRegistered) + '</p><p>Master Tanks: ' + esc(d.tankCount) + '</p></div>' +
          '<div class="card"><strong>🛡️ Controls</strong>' +
            '<p style="margin:8px 0">' + esc(t('admin.maintenanceMode')) + ': <strong>' + (s.maintenanceMode ? 'ON' : 'OFF') + '</strong> <button class="btn" onclick="toggleSetting(\\'maintenanceMode\\',' + (!s.maintenanceMode) + ')">Toggle</button></p>' +
            '<p style="margin:8px 0">' + esc(t('admin.editLock')) + ': <strong>' + (s.editLocked ? 'LOCKED' : 'UNLOCKED') + '</strong> <button class="btn" onclick="toggleSetting(\\'editLocked\\',' + (!s.editLocked) + ')">Toggle</button></p>' +
            '<button class="btn btn-primary" onclick="triggerSync()">🔄 Trigger Official Data Sync</button>' +
          '</div>' +
        '</div>';
    } else if (tab === 'master') {
      const d = await req('/api/admin/master-registry?limit=60');
      el.innerHTML =
        '<h3>🗄️ ' + esc(t('admin.tabMaster')) + ' (' + d.reservoirs.totalFiltered + ' Reservoirs)</h3>' +
        '<form onsubmit="saveManual(event)" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0;background:#F8FAFC;padding:12px;border-radius:10px">' +
          '<input id="manId" placeholder="Waterbody ID (e.g. RES_IRR_...)" style="width:200px" required/>' +
          '<input id="manLevel" type="number" step="0.01" placeholder="Level (m MSL)" style="width:130px"/>' +
          '<input id="manPct" type="number" step="0.1" placeholder="Storage %" style="width:110px"/>' +
          '<input id="manNote" placeholder="Manual audit note" style="width:240px"/>' +
          '<button class="btn btn-primary">Save Manual Entry</button>' +
        '</form>' +
        '<table><thead><tr><th>ID</th><th>Name</th><th>District</th><th>Status</th><th>Registry</th></tr></thead><tbody>' +
          d.reservoirs.items.map(r => '<tr><td><code>' + esc(r.id) + '</code></td><td>' + esc(r.name.en) + '</td><td>' + esc(r.district || '--') + '</td><td>' + esc(r.reading.classification) + '</td><td>' + esc(r.registryType) + '</td></tr>').join('') +
        '</tbody></table>';
    } else if (tab === 'keys') {
      const d = await req('/api/admin/api-keys');
      el.innerHTML =
        '<h3>🔑 ' + esc(t('admin.tabKeys')) + '</h3>' +
        '<form onsubmit="newApiKey(event)" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">' +
          '<input id="keyName" placeholder="Key label (e.g. AppsScript Prod)" style="width:240px" required/>' +
          '<select id="keyEnv" style="width:120px"><option value="prod">prod</option><option value="dev">dev</option></select>' +
          '<button class="btn btn-primary">+ Generate API Key</button>' +
        '</form>' +
        (ADMIN_STATE.latestRawKey ? '<div class="secret-once"><strong>⚠️ Copy now — displayed ONCE:</strong><br/>' + esc(ADMIN_STATE.latestRawKey) + '</div>' : '') +
        '<table style="margin-top:12px"><thead><tr><th>ID</th><th>Name</th><th>Env</th><th>Masked</th><th>Active</th><th>Uses</th><th>Actions</th></tr></thead><tbody>' +
          d.keys.map(k => '<tr><td><code>' + esc(k.id) + '</code></td><td>' + esc(k.name) + '</td><td>' + esc(k.env) + '</td><td><code>' + esc(k.maskedKey) + '</code></td><td>' + (k.isActive ? '✅' : '⛔') + '</td><td>' + esc(k.usageCount) + '</td><td style="display:flex;gap:6px"><button class="btn" onclick="keyAct(\\'rotate\\',\\'' + esc(k.id) + '\\')">Rotate</button><button class="btn btn-danger" onclick="keyAct(\\'revoke\\',\\'' + esc(k.id) + '\\')">Revoke</button></td></tr>').join('') +
        '</tbody></table>';
    } else if (tab === 'users') {
      const d = await req('/api/admin/users');
      el.innerHTML =
        '<h3>👥 ' + esc(t('admin.tabUsers')) + '</h3>' +
        '<table><thead><tr><th>Username</th><th>Role</th><th>2FA</th><th>Active</th><th>Failures</th><th>Last Login</th></tr></thead><tbody>' +
          d.users.map(u => '<tr><td>' + esc(u.username) + '</td><td>' + esc(u.role) + '</td><td>' + (u.totpEnabled ? '🔒 ON' : 'OFF') + '</td><td>' + (u.isActive ? '✅' : '⛔') + '</td><td>' + esc(u.failedAttempts) + '</td><td>' + esc(u.lastLoginAt || '--') + '</td></tr>').join('') +
        '</tbody></table>';
    } else if (tab === 'notices') {
      const d = await req('/api/notices?category=all');
      el.innerHTML = '<h3>📢 ' + esc(t('admin.tabNotices')) + ' (' + d.items.length + ')</h3>' +
        '<table><thead><tr><th>Title</th><th>Authority</th><th>Category</th><th>Date</th></tr></thead><tbody>' +
        d.items.slice(0, 40).map(n => '<tr><td>' + esc(n.title) + '</td><td>' + esc(n.issuingAuthority || '--') + '</td><td>' + esc(n.category) + '</td><td>' + esc(n.issuedDate || '--') + '</td></tr>').join('') +
        '</tbody></table>';
    } else if (tab === 'subs') {
      const d = await req('/api/admin/subscriptions');
      el.innerHTML = '<h3>🔔 ' + esc(t('admin.tabSubs')) + ' (' + d.subscriptions.length + ') · Mode: <code>' + esc(d.mode || 'SIMULATION_PREVIEW') + '</code></h3>' +
        '<table><thead><tr><th>Phone</th><th>Type</th><th>Target</th><th>Lang</th><th>Categories</th></tr></thead><tbody>' +
        d.subscriptions.map(s => '<tr><td>' + esc(s.phone) + '</td><td>' + esc(s.targetType || 'RESERVOIR') + '</td><td>' + esc(s.targetId || s.waterbodyId || s.district || 'ALL') + '</td><td>' + esc(s.lang) + '</td><td>' + esc((s.categories || []).join(', ')) + '</td></tr>').join('') +
        '</tbody></table>';
    } else if (tab === 'preview') {
      const d = await req('/api/admin/notifications/preview?limit=80');
      ADMIN_STATE.previewItems = d.items || [];
      el.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">' +
          '<h3>📲 ' + esc(t('admin.tabPreview')) + ' (' + d.count + ')</h3>' +
          '<button class="btn btn-primary" onclick="runGeneratePreview()">🔍 ' + esc(t('admin.generatePreview')) + '</button>' +
        '</div>' +
        '<div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:10px;padding:10px 14px;margin:12px 0;font-size:12.5px;font-weight:700;color:#92400E">' +
          '⏸️ ' + esc(t('admin.simModeBanner')) + ' (<code>WHATSAPP_SENDING_ENABLED=' + String(Boolean(d.whatsappSendingEnabled)) + '</code>)' +
        '</div>' +
        ADMIN_STATE.previewItems.map((it, idx) => {
          const msgs = it.messages || {};
          return '<div class="card" style="margin-top:12px">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">' +
              '<div><strong>' + esc(it.targetName) + '</strong> <span style="color:var(--muted);font-size:12px">[' + esc(it.category) + ' · ' + esc(it.severity) + ' · ' + esc(it.sourceName) + ']</span></div>' +
              '<code>' + esc(it.deliveryMode || 'SIMULATION_PREVIEW') + '</code>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:10px">' +
              ['si', 'en', 'ta'].map(lng =>
                '<div style="border:1px solid var(--border);border-radius:10px;padding:10px;background:#F8FAFC">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
                    '<strong>' + lng.toUpperCase() + '</strong>' +
                    '<button class="btn" style="padding:4px 10px;font-size:12px" onclick="copyPreviewMsg(' + idx + ',\\'' + lng + '\\',this)">📋 ' + esc(t('admin.copyMessage')) + '</button>' +
                  '</div>' +
                  '<pre style="white-space:pre-wrap;font-family:inherit;font-size:12px;line-height:1.45">' + esc(msgs[lng] || '') + '</pre>' +
                '</div>'
              ).join('') +
            '</div>' +
          '</div>';
        }).join('');
    } else if (tab === 'audit') {
      const d = await req('/api/admin/audit-logs');
      el.innerHTML = '<h3>🧾 ' + esc(t('admin.tabAudit')) + '</h3>' +
        '<table><thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>' +
        d.logs.map(l => '<tr><td>' + esc(l.timestamp) + '</td><td>' + esc(l.actor) + '</td><td><code>' + esc(l.action) + '</code></td><td>' + esc((l.entityType || '') + ' ' + (l.entityId || '')) + '</td><td><code>' + esc(JSON.stringify(l.details || {})) + '</code></td></tr>').join('') +
        '</tbody></table>';
    } else if (tab === 'backups') {
      el.innerHTML = '<h3>💾 ' + esc(t('admin.tabBackups')) + '</h3>' +
        '<p style="margin:10px 0">Creates an AES-256-GCM encrypted backup archive of hydrological JSON, security state, and subscription registries.</p>' +
        '<button class="btn btn-primary" onclick="runBackupNow()">🔐 Create Encrypted Backup</button><div id="bakMsg" style="margin-top:10px;font-weight:700"></div>';
    }
  } catch (e) {
    el.innerHTML = '<div style="color:var(--red);font-weight:700">Error: ' + esc(e.message) + '</div>';
  }
}

async function toggleSetting(field, val) {
  await req('/api/admin/settings', { method: 'POST', body: JSON.stringify({ [field]: val }) });
  loadTab('overview');
}
async function triggerSync() {
  const res = await req('/api/water-sync', { method: 'POST', body: '{}' });
  alert('Sync completed: ' + JSON.stringify(res.result ? res.result.totals : res));
  loadTab('overview');
}
async function saveManual(ev) {
  ev.preventDefault();
  await req('/api/admin/manual-reading', {
    method: 'POST',
    body: JSON.stringify({
      waterbodyId: document.getElementById('manId').value.trim(),
      levelMsl: document.getElementById('manLevel').value || null,
      storagePercent: document.getElementById('manPct').value || null,
      notes: document.getElementById('manNote').value
    })
  });
  alert('Manual reading saved and audit logged.');
  loadTab('master');
}
async function newApiKey(ev) {
  ev.preventDefault();
  const r = await req('/api/admin/api-keys', { method: 'POST', body: JSON.stringify({ name: document.getElementById('keyName').value, env: document.getElementById('keyEnv').value }) });
  ADMIN_STATE.latestRawKey = r.key.rawKey;
  loadTab('keys');
}
async function keyAct(action, id) {
  const r = await req('/api/admin/api-keys/' + encodeURIComponent(id) + '/' + action, { method: 'POST', body: '{}' });
  if (r.key && r.key.rawKey) ADMIN_STATE.latestRawKey = r.key.rawKey;
  loadTab('keys');
}
async function runBackupNow() {
  const r = await req('/api/admin/backup', { method: 'POST', body: '{}' });
  document.getElementById('bakMsg').textContent = '✅ Encrypted backup created: ' + r.filename + ' (SHA-256: ' + r.sha256.slice(0, 16) + '...)';
}
async function runGeneratePreview() {
  await req('/api/admin/notifications/generate', { method: 'POST', body: '{}' });
  loadTab('preview');
}
async function copyPreviewMsg(idx, lng, btn) {
  const it = (ADMIN_STATE.previewItems || [])[idx];
  const txt = (it && it.messages && it.messages[lng]) || '';
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    const prev = btn.textContent;
    btn.textContent = '✅ ' + t('admin.copiedMessage');
    setTimeout(() => { btn.textContent = prev; }, 1600);
  } catch (e) {
    alert(txt);
  }
}

setLang(ADMIN_STATE.lang);
checkSession();
</script>
</body>
</html>`;
}

module.exports = { generateAdminDashboardHTML };
