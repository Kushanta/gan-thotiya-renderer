/**
 * Gan Thotiya — National Water Monitoring Web Dashboard (Clean Light-Mode IoT UI)
 * Trilingual (si / en / ta) using centralized locales/*.json dictionaries.
 * Strict Public Monitoring Registry enforcement (only verified waterbodies exposed publicly).
 */

const { getAllDictionaries, normalizeLang } = require('./utils/i18n');

function generateWebDashboardHTML({ initialTab = 'reservoirs', initialWaterbodyId = null, initialLang = 'si' } = {}) {
  const dicts = getAllDictionaries();
  const normLang = normalizeLang(initialLang);

  return `<!doctype html>
<html lang="${normLang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Gan Thotiya — National Water Resources & Early Warning Platform</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700;800&display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
:root{
  --bg:#F1F5F9; --card:#FFFFFF; --border:#E2E8F0; --text:#0F172A; --muted:#475569;
  --blue:#2563EB; --blue-soft:#EFF6FF; --teal:#0D9488; --amber:#D97706; --red:#DC2626; --green:#16A34A;
}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'Noto Sans Sinhala','Noto Sans Tamil','Inter',system-ui,sans-serif;line-height:1.45}
header{background:#fff;border-bottom:1px solid var(--border);position:sticky;top:0;z-index:40;padding:12px 24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:12px}
.brand-icon{width:40px;height:40px;border-radius:11px;background:var(--blue);color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:800}
.nav{background:#fff;border-bottom:1px solid var(--border);padding:0 24px;display:flex;gap:4px;overflow-x:auto}
.tab-btn{border:none;background:none;padding:12px 14px;font:600 13.5px inherit;color:var(--muted);cursor:pointer;border-bottom:2.5px solid transparent;white-space:nowrap}
.tab-btn.active{color:var(--blue);border-bottom-color:var(--blue)}
main{max-width:1420px;margin:0 auto;padding:20px 24px 56px}
.kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-bottom:18px}
.card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:16px 18px;box-shadow:0 1px 3px rgba(15,23,42,.03)}
.kpi-val{font-size:28px;font-weight:800;margin-top:4px}
.kpi-lbl{font-size:12.5px;color:var(--muted);font-weight:600}
.filters{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px;align-items:center}
input,select{border:1px solid #CBD5E1;border-radius:9px;padding:8px 12px;font:500 13px inherit;background:#fff;color:var(--text)}
.btn{border:1px solid var(--border);background:#fff;padding:8px 14px;border-radius:9px;font:600 13px inherit;cursor:pointer;color:var(--text);text-decoration:none;display:inline-flex;align-items:center;gap:6px}
.btn-primary{background:var(--blue);border-color:var(--blue);color:#fff}
.badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700}
.b-daily{background:#DBEAFE;color:#1D4ED8}.b-live{background:#DCFCE7;color:#15803D}.b-manual{background:#EDE9FE;color:#6D28D9}.b-stale{background:#FEF3C7;color:#B45309}.b-unavail{background:#F1F5F9;color:#475569}.b-spill{background:#FEE2E2;color:#B91C1C}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;padding:10px 12px;background:#F8FAFC;border-bottom:1px solid var(--border);color:var(--muted);font-weight:700}
td{padding:10px 12px;border-bottom:1px solid #F1F5F9;vertical-align:middle}
tr.clickable{cursor:pointer}tr.clickable:hover{background:#F8FAFC}
.notice-banner{background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;padding:10px 14px;font-size:12.5px;color:#1E40AF;font-weight:600;margin-bottom:14px}
.disclaimer{margin-top:20px;padding:14px 16px;background:#FEF2F2;border:1px solid #FECACA;border-radius:12px;font-size:12.5px;color:#991B1B;font-weight:600}
.modal-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.55);display:none;align-items:flex-start;justify-content:center;padding:28px 16px;overflow-y:auto;z-index:100}
.modal-backdrop.open{display:flex}
.modal{background:#fff;border-radius:18px;max-width:1080px;width:100%;padding:24px;box-shadow:0 20px 50px rgba(15,23,42,.25)}
.grid-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.grid-3{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.lang-pill{border:1px solid var(--border);background:#F8FAFC;padding:6px 12px;border-radius:8px;cursor:pointer;font:700 12.5px inherit}
.lang-pill.active{background:var(--blue);color:#fff;border-color:var(--blue)}
#mapCanvas{height:580px;border-radius:14px;border:1px solid var(--border)}
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="brand-icon">💧</div>
    <div>
      <div style="font-size:18px;font-weight:800" id="hdrTitle"></div>
      <div style="font-size:12px;color:var(--muted)" id="hdrSub"></div>
    </div>
  </div>
  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
    <button class="lang-pill" onclick="setLang('si')" id="lang-si">සිංහල</button>
    <button class="lang-pill" onclick="setLang('en')" id="lang-en">English</button>
    <button class="lang-pill" onclick="setLang('ta')" id="lang-ta">தமிழ்</button>
    <button class="btn" onclick="showTab('sources')">📡 <span data-t="nav.sources">Data Sources</span></button>
    <a class="btn" href="/admin">🔐 <span data-t="nav.admin">Admin</span></a>
  </div>
</header>

<nav class="nav" id="navTabs">
  <button class="tab-btn" data-tab="rivers" onclick="showTab('rivers')">🌊 <span data-t="nav.rivers"></span></button>
  <button class="tab-btn" data-tab="reservoirs" onclick="showTab('reservoirs')">🏞️ <span data-t="nav.reservoirs"></span></button>
  <button class="tab-btn" data-tab="tanks" onclick="showTab('tanks')">🌾 <span data-t="nav.tanks"></span></button>
  <button class="tab-btn" data-tab="spill-gates" onclick="showTab('spill-gates')">🚧 <span data-t="nav.spillGates"></span></button>
  <button class="tab-btn" data-tab="releases" onclick="showTab('releases')">🚿 <span data-t="nav.releases"></span></button>
  <button class="tab-btn" data-tab="weather" onclick="showTab('weather')">🌧️ <span data-t="nav.weather"></span></button>
  <button class="tab-btn" data-tab="notices" onclick="showTab('notices')">📢 <span data-t="nav.notices"></span></button>
  <button class="tab-btn" data-tab="alerts" onclick="showTab('alerts')">🔔 <span data-t="nav.alerts"></span></button>
  <button class="tab-btn" data-tab="history" onclick="showTab('history')">📈 <span data-t="nav.history"></span></button>
  <button class="tab-btn" data-tab="map" onclick="showTab('map')">🗺️ <span data-t="nav.map"></span></button>
</nav>

<main>
  <div id="contentArea"></div>
  <div class="disclaimer" id="globalDisclaimer"></div>
  <div style="margin-top:8px;font-size:11.5px;color:#64748B;text-align:center">
    Attribution: Department of Irrigation Sri Lanka (RiverNet / Hydrological Data) · Mahaweli Authority · DMC · NBRO · Weather by Open-Meteo (CC BY 4.0) · Map tiles © OpenStreetMap contributors (ODbL)
  </div>
</main>

<div class="modal-backdrop" id="profileModal" onclick="if(event.target===this)closeModal()">
  <div class="modal" id="modalBody"></div>
</div>

<script>
const DICT = ${JSON.stringify(dicts)};
const savedLang = (() => { try { return localStorage.getItem('gt_lang'); } catch(e) { return null; } })();
const urlParams = new URLSearchParams(location.search);
const STATE = {
  tab: ${JSON.stringify(initialTab)},
  lang: ['si','en','ta'].includes(urlParams.get('lang')) ? urlParams.get('lang') : (['si','en','ta'].includes(savedLang) ? savedLang : ${JSON.stringify(normLang)}),
  initialId: ${JSON.stringify(initialWaterbodyId)},
  resFilters: { category:'all', district:'all', status:'all', spilling:'all', q:'', page:1 },
  tankFilters: { district:'all', q:'', page:1 },
  noticeFilter: 'all',
  selectedHistId: null
};

function t(keyPath, vars = {}) {
  const parts = String(keyPath).split('.');
  const pick = (lang) => {
    let cur = DICT[lang];
    for (const p of parts) { if (!cur || cur[p] === undefined) return null; cur = cur[p]; }
    return cur;
  };
  let out = pick(STATE.lang) ?? pick('en') ?? keyPath;
  if (typeof out === 'string') {
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll('{' + k + '}', String(v ?? ''));
  }
  return out;
}

function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function fmtVal(v, suffix='') {
  if (v === null || v === undefined || v === '') return '<span style="color:#64748B">' + esc(t('common.dataUnavailable')) + '</span>';
  return esc(Number(v).toLocaleString()) + (suffix ? ' ' + esc(suffix) : '');
}
function statusBadge(cls) {
  const clsMap = { LIVE:'b-live', OFFICIAL_DAILY:'b-daily', MANUALLY_ENTERED:'b-manual', STALE:'b-stale', UNAVAILABLE:'b-unavail', DATA_UNAVAILABLE:'b-unavail' };
  const label = t('status.' + (cls || 'UNAVAILABLE'));
  return '<span class="badge ' + (clsMap[cls] || 'b-unavail') + '">' + esc(label === 'status.' + cls ? cls : label) + '</span>';
}

function setLang(l) {
  STATE.lang = ['si','en','ta'].includes(l) ? l : 'si';
  try { localStorage.setItem('gt_lang', STATE.lang); } catch(e){}
  document.documentElement.lang = STATE.lang;
  document.querySelectorAll('.lang-pill').forEach(b => b.classList.toggle('active', b.id === 'lang-' + STATE.lang));
  document.getElementById('hdrTitle').textContent = t('appTitle');
  document.getElementById('hdrSub').textContent = t('appSub');
  document.getElementById('globalDisclaimer').textContent = '⚠️ ' + t('common.disclaimer');
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.getAttribute('data-t')); });
  renderCurrentTab();
}

function showTab(tab) {
  STATE.tab = tab;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  renderCurrentTab();
}

async function apiGet(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function renderCurrentTab() {
  const area = document.getElementById('contentArea');
  area.innerHTML = '<div class="card">' + esc(t('common.loading')) + '</div>';
  try {
    if (STATE.tab === 'reservoirs') return await renderReservoirs(area);
    if (STATE.tab === 'tanks') return await renderTanks(area);
    if (STATE.tab === 'spill-gates') return await renderSpillGates(area);
    if (STATE.tab === 'releases') return await renderReleases(area);
    if (STATE.tab === 'weather') return await renderWeather(area);
    if (STATE.tab === 'notices') return await renderNotices(area);
    if (STATE.tab === 'alerts') return await renderAlerts(area);
    if (STATE.tab === 'history') return await renderHistory(area);
    if (STATE.tab === 'map') return await renderMap(area);
    if (STATE.tab === 'rivers') return await renderRivers(area);
    if (STATE.tab === 'sources') return await renderSources(area);
  } catch (e) {
    area.innerHTML = '<div class="card" style="border-color:#FCA5A5;color:#991B1B">Error: ' + esc(e.message) + '</div>';
  }
}

async function renderReservoirs(root) {
  const f = STATE.resFilters;
  const qs = new URLSearchParams({ category:f.category, district:f.district, status:f.status, spilling:f.spilling, q:f.q, page:f.page, limit:40, registry:'public' });
  const d = await apiGet('/api/reservoirs?' + qs.toString());
  const s = d.summary;
  const rows = d.items.map(r => {
    const rd = r.reading || {}; const sg = r.spillGate || {}; const dis = r.discharge || {};
    const nm = (r.name && (r.name[STATE.lang] || r.name.en)) || r.id;
    const lvl = rd.levelMsl != null ? rd.levelMsl + ' m MSL' : (rd.waterDepthFt != null ? rd.waterDepthFt + ' ft' : t('common.dataUnavailable'));
    const pct = rd.storagePercent != null ? rd.storagePercent + '%' : t('common.dataUnavailable');
    const spBadge = sg.isSpilling
      ? '<span class="badge b-spill">🚨 ' + esc(t('status.SPILLING')) + (sg.openGates != null ? ' (' + sg.openGates + '/' + (sg.totalGates ?? '?') + ')' : '') + '</span>'
      : '<span class="badge b-unavail">' + esc(sg.spillwayStatus || t('status.NORMAL')) + '</span>';
    return '<tr class="clickable" onclick="openProfile(\\'' + esc(r.id) + '\\')">' +
      '<td><strong>' + esc(nm) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(r.managingAuthority || '') + '</div></td>' +
      '<td>' + esc(r.district || t('common.dataUnavailable')) + '<div style="font-size:11px;color:var(--muted)">' + esc(r.riverBasin || '') + '</div></td>' +
      '<td><strong>' + esc(lvl) + '</strong></td>' +
      '<td><strong>' + esc(pct) + '</strong><div style="font-size:11px;color:var(--muted)">' + fmtVal(rd.effectiveStorageMcm ?? rd.grossStorageMcm, 'MCM') + '</div></td>' +
      '<td>' + spBadge + (dis.spillDischargeCumecs != null ? '<div style="font-size:11px;color:#B91C1C">' + dis.spillDischargeCumecs + ' m³/s</div>' : '') + '</td>' +
      '<td>' + statusBadge(rd.classification) + '<div style="font-size:11px;color:var(--muted)">' + esc(rd.publicationDate || '') + '</div></td>' +
      '</tr>';
  }).join('');

  root.innerHTML =
    '<div class="notice-banner">✅ ' + esc(t('reservoirs.publicNotice')) + '</div>' +
    '<div class="kpi-grid">' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('reservoirs.kpiVerified')) + '</div><div class="kpi-val" style="color:var(--blue)">' + s.publicMonitoredCount + '</div></div>' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('reservoirs.kpiMaster')) + '</div><div class="kpi-val">' + s.totalRegistered + '</div></div>' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('reservoirs.kpiSpilling')) + '</div><div class="kpi-val" style="color:var(--red)">' + s.currentlySpilling + '</div></div>' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('reservoirs.kpiNotices')) + '</div><div class="kpi-val" style="color:var(--amber)">' + s.withActiveNotices + '</div></div>' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('reservoirs.kpiStale')) + '</div><div class="kpi-val" style="color:var(--muted)">' + s.withStale + '</div></div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="filters">' +
        '<input placeholder="' + esc(t('reservoirs.searchPlaceholder')) + '" value="' + esc(STATE.resFilters.q) + '" onchange="STATE.resFilters.q=this.value;STATE.resFilters.page=1;renderCurrentTab()"/>' +
        '<select onchange="STATE.resFilters.category=this.value;STATE.resFilters.page=1;renderCurrentTab()">' +
          '<option value="all">' + esc(t('reservoirs.allTypes')) + '</option><option value="major">Major</option><option value="medium">Medium</option><option value="mahaweli">Mahaweli</option><option value="hydropower">Hydropower</option>' +
        '</select>' +
        '<select onchange="STATE.resFilters.spilling=this.value;STATE.resFilters.page=1;renderCurrentTab()">' +
          '<option value="all">' + esc(t('reservoirs.allSpill')) + '</option><option value="true">' + esc(t('reservoirs.spillingOnly')) + '</option>' +
        '</select>' +
        '<select onchange="STATE.resFilters.status=this.value;STATE.resFilters.page=1;renderCurrentTab()">' +
          '<option value="all">' + esc(t('reservoirs.allStatuses')) + '</option><option value="OFFICIAL_DAILY">' + esc(t('status.OFFICIAL_DAILY')) + '</option><option value="LIVE">' + esc(t('status.LIVE')) + '</option><option value="MANUALLY_ENTERED">' + esc(t('status.MANUALLY_ENTERED')) + '</option><option value="STALE">' + esc(t('status.STALE')) + '</option>' +
        '</select>' +
      '</div>' +
      '<div style="overflow-x:auto"><table><thead><tr><th>' + esc(t('reservoirs.colReservoir')) + '</th><th>' + esc(t('reservoirs.colDistrictBasin')) + '</th><th>' + esc(t('reservoirs.colLevel')) + '</th><th>' + esc(t('reservoirs.colStorage')) + '</th><th>' + esc(t('reservoirs.colSpill')) + '</th><th>' + esc(t('reservoirs.colStatus')) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:13px">' +
        '<span>' + esc(t('common.pageOf', { page: d.page, totalPages: d.totalPages, total: d.totalFiltered })) + '</span>' +
        '<div style="display:flex;gap:8px">' +
          (d.page > 1 ? '<button class="btn" onclick="STATE.resFilters.page--;renderCurrentTab()">' + esc(t('common.prev')) + '</button>' : '') +
          (d.page < d.totalPages ? '<button class="btn" onclick="STATE.resFilters.page++;renderCurrentTab()">' + esc(t('common.next')) + '</button>' : '') +
        '</div>' +
      '</div>' +
    '</div>';
}

async function renderTanks(root) {
  const f = STATE.tankFilters;
  const qs = new URLSearchParams({ district: f.district, q: f.q, page: f.page, limit: 40, registry: 'public' });
  const d = await apiGet('/api/tanks?' + qs.toString());
  const rows = d.items.map(tk =>
    '<tr class="clickable" onclick="openProfile(\\'' + esc(tk.id) + '\\')">' +
      '<td><strong>' + esc((tk.name && (tk.name[STATE.lang] || tk.name.en)) || tk.id) + '</strong></td>' +
      '<td>' + esc(tk.district || t('common.dataUnavailable')) + '</td>' +
      '<td>' + esc(tk.riverBasin || t('common.dataUnavailable')) + '</td>' +
      '<td>' + fmtVal(tk.reading && (tk.reading.levelMsl ?? tk.reading.waterDepthFt)) + '</td>' +
      '<td>' + statusBadge(tk.reading && tk.reading.classification) + '</td>' +
    '</tr>'
  ).join('');

  root.innerHTML =
    '<div class="notice-banner">🌾 ' + esc(t('tanks.publicNotice', { masterCount: d.summary.cachedInventoryCount.toLocaleString() })) + '</div>' +
    '<div class="kpi-grid">' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('tanks.kpiLive')) + '</div><div class="kpi-val" style="color:var(--teal)">' + d.summary.withLiveSensors + '</div></div>' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('tanks.kpiMaster')) + '</div><div class="kpi-val">' + fmtNum(d.summary.totalOfficialNsdiTanks) + '</div></div>' +
      '<div class="card"><div class="kpi-lbl">' + esc(t('tanks.kpiPending')) + '</div><div class="kpi-val" style="color:var(--muted)">' + fmtNum(d.summary.excludedUnavailableCount) + '</div></div>' +
    '</div>' +
    (d.items.length === 0
      ? '<div class="card" style="text-align:center;padding:34px;color:var(--muted);font-weight:700">ℹ️ ' + esc(t('tanks.noVerifiedTanks')) + '</div>'
      : '<div class="card"><table><thead><tr><th>' + esc(t('nav.tanks')) + '</th><th>' + esc(t('common.district')) + '</th><th>' + esc(t('common.basin')) + '</th><th>' + esc(t('reservoirs.colLevel')) + '</th><th>' + esc(t('reservoirs.colStatus')) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
}
function fmtNum(v){return v===null||v===undefined?t('common.dataUnavailable'):Number(v).toLocaleString();}

async function renderSpillGates(root) {
  const d = await apiGet('/api/reservoirs?spilling=true&limit=100');
  const cards = d.items.map(r => {
    const sg = r.spillGate || {}; const dis = r.discharge || {};
    const nm = (r.name && (r.name[STATE.lang] || r.name.en)) || r.id;
    const gateList = (sg.gates || []).length > 0
      ? sg.gates.map(g => '<span class="badge b-spill" style="margin:2px">' + esc(t('reservoirs.gateLabel', { no: g.gateNo })) + ': ' + esc(g.openingInches || g.openingFt || t('reservoirs.open')) + '</span>').join('')
      : '<span style="font-size:12px;color:var(--muted)">' + esc(sg.detailsUnavailableReason || t('common.notReported')) + '</span>';
    return '<div class="card clickable" onclick="openProfile(\\'' + esc(r.id) + '\\')">' +
      '<div style="display:flex;justify-content:space-between;align-items:center"><strong>' + esc(nm) + '</strong><span class="badge b-spill">' + esc(sg.spillwayStatus || t('status.SPILLING')) + '</span></div>' +
      '<div style="font-size:12px;color:var(--muted);margin:4px 0 8px">' + esc(r.district || t('common.dataUnavailable')) + ' · ' + esc(t('reservoirs.totalGates')) + ': ' + (sg.totalGates ?? t('common.dataUnavailable')) + ' · ' + esc(t('reservoirs.openGates')) + ': ' + (sg.openGates ?? t('common.dataUnavailable')) + ' · ' + esc(t('reservoirs.closedGates')) + ': ' + (sg.closedGates ?? t('common.dataUnavailable')) + '</div>' +
      '<div style="margin-bottom:8px">' + gateList + '</div>' +
      '<div style="font-size:12.5px;font-weight:700">' + esc(t('reservoirs.spillDischarge')) + ': ' + (dis.spillDischargeCumecs != null ? dis.spillDischargeCumecs + ' m³/s' : t('common.dataUnavailable')) + '</div>' +
    '</div>';
  }).join('');
  root.innerHTML = '<h2 style="margin-bottom:12px;font-size:18px">🚧 ' + esc(t('nav.spillGates')) + ' (' + d.items.length + ')</h2><div class="grid-2">' + (cards || '<div class="card">' + esc(t('common.dataUnavailable')) + '</div>') + '</div>';
}

async function renderReleases(root) {
  const d = await apiGet('/api/reservoirs?limit=150');
  const rel = d.items.filter(r => r.discharge && (r.discharge.spillDischargeCumecs != null || r.discharge.sluiceDischargeCumecs != null || r.discharge.downstreamDischargeCumecs != null));
  const rows = rel.map(r => {
    const dis = r.discharge;
    const nm = (r.name && (r.name[STATE.lang] || r.name.en)) || r.id;
    return '<tr class="clickable" onclick="openProfile(\\'' + esc(r.id) + '\\')">' +
      '<td><strong>' + esc(nm) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(r.district || '') + '</div></td>' +
      '<td>' + fmtVal(dis.spillDischargeCumecs, 'm³/s') + '</td>' +
      '<td>' + fmtVal(dis.sluiceDischargeCumecs, 'm³/s') + '</td>' +
      '<td>' + fmtVal(dis.downstreamDischargeCumecs, 'm³/s') + '</td>' +
      '<td>' + esc(r.reading.publicationDate || t('common.dataUnavailable')) + '</td>' +
    '</tr>';
  }).join('');
  root.innerHTML = '<div class="card"><h2 style="margin-bottom:12px;font-size:18px">🚿 ' + esc(t('nav.releases')) + ' (' + rel.length + ')</h2><table><thead><tr><th>' + esc(t('reservoirs.colReservoir')) + '</th><th>' + esc(t('reservoirs.spillDischarge')) + '</th><th>' + esc(t('reservoirs.sluiceDischarge')) + '</th><th>' + esc(t('reservoirs.downstreamDischarge')) + '</th><th>' + esc(t('common.updated')) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

async function renderWeather(root) {
  const d = await apiGet('/api/weather/overview');
  const lsCards = (d.landslides || []).map(l => {
    const col = l.levelNum >= 3 ? '#B91C1C' : (l.levelNum === 2 ? '#D97706' : (l.levelNum === 1 ? '#CA8A04' : '#15803D'));
    return '<div class="card" style="border-left:4px solid ' + col + '">' +
      '<div style="display:flex;justify-content:space-between"><strong>' + esc(l.district) + '</strong><span class="badge" style="background:' + col + ';color:#fff">L' + esc(l.levelNum) + '</span></div>' +
      '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + esc(l.areasText || t('status.NORMAL')) + '</div>' +
    '</div>';
  }).join('');
  const rainCards = (d.districts || []).map(w => {
    const heavy = Number(w.rain24hMm) >= 50;
    return '<div class="card" style="' + (heavy ? 'border-color:#FCA5A5;background:#FEF2F2' : '') + '">' +
      '<div style="display:flex;justify-content:space-between"><strong>' + esc(w.district) + '</strong><span>' + (w.rain24hMm != null ? w.rain24hMm + ' mm' : t('common.dataUnavailable')) + '</span></div>' +
      '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + esc(t('weather.temp')) + ': ' + (w.tempC != null ? w.tempC + '°C' : '--') + ' · ' + esc(t('weather.humidity')) + ': ' + (w.humidityPct != null ? w.humidityPct + '%' : '--') + '</div>' +
    '</div>';
  }).join('');

  root.innerHTML =
    '<div class="card" style="margin-bottom:16px"><h2>🌧️ ' + esc(t('weather.title')) + '</h2><p style="font-size:12.5px;color:var(--muted)">' + esc(t('weather.subtitle')) + '</p>' +
    '<div style="margin-top:10px;display:flex;gap:10px;flex-wrap:wrap"><a class="btn btn-primary" href="/api/advisory.png?lang=' + STATE.lang + '" target="_blank">🖼️ ' + esc(t('weather.landslideTitle')) + ' PNG</a></div></div>' +
    '<h3 style="margin-bottom:10px">' + esc(t('weather.rainMapTitle')) + '</h3><div class="grid-3" style="margin-bottom:20px">' + (rainCards || '<div class="card">' + esc(t('common.dataUnavailable')) + '</div>') + '</div>' +
    '<h3 style="margin-bottom:10px">' + esc(t('weather.landslideTitle')) + '</h3><div class="grid-3">' + (lsCards || '<div class="card">' + esc(t('common.dataUnavailable')) + '</div>') + '</div>';
}

async function renderNotices(root) {
  const d = await apiGet('/api/notices?category=' + encodeURIComponent(STATE.noticeFilter));
  if (!d.sourceAvailable) {
    root.innerHTML = '<div class="card" style="background:#FEF3C7;border-color:#FDE68A"><strong>⚠️ ' + esc(t('notices.unavailable')) + '</strong></div>';
    return;
  }
  const cards = d.items.map(n => '<div class="card" style="margin-bottom:12px">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<strong>' + esc(n.title) + '</strong>' +
      '<span class="badge ' + (n.category === 'ACTIVE' && !n.isExpired ? 'b-spill' : (n.category === 'CANCELLED' ? 'b-live' : 'b-unavail')) + '">' + esc(n.isExpired ? t('notices.expired') : n.category) + '</span>' +
    '</div>' +
    '<div style="font-size:12px;color:var(--muted);margin:4px 0">' + esc(n.issuingAuthority || '') + ' · ' + esc(n.issuedDate || '--') + '</div>' +
    '<div style="font-size:13px;margin:6px 0">' + esc(n.message) + '</div>' +
    (n.pdfUrl ? '<a href="' + esc(n.pdfUrl) + '" target="_blank" style="display:inline-block;margin-top:6px;color:var(--blue);font-weight:700;font-size:12.5px">📄 ' + esc(t('notices.viewPdf')) + ' →</a>' : '') +
  '</div>').join('');
  root.innerHTML = '<div class="filters"><select onchange="STATE.noticeFilter=this.value;renderCurrentTab()"><option value="all">' + esc(t('notices.allCategories')) + '</option><option value="ACTIVE">' + esc(t('notices.active')) + '</option><option value="EXPIRED">' + esc(t('notices.expired')) + '</option><option value="CANCELLED">' + esc(t('notices.cancelled')) + '</option></select></div>' + (cards || '<div class="card">' + esc(t('common.dataUnavailable')) + '</div>');
}

async function renderAlerts(root) {
  const cat = STATE.alertCat || 'all';
  const d = await apiGet('/api/alerts/feed?category=' + encodeURIComponent(cat));
  const simBanner = !d.whatsappSendingEnabled
    ? '<div class="notice-banner" style="background:#FEF3C7;border-color:#FDE68A;color:#92400E">⏸️ ' + esc(t('alerts.simBanner')) + '</div>'
    : '';
  const cards = (d.items || []).map(it => {
    const msg = (it.messages && (it.messages[STATE.lang] || it.messages.en)) || '';
    return '<div class="card" style="margin-bottom:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<div><strong>' + esc(it.targetName) + '</strong> <span style="font-size:12px;color:var(--muted)">· ' + esc(it.district || '') + ' · ' + esc(it.sourceName || '') + '</span></div>' +
        '<div style="display:flex;gap:6px"><span class="badge b-spill">' + esc(it.severity) + '</span><span class="badge b-stale">' + esc(it.deliveryMode || 'SIMULATION_PREVIEW') + '</span></div>' +
      '</div>' +
      '<pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;background:#F8FAFC;border:1px solid var(--border);border-radius:10px;padding:12px;margin-top:10px">' + esc(msg) + '</pre>' +
    '</div>';
  }).join('');
  root.innerHTML =
    '<div class="card" style="margin-bottom:14px"><h2>🔔 ' + esc(t('alerts.title')) + ' (' + (d.count || 0) + ')</h2></div>' +
    simBanner +
    '<div class="filters"><select onchange="STATE.alertCat=this.value;renderCurrentTab()">' +
      '<option value="all">' + esc(t('notices.allCategories')) + '</option>' +
      '<option value="flood" ' + (cat === 'flood' ? 'selected' : '') + '>' + esc(t('alerts.catFlood')) + '</option>' +
      '<option value="landslide" ' + (cat === 'landslide' ? 'selected' : '') + '>' + esc(t('alerts.catLandslide')) + '</option>' +
      '<option value="heavy_rain" ' + (cat === 'heavy_rain' ? 'selected' : '') + '>' + esc(t('alerts.catHeavyRain')) + '</option>' +
      '<option value="spill" ' + (cat === 'spill' ? 'selected' : '') + '>' + esc(t('alerts.catSpill')) + '</option>' +
    '</select></div>' +
    (cards || '<div class="card">' + esc(t('alerts.noAlerts')) + '</div>');
}

async function renderHistory(root) {
  const d = await apiGet('/api/reservoirs?limit=200');
  const withHist = d.items.filter(r => r.history && r.history.length >= 2);
  const sel = STATE.selectedHistId || (withHist[0] && withHist[0].id) || '';
  const cur = withHist.find(r => r.id === sel) || withHist[0];
  let chartHtml = '<div class="card">' + esc(t('reservoirs.noHistory')) + '</div>';
  if (cur) {
    const pts = cur.history.slice(-30);
    const maxV = Math.max(100, ...pts.map(p => p.pct || 0));
    const poly = pts.map((p, i) => Math.round(30 + (i / (pts.length - 1)) * 900) + ',' + Math.round(240 - ((p.pct || 0) / maxV) * 200)).join(' ');
    chartHtml = '<div class="card"><h3>' + esc(cur.name[STATE.lang] || cur.name.en) + ' — ' + esc(t('reservoirs.historicalChart')) + '</h3><svg viewBox="0 0 960 270" style="width:100%;max-height:290px;margin-top:10px"><polyline fill="none" stroke="#2563EB" stroke-width="3" points="' + poly + '"/><text x="30" y="262" font-size="12" fill="#64748B">' + esc(pts[0].date) + '</text><text x="930" y="262" font-size="12" fill="#64748B" text-anchor="end">' + esc(pts[pts.length - 1].date) + '</text></svg></div>';
  }
  root.innerHTML = '<div class="filters"><select onchange="STATE.selectedHistId=this.value;renderCurrentTab()">' + withHist.map(r => '<option value="' + esc(r.id) + '" ' + (r.id === sel ? 'selected' : '') + '>' + esc(r.name[STATE.lang] || r.name.en) + '</option>').join('') + '</select></div>' + chartHtml;
}

async function renderMap(root) {
  root.innerHTML = '<div class="card"><div style="margin-bottom:10px;display:flex;gap:12px;flex-wrap:wrap;font-size:12.5px"><span>🔴 ' + esc(t('status.SPILLING')) + '</span><span>🔵 ' + esc(t('status.OFFICIAL_DAILY')) + '</span><span>🟣 Hydropower / Mahaweli</span></div><div id="mapCanvas"></div></div>';
  const resData = await apiGet('/api/reservoirs?limit=200');
  const map = L.map('mapCanvas').setView([7.85, 80.65], 8);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map);
  for (const r of resData.items) {
    if (!r.coords || !r.coords.lat) continue;
    const col = r.spillGate && r.spillGate.isSpilling ? '#DC2626' : (['hydropower','mahaweli'].includes(r.category) ? '#7C3AED' : '#2563EB');
    L.circleMarker([r.coords.lat, r.coords.lng], { radius: 7, color: col, fillColor: col, fillOpacity: 0.85 })
      .addTo(map)
      .bindPopup('<strong>' + esc(r.name[STATE.lang] || r.name.en) + '</strong><br/>' + (r.reading.storagePercent ?? t('common.dataUnavailable')) + '% · <a href="#" onclick="openProfile(\\'' + esc(r.id) + '\\');return false;">' + esc(t('common.openProfile')) + '</a>');
  }
}

async function renderRivers(root) {
  const r = await apiGet('/api/stations');
  const seen = {}; const list = [];
  Object.values(r.stations || {}).forEach(s => { if (!seen[s.id]) { seen[s.id] = 1; list.push(s); } });
  root.innerHTML = '<div class="card"><h2 style="margin-bottom:4px">🌊 ' + esc(t('rivers.title')) + '</h2><p style="font-size:12.5px;color:var(--muted);margin-bottom:14px">' + esc(t('rivers.subtitle')) + '</p><div class="grid-2">' +
    list.map(s => '<div class="card"><strong>' + esc((s.i18n && s.i18n[STATE.lang]) || s.location) + '</strong><div style="font-size:12px;color:var(--muted);margin:4px 0">' + esc(s.district) + ' · ' + esc(s.basin) + '</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><a class="btn" href="/api/dashboard/' + encodeURIComponent(s.id) + '.png?lang=' + STATE.lang + '" target="_blank">📸 ' + esc(t('rivers.openDashboard')) + '</a><a class="btn" href="/api/waterlevel/' + encodeURIComponent(s.id) + '.png?lang=' + STATE.lang + '" target="_blank">📄 ' + esc(t('rivers.openA4')) + '</a></div></div>').join('') +
  '</div></div>';
}

async function renderSources(root) {
  const d = await apiGet('/api/water-sources');
  root.innerHTML = '<div class="card"><h2 style="margin-bottom:12px">📡 ' + esc(t('nav.sources')) + '</h2><table><thead><tr><th>' + esc(t('common.source')) + '</th><th>' + esc(t('common.authority')) + '</th><th>Mode</th><th>Status</th><th>Records</th></tr></thead><tbody>' +
    d.sources.map(s => '<tr><td><strong>' + esc(s.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(s.url || '') + '</div></td><td>' + esc(s.agency || '') + '</td><td>' + esc(s.accessMode || '') + '</td><td>' + statusBadge(s.lastStatus === 'OK' ? 'LIVE' : (s.lastStatus === 'PARTIAL' ? 'STALE' : 'UNAVAILABLE')) + '</td><td>' + esc(s.recordCount || 0) + '</td></tr>').join('') +
  '</tbody></table></div>';
}

async function openProfile(id) {
  const m = document.getElementById('profileModal');
  const b = document.getElementById('modalBody');
  m.classList.add('open');
  b.innerHTML = esc(t('common.loading'));
  const wb = await apiGet('/api/waterbodies/' + encodeURIComponent(id));
  const nm = (wb.name && (wb.name[STATE.lang] || wb.name.en)) || wb.id;
  const rd = wb.reading || {}; const sg = wb.spillGate || {}; const dis = wb.discharge || {}; const eng = wb.engineering || {};
  b.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">' +
      '<div><h2>🏞️ ' + esc(nm) + '</h2><div style="font-size:13px;color:var(--muted)">' + esc(wb.district || t('common.dataUnavailable')) + ' · ' + esc(wb.riverBasin || '') + ' · ' + esc(wb.managingAuthority || wb.ownership || '') + '</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<a href="/reservoirs/' + encodeURIComponent(wb.id) + '/card?lang=' + STATE.lang + '" target="_blank" class="btn btn-primary">🪪 ' + esc(t('common.viewCard')) + '</a>' +
        '<a href="/api/waterbodies/' + encodeURIComponent(wb.id) + '/card.png?lang=' + STATE.lang + '" target="_blank" class="btn">🖼️ ' + esc(t('common.downloadPng')) + '</a>' +
        '<a href="/api/waterbodies/' + encodeURIComponent(wb.id) + '/card.pdf?lang=' + STATE.lang + '" target="_blank" class="btn">📄 ' + esc(t('common.downloadPdf')) + '</a>' +
        '<button class="btn" onclick="closeModal()">✕ ' + esc(t('common.close')) + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="grid-2" style="margin-top:16px">' +
      '<div class="card"><h3>💧 ' + esc(t('reservoirs.storageCard')) + '</h3><p><strong>' + esc(t('reservoirs.currentLevel')) + ':</strong> ' + (rd.levelMsl != null ? rd.levelMsl + ' m MSL' : (rd.waterDepthFt != null ? rd.waterDepthFt + ' ft' : t('common.dataUnavailable'))) + '</p><p><strong>' + esc(t('reservoirs.storagePct')) + ':</strong> ' + (rd.storagePercent != null ? rd.storagePercent + '%' : t('common.dataUnavailable')) + '</p><p><strong>' + esc(t('reservoirs.available')) + ':</strong> ' + fmtVal(rd.effectiveStorageMcm ?? rd.grossStorageMcm, 'MCM') + '</p><p><strong>' + esc(t('reservoirs.grossCap')) + ':</strong> ' + fmtVal(eng.grossCapMcm ?? eng.grossCapacityMcm, 'MCM') + '</p><p><strong>' + esc(t('common.source')) + ':</strong> ' + esc(rd.sourceName || t('common.dataUnavailable')) + '</p></div>' +
      '<div class="card"><h3>🚧 ' + esc(t('reservoirs.spillGates')) + '</h3><p><strong>' + esc(t('reservoirs.totalGates')) + ' / ' + esc(t('reservoirs.openGates')) + ' / ' + esc(t('reservoirs.closedGates')) + ':</strong> ' + (sg.totalGates ?? t('common.dataUnavailable')) + ' / ' + (sg.openGates ?? t('common.dataUnavailable')) + ' / ' + (sg.closedGates ?? t('common.dataUnavailable')) + '</p><p><strong>' + esc(t('reservoirs.spillDischarge')) + ':</strong> ' + fmtVal(dis.spillDischargeCumecs, 'm³/s') + '</p><p><strong>' + esc(t('reservoirs.sluiceDischarge')) + ':</strong> ' + fmtVal(dis.sluiceDischargeCumecs, 'm³/s') + '</p></div>' +
    '</div>' +
    '<div class="disclaimer" style="margin-top:14px">⚠️ ' + esc(t('common.disclaimer')) + '</div>';
}

function closeModal() { document.getElementById('profileModal').classList.remove('open'); }

setLang(STATE.lang);
showTab(STATE.tab);
if (STATE.initialId) openProfile(STATE.initialId);
</script>
</body></html>`;
}

module.exports = { generateWebDashboardHTML };
