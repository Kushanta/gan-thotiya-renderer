/**
 * Gan Thotiya — National Water Monitoring Web Dashboard (Clean Light-Mode IoT UI)
 * Serves interactive multi-tab SPA across:
 *   River Monitoring · Reservoir Monitoring · Tank Monitoring · Spill Gate Monitoring
 *   Water Release Monitoring · Official Notices · Historical Data · Map View · Data Sources
 * Supports English / Sinhala / Tamil & direct profile URLs (/reservoirs/:id, /tanks/:id)
 */

function generateWebDashboardHTML({ initialTab = 'reservoirs', initialWaterbodyId = null, initialLang = 'si' } = {}) {
  return `<!doctype html>
<html lang="${initialLang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Gan Thotiya — National Reservoir, Tank & River Monitoring</title>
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
.btn{border:1px solid var(--border);background:#fff;padding:8px 14px;border-radius:9px;font:600 13px inherit;cursor:pointer;color:var(--text)}
.btn-primary{background:var(--blue);border-color:var(--blue);color:#fff}
.badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700}
.b-daily{background:#DBEAFE;color:#1D4ED8}.b-live{background:#DCFCE7;color:#15803D}.b-stale{background:#FEF3C7;color:#B45309}.b-unavail{background:#F1F5F9;color:#475569}.b-spill{background:#FEE2E2;color:#B91C1C}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;padding:10px 12px;background:#F8FAFC;border-bottom:1px solid var(--border);color:var(--muted);font-weight:700}
td{padding:10px 12px;border-bottom:1px solid #F1F5F9;vertical-align:middle}
tr.clickable{cursor:pointer}tr.clickable:hover{background:#F8FAFC}
.disclaimer{margin-top:20px;padding:12px 16px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;font-size:12.5px;color:#1E3A8A;font-weight:600}
.modal-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.55);display:none;align-items:flex-start;justify-content:center;padding:28px 16px;overflow-y:auto;z-index:100}
.modal-backdrop.open{display:flex}
.modal{background:#fff;border-radius:18px;max-width:1080px;width:100%;padding:24px;box-shadow:0 20px 50px rgba(15,23,42,.25)}
.grid-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.lang-pill{border:1px solid var(--border);background:#F8FAFC;padding:5px 10px;border-radius:8px;cursor:pointer;font:700 12px inherit}
.lang-pill.active{background:var(--blue);color:#fff;border-color:var(--blue)}
#mapCanvas{height:580px;border-radius:14px;border:1px solid var(--border)}
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="brand-icon">💧</div>
    <div>
      <div style="font-size:18px;font-weight:800" id="hdrTitle">Gan Thotiya — National Reservoir & Tank Monitoring</div>
      <div style="font-size:12px;color:var(--muted)" id="hdrSub">Verified Sri Lanka Official Water Storage, Spill Gates, Discharges & Safety Notices</div>
    </div>
  </div>
  <div style="display:flex;align-items:center;gap:8px">
    <button class="lang-pill" onclick="setLang('si')" id="lang-si">සිංහල</button>
    <button class="lang-pill" onclick="setLang('en')" id="lang-en">English</button>
    <button class="lang-pill" onclick="setLang('ta')" id="lang-ta">தமிழ்</button>
    <button class="btn" onclick="showTab('sources')">📡 Sources</button>
  </div>
</header>

<nav class="nav" id="navTabs">
  <button class="tab-btn" data-tab="rivers" onclick="showTab('rivers')">🌊 <span data-i18n="nav_rivers">River Monitoring</span></button>
  <button class="tab-btn" data-tab="reservoirs" onclick="showTab('reservoirs')">🏞️ <span data-i18n="nav_reservoirs">Reservoir Monitoring</span></button>
  <button class="tab-btn" data-tab="tanks" onclick="showTab('tanks')">🌾 <span data-i18n="nav_tanks">Tank Monitoring</span></button>
  <button class="tab-btn" data-tab="spill-gates" onclick="showTab('spill-gates')">🚧 <span data-i18n="nav_gates">Spill Gate Monitoring</span></button>
  <button class="tab-btn" data-tab="releases" onclick="showTab('releases')">🚿 <span data-i18n="nav_releases">Water Release Monitoring</span></button>
  <button class="tab-btn" data-tab="notices" onclick="showTab('notices')">📢 <span data-i18n="nav_notices">Official Notices</span></button>
  <button class="tab-btn" data-tab="history" onclick="showTab('history')">📈 <span data-i18n="nav_history">Historical Data</span></button>
  <button class="tab-btn" data-tab="map" onclick="showTab('map')">🗺️ <span data-i18n="nav_map">Map View</span></button>
</nav>

<main>
  <div id="contentArea">Loading verified hydrological data...</div>
  <div class="disclaimer" id="globalDisclaimer">
    ⚠️ Water-level and gate information is subject to official source updates. Follow official government warnings and emergency instructions (DMC Emergency Hotline: 117).
  </div>
</main>

<div class="modal-backdrop" id="profileModal" onclick="if(event.target===this)closeModal()">
  <div class="modal" id="modalBody"></div>
</div>

<script>
const STATE = {
  tab: ${JSON.stringify(initialTab)},
  lang: ${JSON.stringify(initialLang)},
  initialId: ${JSON.stringify(initialWaterbodyId)},
  reservoirs: null,
  tanks: null,
  notices: null,
  sources: null,
  rivers: null,
  map: null,
  resFilters: { category:'all', province:'all', district:'all', basin:'all', authority:'all', status:'all', spilling:'all', q:'', page:1 },
  tankFilters: { category:'all', province:'all', district:'all', q:'', page:1 },
  noticeFilter: 'all'
};

const I18N = {
  si: {
    nav_rivers:'ගංගා නිරීක්ෂණය', nav_reservoirs:'ජලාශ නිරීක්ෂණය', nav_tanks:'වැව් නිරීක්ෂණය',
    nav_gates:'වාන් දොරටු', nav_releases:'ජල මුදාහැරීම්', nav_notices:'නිල නිවේදන', nav_history:'ඉතිහාස දත්ත', nav_map:'සිතියම',
    hdrTitle:'ගං තොටියා — ජාතික ජලාශ, වැව් සහ ගංගා නිරීක්ෂණ පද්ධතිය',
    hdrSub:'ශ්‍රී ලංකාවේ නිල ජලාශ ධාරිතා, වාන් දොරටු, ජල මුදාහැරීම් සහ ආරක්ෂිත නිවේදන',
    disclaimer:'⚠️ ජල මට්ටම් සහ වාන් දොරටු තොරතුරු නිල රජයේ යාවත්කාලීන මත පදනම් වේ. හදිසි අවස්ථාවලදී නිල රජයේ සහ DMC (117) උපදෙස් පිළිපදින්න.'
  },
  en: {
    nav_rivers:'River Monitoring', nav_reservoirs:'Reservoir Monitoring', nav_tanks:'Tank Monitoring',
    nav_gates:'Spill Gate Monitoring', nav_releases:'Water Release Monitoring', nav_notices:'Official Notices', nav_history:'Historical Data', nav_map:'Map View',
    hdrTitle:'Gan Thotiya — National Reservoir, Tank & River Monitoring',
    hdrSub:'Official Sri Lanka Water Storage, Spill Gates, Discharges & Public Safety Notices',
    disclaimer:'⚠️ Water-level and gate information is subject to official source updates. Follow official government warnings and DMC (117) emergency instructions.'
  },
  ta: {
    nav_rivers:'ஆறு கண்காணிப்பு', nav_reservoirs:'நீர்த்தேக்க கண்காணிப்பு', nav_tanks:'குளங்கள் கண்காணிப்பு',
    nav_gates:'வான் கதவுகள்', nav_releases:'நீர் வெளியேற்றம்', nav_notices:'அதிகாரப்பூர்வ அறிவிப்புகள்', nav_history:'வரலாற்றுத் தரவு', nav_map:'வரைபடம்',
    hdrTitle:'கன் தொட்டியா — தேசிய நீர்த்தேக்கம், குளம் & ஆறு கண்காணிப்பு',
    hdrSub:'அதிகாரப்பூர்வ நீர் சேமிப்பு, வான் கதவு, நீர் வெளியேற்றம் மற்றும் பாதுகாப்பு அறிவிப்புகள்',
    disclaimer:'⚠️ நீர் மட்டம் மற்றும் கதவு தகவல்கள் அதிகாரப்பூர்வ மூலங்களுக்கு உட்பட்டவை. DMC (117) அவசர அறிவிப்புகளைப் பின்பற்றவும்.'
  }
};

function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function fmtNum(v,suffix=''){return v===null||v===undefined?'--':Number(v).toLocaleString()+suffix;}
function statusBadge(cls){
  const map={LIVE:'b-live',OFFICIAL_DAILY:'b-daily',STALE:'b-stale',UNAVAILABLE:'b-unavail',DATA_UNAVAILABLE:'b-unavail'};
  return '<span class="badge '+(map[cls]||'b-unavail')+'">'+esc(cls||'UNAVAILABLE')+'</span>';
}

function setLang(l){
  STATE.lang=l;
  document.querySelectorAll('.lang-pill').forEach(b=>b.classList.toggle('active',b.id==='lang-'+l));
  const t=I18N[l]||I18N.en;
  document.getElementById('hdrTitle').textContent=t.hdrTitle;
  document.getElementById('hdrSub').textContent=t.hdrSub;
  document.getElementById('globalDisclaimer').textContent=t.disclaimer;
  document.querySelectorAll('[data-i18n]').forEach(el=>{const k=el.getAttribute('data-i18n');if(t[k])el.textContent=t[k];});
  renderCurrentTab();
}

async function apiGet(url){
  const r=await fetch(url);
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}

function showTab(tab){
  STATE.tab=tab;
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  renderCurrentTab();
}

async function renderCurrentTab(){
  const root=document.getElementById('contentArea');
  try{
    if(STATE.tab==='reservoirs')await renderReservoirs(root);
    else if(STATE.tab==='tanks')await renderTanks(root);
    else if(STATE.tab==='spill-gates')await renderSpillGates(root);
    else if(STATE.tab==='releases')await renderReleases(root);
    else if(STATE.tab==='notices')await renderNotices(root);
    else if(STATE.tab==='history')await renderHistory(root);
    else if(STATE.tab==='map')await renderMap(root);
    else if(STATE.tab==='rivers')await renderRivers(root);
    else if(STATE.tab==='sources')await renderSources(root);
  }catch(e){
    root.innerHTML='<div class="card">Error loading data: '+esc(e.message)+'</div>';
  }
}

async function loadReservoirsData(){
  const f=STATE.resFilters;
  const qs=new URLSearchParams({category:f.category,province:f.province,district:f.district,basin:f.basin,authority:f.authority,status:f.status,spilling:f.spilling,q:f.q,page:f.page,limit:40});
  STATE.reservoirs=await apiGet('/api/reservoirs?'+qs.toString());
}

async function renderReservoirs(root){
  await loadReservoirsData();
  const d=STATE.reservoirs; const s=d.summary;
  const rows=d.items.map(r=>{
    const rd=r.reading||{}; const sg=r.spillGate||{}; const dis=r.discharge||{};
    const lvl=rd.levelMsl!==null?rd.levelMsl+' m MSL':(rd.waterDepthFt!==null?rd.waterDepthFt+' ft':'--');
    const stor=rd.effectiveStorageMcm!==null?rd.effectiveStorageMcm+' MCM':(rd.grossStorageMcm!==null?rd.grossStorageMcm+' MCM':'--');
    const pct=rd.storagePercent!==null?rd.storagePercent.toFixed(1)+'%':'--';
    const spillTag=sg.isSpilling?'<span class="badge b-spill">'+esc(sg.spillwayStatus)+'</span>':'<span class="badge b-unavail">Normal</span>';
    return '<tr class="clickable" onclick="openProfile(\\''+esc(r.id)+'\\')">'+
      '<td><strong>'+esc(r.name[STATE.lang]||r.name.en)+'</strong><div style="font-size:11px;color:var(--muted)">'+esc(r.categoryLabel[STATE.lang]||r.category)+' · '+esc(r.managingAuthority)+'</div></td>'+
      '<td>'+esc(r.district||'--')+'<div style="font-size:11px;color:var(--muted)">'+esc(r.riverBasin||'')+'</div></td>'+
      '<td><strong>'+esc(lvl)+'</strong></td>'+
      '<td><strong>'+esc(pct)+'</strong><div style="font-size:11px;color:var(--muted)">'+esc(stor)+'</div></td>'+
      '<td>'+spillTag+(dis.spillDischargeCumecs?'<div style="font-size:11px;color:#B91C1C;font-weight:700">'+dis.spillDischargeCumecs+' m³/s ('+dis.spillDischargeCusecs+' cusec)</div>':'')+'</td>'+
      '<td>'+statusBadge(rd.classification)+'<div style="font-size:11px;color:var(--muted)">'+esc(rd.publicationDate||'--')+'</div></td>'+
    '</tr>';
  }).join('');

  root.innerHTML =
    '<div class="kpi-grid">'+
      '<div class="card"><div class="kpi-lbl">Total Registered Reservoirs</div><div class="kpi-val">'+s.totalRegistered+'</div></div>'+
      '<div class="card"><div class="kpi-lbl">Official Daily / Live Data</div><div class="kpi-val" style="color:var(--blue)">'+s.withOfficialDailyOrLive+'</div></div>'+
      '<div class="card"><div class="kpi-lbl">Currently Spilling</div><div class="kpi-val" style="color:var(--red)">'+s.currentlySpilling+'</div></div>'+
      '<div class="card"><div class="kpi-lbl">Active Official Notices</div><div class="kpi-val" style="color:var(--amber)">'+s.withActiveNotices+'</div></div>'+
      '<div class="card"><div class="kpi-lbl">Unavailable / Specs Only</div><div class="kpi-val" style="color:var(--muted)">'+s.unavailableData+'</div></div>'+
    '</div>'+
    '<div class="card">'+
      '<div class="filters">'+
        '<input placeholder="Search reservoir, district, basin..." value="'+esc(STATE.resFilters.q)+'" onchange="STATE.resFilters.q=this.value;STATE.resFilters.page=1;renderCurrentTab()"/>'+
        '<select onchange="STATE.resFilters.category=this.value;STATE.resFilters.page=1;renderCurrentTab()">'+
          '<option value="all">All Reservoir Types</option><option value="major">Major</option><option value="medium">Medium</option><option value="mahaweli">Mahaweli</option><option value="hydropower">Hydropower</option>'+
        '</select>'+
        '<select onchange="STATE.resFilters.spilling=this.value;STATE.resFilters.page=1;renderCurrentTab()">'+
          '<option value="all">All Spill Statuses</option><option value="true">Spilling Only</option>'+
        '</select>'+
        '<select onchange="STATE.resFilters.status=this.value;STATE.resFilters.page=1;renderCurrentTab()">'+
          '<option value="all">All Data Statuses</option><option value="OFFICIAL_DAILY">Official Daily</option><option value="LIVE">Live</option><option value="STALE">Stale</option><option value="UNAVAILABLE">Unavailable</option>'+
        '</select>'+
      '</div>'+
      '<div style="overflow-x:auto"><table><thead><tr><th>Reservoir</th><th>District / Basin</th><th>Water Level</th><th>Storage</th><th>Spill & Discharge</th><th>Status & Date</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:13px">'+
        '<span>Showing page '+d.page+' of '+d.totalPages+' ('+d.totalFiltered+' reservoirs)</span>'+
        '<div style="display:flex;gap:8px">'+
          (d.page>1?'<button class="btn" onclick="STATE.resFilters.page--;renderCurrentTab()">← Prev</button>':'')+
          (d.page<d.totalPages?'<button class="btn" onclick="STATE.resFilters.page++;renderCurrentTab()">Next →</button>':'')+
        '</div>'+
      '</div>'+
    '</div>';
}

async function renderTanks(root){
  const f=STATE.tankFilters;
  const qs=new URLSearchParams({category:f.category,province:f.province,district:f.district,q:f.q,page:f.page,limit:40});
  const d=await apiGet('/api/tanks?'+qs.toString());
  STATE.tanks=d;
  const rows=d.items.map(t=>
    '<tr class="clickable" onclick="openProfile(\\''+esc(t.id)+'\\')">'+
      '<td><strong>'+esc(t.name[STATE.lang]||t.name.en)+'</strong><div style="font-size:11px;color:var(--muted)">'+esc(t.categoryLabel[STATE.lang]||t.category)+'</div></td>'+
      '<td>'+esc(t.district||'--')+' / '+esc(t.dsd||'--')+'</td>'+
      '<td>'+esc(t.gnd||'--')+'</td>'+
      '<td>'+esc(t.riverBasin||'--')+'</td>'+
      '<td>'+esc(t.ownership||'--')+'</td>'+
      '<td><span class="badge b-stale">Live Water Level Data Not Available</span></td>'+
    '</tr>'
  ).join('');

  root.innerHTML =
    '<div class="kpi-grid">'+
      '<div class="card"><div class="kpi-lbl">Official NSDI Tank Inventory</div><div class="kpi-val">'+fmtNum(d.summary.totalOfficialNsdiTanks)+'</div></div>'+
      '<div class="card"><div class="kpi-lbl">Locally Indexed Tanks</div><div class="kpi-val" style="color:var(--teal)">'+fmtNum(d.summary.cachedInventoryCount)+'</div></div>'+
      '<div class="card"><div class="kpi-lbl">Live Sensor Equipped</div><div class="kpi-val">'+d.summary.withLiveSensors+'</div></div>'+
    '</div>'+
    '<div class="card">'+
      '<div class="filters">'+
        '<input placeholder="Search minor / village tank or district..." value="'+esc(STATE.tankFilters.q)+'" onchange="STATE.tankFilters.q=this.value;STATE.tankFilters.page=1;renderCurrentTab()"/>'+
        '<select onchange="STATE.tankFilters.district=this.value;STATE.tankFilters.page=1;renderCurrentTab()">'+
          '<option value="all">All Districts</option>'+
          ['Anuradhapura','Kurunegala','Polonnaruwa','Ampara','Moneragala','Puttalam','Hambantota','Vavuniya','Mannar','Mullaitivu','Kilinochchi','Trincomalee','Batticaloa','Badulla','Matale'].map(x=>'<option value="'+x+'" '+(STATE.tankFilters.district===x?'selected':'')+'>'+x+'</option>').join('')+
        '</select>'+
      '</div>'+
      '<div style="overflow-x:auto"><table><thead><tr><th>Tank Name</th><th>District / DSD</th><th>GND</th><th>River Basin</th><th>Authority / Ownership</th><th>Telemetry</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<div style="display:flex;justify-content:space-between;margin-top:12px;font-size:13px"><span>Page '+d.page+' of '+d.totalPages+' ('+d.totalFiltered+' matching tanks)</span>'+
      '<div style="display:flex;gap:8px">'+(d.page>1?'<button class="btn" onclick="STATE.tankFilters.page--;renderCurrentTab()">← Prev</button>':'')+(d.page<d.totalPages?'<button class="btn" onclick="STATE.tankFilters.page++;renderCurrentTab()">Next →</button>':'')+'</div></div>'+
    '</div>';
}

async function renderSpillGates(root){
  const d=await apiGet('/api/reservoirs?spilling=true&limit=100');
  const cards=d.items.map(r=>{
    const sg=r.spillGate||{}; const dis=r.discharge||{};
    const gateList=(sg.gates||[]).length>0
      ? sg.gates.map(g=>'<span class="badge b-spill" style="margin:2px">Gate '+String(g.gateNo).padStart(2,'0')+': '+g.openingInches+'"</span>').join('')
      : '<span style="font-size:12px;color:var(--muted)">'+esc(sg.detailsUnavailableReason||(sg.ungatedSpilling?'Ungated overflow spilling':'Gate breakdown not published'))+'</span>';
    return '<div class="card clickable" onclick="openProfile(\\''+esc(r.id)+'\\')">'+
      '<div style="display:flex;justify-content:space-between;align-items:center"><strong>'+esc(r.name[STATE.lang]||r.name.en)+'</strong><span class="badge b-spill">'+esc(sg.spillwayStatus)+'</span></div>'+
      '<div style="font-size:12px;color:var(--muted);margin:4px 0 8px">'+esc(r.district||'--')+' · Total Gates: '+(sg.totalGates??'--')+' · Open: '+(sg.openGates??'--')+' · Closed: '+(sg.closedGates??'--')+'</div>'+
      '<div style="margin-bottom:8px">'+gateList+'</div>'+
      '<div style="font-size:12.5px;font-weight:700">Spill Discharge: '+(dis.spillDischargeCumecs!==null?dis.spillDischargeCumecs+' m³/s ('+dis.spillDischargeCusecs+' cusec)':'Unavailable')+'</div>'+
      '<div style="font-size:11px;color:var(--muted);margin-top:4px">Official Remarks: '+esc(sg.rawRemarks||'--')+'</div>'+
    '</div>';
  }).join('');
  root.innerHTML='<h2 style="margin-bottom:12px;font-size:18px">🚧 Active Spill Gates & Spilling Reservoirs ('+d.items.length+')</h2><div class="grid-2">'+cards+'</div>';
}

async function renderReleases(root){
  const d=await apiGet('/api/reservoirs?limit=150');
  const rel=d.items.filter(r=>r.discharge&&(r.discharge.spillDischargeCumecs||r.discharge.sluiceDischargeCumecs||r.discharge.downstreamDischargeCumecs||r.discharge.diversionCumecs));
  const rows=rel.map(r=>{const dis=r.discharge;return '<tr class="clickable" onclick="openProfile(\\''+esc(r.id)+'\\')">'+
    '<td><strong>'+esc(r.name.en)+'</strong><div style="font-size:11px;color:var(--muted)">'+esc(r.district||'--')+'</div></td>'+
    '<td>'+(dis.spillDischargeCumecs!==null?dis.spillDischargeCumecs+' m³/s ('+dis.spillDischargeCusecs+' cusec)':'--')+'</td>'+
    '<td>'+(dis.sluiceDischargeCumecs!==null?dis.sluiceDischargeCumecs+' m³/s ('+dis.sluiceDischargeCusecs+' cusec)':'--')+'</td>'+
    '<td>'+(dis.downstreamDischargeCumecs!==null?dis.downstreamDischargeCumecs+' m³/s ('+dis.downstreamDischargeCusecs+' cusec)':'--')+'</td>'+
    '<td>'+esc(dis.originalUnit||'--')+'</td>'+
    '<td>'+esc(r.reading.publicationDate||'--')+'</td>'+
  '</tr>';}).join('');
  root.innerHTML='<div class="card"><h2 style="margin-bottom:12px;font-size:18px">🚿 Water Release Monitoring ('+rel.length+' Active Reporting Reservoirs)</h2><table><thead><tr><th>Reservoir</th><th>Spill Discharge</th><th>Sluice / Canal</th><th>Downstream</th><th>Original Unit</th><th>Reported</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}

async function renderNotices(root){
  const d=await apiGet('/api/notices?category='+encodeURIComponent(STATE.noticeFilter));
  if(!d.sourceAvailable){
    root.innerHTML='<div class="card" style="background:#FEF3C7;border-color:#FDE68A"><strong>⚠️ '+esc(d.unavailableMessage||'Notice source temporarily unavailable')+'</strong></div>';
    return;
  }
  const cards=d.items.map(n=>'<div class="card" style="margin-bottom:12px">'+
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'+
      '<strong>'+esc(n.title)+'</strong>'+
      '<span class="badge '+(n.category==='ACTIVE'?'b-spill':(n.category==='CANCELLED'?'b-live':'b-unavail'))+'">'+esc(n.category)+' · '+esc(n.linkConfidence)+'</span>'+
    '</div>'+
    '<div style="font-size:12px;color:var(--muted);margin:4px 0">Authority: '+esc(n.issuingAuthority)+' · Date: '+esc(n.issuedDate||'--')+' '+esc(n.issuedTime||'')+'</div>'+
    '<div style="font-size:13px;margin:6px 0">'+esc(n.message)+'</div>'+
    (n.waterbodyNames&&n.waterbodyNames.length?'<div style="font-size:12px"><strong>Linked Waterbodies:</strong> '+esc(n.waterbodyNames.join(', '))+'</div>':'')+
    (n.pdfUrl?'<a href="'+esc(n.pdfUrl)+'" target="_blank" style="display:inline-block;margin-top:6px;color:var(--blue);font-weight:700;font-size:12.5px">📄 View Official Government PDF →</a>':'')+
  '</div>').join('');
  root.innerHTML='<div class="filters"><select onchange="STATE.noticeFilter=this.value;renderCurrentTab()"><option value="all">All Notice Categories</option><option value="ACTIVE">ACTIVE</option><option value="EXPIRED">EXPIRED</option><option value="CANCELLED">CANCELLED</option></select></div>'+cards;
}

async function renderHistory(root){
  const d=await apiGet('/api/reservoirs?limit=200');
  const withHist=d.items.filter(r=>r.history&&r.history.length>=2);
  const sel=STATE.selectedHistId||(withHist[0]&&withHist[0].id)||'';
  const cur=withHist.find(r=>r.id===sel)||withHist[0];
  let chartHtml='<div class="card">No historical series loaded yet.</div>';
  if(cur){
    const pts=cur.history.slice(-30);
    const maxV=Math.max(100,...pts.map(p=>p.pct||0));
    const poly=pts.map((p,i)=>Math.round(30+(i/(pts.length-1))*900)+','+Math.round(240-((p.pct||0)/maxV)*200)).join(' ');
    chartHtml='<div class="card"><h3>'+esc(cur.name.en)+' — Historical Effective Storage (%)</h3><svg viewBox="0 0 960 270" style="width:100%;max-height:290px;margin-top:10px"><polyline fill="none" stroke="#2563EB" stroke-width="3" points="'+poly+'"/><text x="30" y="262" font-size="12" fill="#64748B">'+esc(pts[0].date)+'</text><text x="930" y="262" font-size="12" fill="#64748B" text-anchor="end">'+esc(pts[pts.length-1].date)+'</text></svg></div>';
  }
  root.innerHTML='<div class="filters"><select onchange="STATE.selectedHistId=this.value;renderCurrentTab()">'+withHist.map(r=>'<option value="'+esc(r.id)+'" '+(r.id===sel?'selected':'')+'>'+esc(r.name.en)+' ('+r.history.length+' days)</option>').join('')+'</select></div>'+chartHtml;
}

async function renderMap(root){
  root.innerHTML='<div class="card"><div style="margin-bottom:10px;display:flex;gap:12px;flex-wrap:wrap;font-size:12.5px"><span>🔴 Spilling Reservoir</span><span>🔵 Daily/Live Reservoir</span><span>🟣 Hydropower / Mahaweli</span><span>🟢 Minor / Village Tank (Inventory)</span></div><div id="mapCanvas"></div></div>';
  const [resData, tnkData] = await Promise.all([apiGet('/api/reservoirs?limit=200'), apiGet('/api/tanks?limit=150')]);
  const map=L.map('mapCanvas').setView([7.85,80.65],8);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'}).addTo(map);
  for(const r of resData.items){
    if(!r.coords||!r.coords.lat)continue;
    const col=r.spillGate&&r.spillGate.isSpilling?'#DC2626':(['hydropower','mahaweli'].includes(r.category)?'#7C3AED':'#2563EB');
    L.circleMarker([r.coords.lat,r.coords.lng],{radius:7,color:col,fillColor:col,fillOpacity:0.85}).addTo(map).bindPopup('<strong>'+esc(r.name.en)+'</strong><br/>'+(r.reading.storagePercent??'--')+'% · <a href="#" onclick="openProfile(\\''+esc(r.id)+'\\');return false;">Open Profile</a>');
  }
  for(const t of tnkData.items){
    if(!t.coords||!t.coords.lat)continue;
    L.circleMarker([t.coords.lat,t.coords.lng],{radius:4,color:'#16A34A',fillColor:'#22C55E',fillOpacity:0.65}).addTo(map).bindPopup('<strong>'+esc(t.name.en)+'</strong><br/>Live Water Level Data Not Available<br/><a href="#" onclick="openProfile(\\''+esc(t.id)+'\\');return false;">Open Tank Profile</a>');
  }
}

async function renderRivers(root){
  const r=await apiGet('/api/stations');
  const seen={}; const list=[];
  Object.values(r.stations||{}).forEach(s=>{if(!seen[s.id]){seen[s.id]=1;list.push(s);}});
  root.innerHTML='<div class="card"><h2 style="margin-bottom:12px">🌊 Existing Gan Thotiya River Monitoring ('+list.length+' RiverNet Stations)</h2><div class="grid-2">'+
    list.slice(0,30).map(s=>'<div class="card"><strong>'+esc(s.i18n&&s.i18n[STATE.lang]||s.location)+'</strong><div style="font-size:12px;color:var(--muted);margin:4px 0">'+esc(s.district)+' · '+esc(s.basin)+'</div><a href="/api/dashboard/'+encodeURIComponent(s.id)+'.png?lang='+STATE.lang+'" target="_blank" style="color:var(--blue);font-size:12.5px;font-weight:700">📸 Open HD Telemetry Dashboard PNG →</a></div>').join('')+
  '</div></div>';
}

async function renderSources(root){
  const d=await apiGet('/api/water-sources');
  root.innerHTML='<div class="card"><h2 style="margin-bottom:12px">📡 Official Data Sources Health & Access Status</h2><table><thead><tr><th>Source</th><th>Agency</th><th>Mode</th><th>Status</th><th>Records / Notes</th></tr></thead><tbody>'+
    d.sources.map(s=>'<tr><td><strong>'+esc(s.name)+'</strong><div style="font-size:11px;color:var(--muted)">'+esc(s.url||'')+'</div></td><td>'+esc(s.agency||'')+'</td><td>'+esc(s.accessMode||'')+'</td><td>'+statusBadge(s.lastStatus==='OK'?'LIVE':(s.lastStatus==='PARTIAL'?'STALE':'UNAVAILABLE'))+'</td><td>'+esc(s.recordCount||0)+(s.lastError?' — '+esc(s.lastError):'')+'</td></tr>').join('')+
  '</tbody></table></div>';
}

async function openProfile(id){
  const m=document.getElementById('profileModal');
  const b=document.getElementById('modalBody');
  m.classList.add('open');
  b.innerHTML='Loading verified profile...';
  const wb=await apiGet('/api/waterbodies/'+encodeURIComponent(id));
  if(wb.id.startsWith('TNK_')){
    b.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><h2>🌾 '+esc(wb.name[STATE.lang]||wb.name.en)+'</h2><button class="btn" onclick="closeModal()">✕ Close</button></div>'+
      '<p style="margin:8px 0;color:var(--amber);font-weight:700">Live Water Level Data Not Available ('+esc(wb.sourceName)+')</p>'+
      '<div class="grid-2" style="margin-top:12px"><div class="card"><p><strong>District:</strong> '+esc(wb.district||'--')+'</p><p><strong>DSD:</strong> '+esc(wb.dsd||'--')+'</p><p><strong>GND:</strong> '+esc(wb.gnd||'--')+'</p><p><strong>River Basin:</strong> '+esc(wb.riverBasin||'--')+'</p><p><strong>Authority:</strong> '+esc(wb.ownership||'--')+'</p></div>'+
      '<div class="card"><a href="/api/tanks/'+encodeURIComponent(wb.id)+'/card.png?lang='+STATE.lang+'" target="_blank" class="btn btn-primary" style="display:inline-block;text-decoration:none">📸 View Tank Profile Card PNG</a></div></div>';
    return;
  }
  const rd=wb.reading||{}; const sg=wb.spillGate||{}; const dis=wb.discharge||{}; const eng=wb.engineering||{};
  b.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h2>🏞️ '+esc(wb.name[STATE.lang]||wb.name.en)+'</h2><div style="font-size:13px;color:var(--muted)">'+esc(wb.district||'--')+' · '+esc(wb.riverBasin||'--')+' · '+esc(wb.managingAuthority)+'</div></div><div><a href="/api/reservoirs/'+encodeURIComponent(wb.id)+'/card.png?lang='+STATE.lang+'" target="_blank" class="btn btn-primary" style="text-decoration:none;margin-right:8px">📸 HD PNG Card</a><button class="btn" onclick="closeModal()">✕ Close</button></div></div>'+
    '<div class="grid-2" style="margin-top:16px">'+
      '<div class="card"><h3>💧 Water Storage</h3><p><strong>Water Level:</strong> '+esc(rd.levelMsl!==null?rd.levelMsl+' m MSL':(rd.waterDepthFt!==null?rd.waterDepthFt+' ft':'--'))+'</p><p><strong>Storage %:</strong> '+esc(rd.storagePercent!==null?rd.storagePercent+'% ('+rd.percentageBasis+')':'--')+'</p><p><strong>Available:</strong> '+esc(rd.effectiveStorageMcm??rd.grossStorageMcm??'--')+' MCM</p><p><strong>Gross Capacity:</strong> '+esc(eng.grossCapMcm??'--')+' MCM</p><p><strong>FSL / HFL:</strong> '+esc(eng.fslMsl||eng.fsdFt||'--')+' / '+esc(eng.hflMsl||'--')+'</p><p><strong>Source:</strong> '+esc(rd.sourceName||'--')+' ('+esc(rd.publicationDate||'--')+')</p></div>'+
      '<div class="card"><h3>🚧 Spill Gates & Discharge</h3><p><strong>Status:</strong> '+esc(sg.spillwayStatus||'--')+'</p><p><strong>Total / Open / Closed Gates:</strong> '+(sg.totalGates??'--')+' / '+(sg.openGates??'--')+' / '+(sg.closedGates??'--')+'</p>'+((sg.gates||[]).length?'<ul>'+sg.gates.map(g=>'<li>Gate '+String(g.gateNo).padStart(2,'0')+': '+esc(g.status)+' '+esc(g.openingRaw||'')+'</li>').join('')+'</ul>':'<p style="font-size:12px;color:var(--muted)">'+esc(sg.detailsUnavailableReason||'')+'</p>')+'<p style="margin-top:8px"><strong>Spill Discharge:</strong> '+(dis.spillDischargeCumecs!==null?dis.spillDischargeCumecs+' m³/s ('+dis.spillDischargeCusecs+' cusec)':'--')+'</p><p><strong>Sluice Release:</strong> '+(dis.sluiceDischargeCumecs!==null?dis.sluiceDischargeCumecs+' m³/s ('+dis.sluiceDischargeCusecs+' cusec)':'--')+'</p></div>'+
    '</div>'+
    '<div class="disclaimer" style="margin-top:14px">'+esc(wb.disclaimer)+'</div>';
}

function closeModal(){document.getElementById('profileModal').classList.remove('open');}

setLang(STATE.lang);
showTab(STATE.tab);
if(STATE.initialId)openProfile(STATE.initialId);
</script>
</body></html>`;
}

module.exports = { generateWebDashboardHTML };
