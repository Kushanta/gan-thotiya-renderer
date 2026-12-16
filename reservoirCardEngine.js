/**
 * Gan Thotiya — 1:2 Portrait Reservoir & Tank Information Card Engine (1080 x 2160)
 * Part 4 compliant: Clean white/light background, blue hydro theme, responsive preview,
 * full trilingual support (si / en / ta), dynamic gate counts, zero missing-as-zero values,
 * historical SVG chart, and HD PNG / PDF export via Puppeteer.
 */

const { getStationMapHTML } = require('./mapService');
const { DISTRICT_I18N, round2, acftToMcm } = require('./utils/hydroUtils');
const { t, normalizeLang } = require('./utils/i18n');

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtVal(val, unit = '', decimals = 2, naLabel = 'Data Unavailable') {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return `<span style="color:#64748B;font-weight:600;font-size:0.9em">${escapeHtml(naLabel)}</span>`;
  }
  const num = Number(val);
  const formatted = Number.isInteger(num) && decimals === 0 ? String(num) : num.toFixed(decimals);
  return `${escapeHtml(formatted)}${unit ? ` <span style="font-size:0.78em;font-weight:600;color:#475569">${escapeHtml(unit)}</span>` : ''}`;
}

function getFreshnessMeta(classification, lang) {
  const map = {
    LIVE: { label: t(lang, 'status.LIVE'), bg: '#DCFCE7', fg: '#15803D', border: '#86EFAC' },
    OFFICIAL_DAILY: { label: t(lang, 'status.OFFICIAL_DAILY'), bg: '#DBEAFE', fg: '#1D4ED8', border: '#93C5FD' },
    MANUALLY_ENTERED: { label: t(lang, 'status.MANUALLY_ENTERED'), bg: '#EDE9FE', fg: '#6D28D9', border: '#C4B5FD' },
    STALE: { label: t(lang, 'status.STALE'), bg: '#FEF3C7', fg: '#B45309', border: '#FCD34D' },
    UNAVAILABLE: { label: t(lang, 'status.UNAVAILABLE'), bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' },
    DATA_UNAVAILABLE: { label: t(lang, 'status.DATA_UNAVAILABLE'), bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' }
  };
  return map[classification] || map.UNAVAILABLE;
}

function buildHistoryChartSvg(history, lang) {
  const valid = (history || [])
    .filter(p => p && (p.storageMcm != null || p.storageAcft != null || p.levelFt != null))
    .slice(-45);

  if (valid.length < 2) {
    return `<div style="height:210px;display:flex;align-items:center;justify-content:center;color:#64748B;font-size:15px;font-weight:600;background:#F8FAFC;border-radius:14px;border:1px dashed #CBD5E1">${escapeHtml(t(lang, 'reservoirs.noHistory'))}</div>`;
  }

  const useLevelOnly = valid.every(p => p.storageMcm == null && p.storageAcft == null);
  const vals = valid.map(p => useLevelOnly ? Number(p.levelFt) : (p.storageMcm != null ? Number(p.storageMcm) : acftToMcm(p.storageAcft)));
  const unitLabel = useLevelOnly ? 'ft' : 'MCM';
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const W = 940;
  const H = 220;
  const padL = 62;
  const padR = 20;
  const padT = 22;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const coords = vals.map((v, idx) => {
    const x = padL + (idx / (vals.length - 1)) * plotW;
    const y = padT + (1 - (v - min) / span) * plotH;
    return [x, y];
  });

  const polyline = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${padL},${H - padB} ${polyline} ${W - padR},${H - padB}`;

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
    <defs>
      <linearGradient id="gtBlueGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2563EB" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#2563EB" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#E2E8F0" stroke-dasharray="4 4"/>
    <line x1="${padL}" y1="${padT + plotH / 2}" x2="${W - padR}" y2="${padT + plotH / 2}" stroke="#E2E8F0" stroke-dasharray="4 4"/>
    <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#CBD5E1"/>
    <text x="${padL - 8}" y="${padT + 5}" text-anchor="end" font-size="12" fill="#475569" font-weight="700">${max.toFixed(1)} ${unitLabel}</text>
    <text x="${padL - 8}" y="${H - padB + 4}" text-anchor="end" font-size="12" fill="#475569" font-weight="700">${min.toFixed(1)} ${unitLabel}</text>
    <polygon points="${area}" fill="url(#gtBlueGrad)"/>
    <polyline points="${polyline}" fill="none" stroke="#1D4ED8" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${coords[coords.length - 1][0]}" cy="${coords[coords.length - 1][1]}" r="5.5" fill="#1D4ED8" stroke="#fff" stroke-width="2"/>
    <text x="${padL}" y="${H - 10}" font-size="12" fill="#64748B" font-weight="600">${escapeHtml(valid[0].date || '')}</text>
    <text x="${W - padR}" y="${H - 10}" text-anchor="end" font-size="12" fill="#64748B" font-weight="600">${escapeHtml(valid[valid.length - 1].date || '')}</text>
  </svg>`;
}

function buildDynamicGateSection(sg, lang) {
  const na = t(lang, 'common.dataUnavailable');
  const gates = Array.isArray(sg && sg.gates) ? sg.gates : [];
  const totalGates = sg && sg.totalGates != null ? Number(sg.totalGates) : null;
  const openGates = sg && sg.openGates != null ? Number(sg.openGates) : null;
  const closedGates = (totalGates !== null && openGates !== null && totalGates >= openGates)
    ? (totalGates - openGates)
    : null;

  let gateChipsHtml = '';
  if (gates.length > 0) {
    gateChipsHtml = `<div class="gate-grid">${gates.map((g, i) => {
      const gateNo = escapeHtml(g.gateNo || g.gateNumber || String(i + 1));
      const isOpen = g.isOpen === true || (g.openingFt != null && Number(g.openingFt) > 0) || (g.openingCm != null && Number(g.openingCm) > 0);
      const openingLabel = g.openingFt != null ? `${Number(g.openingFt)} ft` : (g.openingCm != null ? `${Number(g.openingCm)} cm` : (g.openingInches != null ? `${Number(g.openingInches)}"` : (isOpen ? t(lang, 'reservoirs.open') : t(lang, 'reservoirs.closed'))));
      return `<div class="gate-chip ${isOpen ? 'open' : 'closed'}">
        <div style="font-weight:800;font-size:13px">#${gateNo}</div>
        <div style="font-size:11px;font-weight:700;margin-top:2px">${escapeHtml(openingLabel)}</div>
      </div>`;
    }).join('')}</div>`;
  } else if (totalGates !== null && openGates !== null && totalGates > 0 && totalGates <= 60) {
    // Only render individual gate summary slots when openGates & totalGates are BOTH officially verified
    const chips = [];
    for (let i = 1; i <= totalGates; i++) {
      const isOpen = i <= openGates;
      chips.push(`<div class="gate-chip ${isOpen ? 'open' : 'closed'}">
        <div style="font-weight:800;font-size:13px">G${i}</div>
        <div style="font-size:11px;font-weight:700;margin-top:2px">${escapeHtml(isOpen ? t(lang, 'reservoirs.open') : t(lang, 'reservoirs.closed'))}</div>
      </div>`);
    }
    gateChipsHtml = `<div class="gate-grid">${chips.join('')}</div>`;
  } else {
    gateChipsHtml = `<div style="padding:14px 16px;background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:12px;color:#475569;font-size:13.5px;font-weight:600">
      ${escapeHtml(sg && sg.detailsUnavailableReason ? sg.detailsUnavailableReason : t(lang, 'common.notReported'))}
    </div>`;
  }

  return `<section class="panel">
    <div class="sec-head">
      <span class="sec-title">🚧 ${escapeHtml(t(lang, 'reservoirs.spillGates'))}</span>
      <span class="pill ${sg && sg.isSpilling ? 'pill-red' : 'pill-blue'}">${escapeHtml((sg && sg.spillwayStatus) || na)}</span>
    </div>
    <div class="stat-3">
      <div class="mini-box"><div class="lbl">${escapeHtml(t(lang, 'reservoirs.totalGates'))}</div><div class="val">${fmtVal(totalGates, '', 0, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(lang, 'reservoirs.openGates'))}</div><div class="val" style="color:${openGates > 0 ? '#DC2626' : '#0F172A'}">${fmtVal(openGates, '', 0, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(lang, 'reservoirs.closedGates'))}</div><div class="val" style="color:#15803D">${fmtVal(closedGates, '', 0, na)}</div></div>
    </div>
    <div style="margin-top:14px">
      <div style="font-size:13px;font-weight:700;color:#475569;margin-bottom:8px">${escapeHtml(t(lang, 'reservoirs.gateOpenings'))}</div>
      ${gateChipsHtml}
    </div>
  </section>`;
}

async function generateReservoirCardHTML(res, lang = 'si', options = {}) {
  const L = normalizeLang(lang);
  const na = t(L, 'common.dataUnavailable');
  const name = (res.name && (res.name[L] || res.name.en)) || res.id;
  const engName = (res.name && res.name.en) || '';
  const distObj = DISTRICT_I18N[res.district] || {};
  const distName = distObj[L] || res.district || na;

  const r = res.reading || {};
  const sg = res.spillGate || {};
  const eng = res.engineering || {};
  const dis = res.discharge || {};
  const fresh = getFreshnessMeta(r.classification, L);

  const pct = r.storagePercent != null ? Math.min(100, Math.max(0, Number(r.storagePercent))) : null;
  const barColor = sg.isSpilling ? '#DC2626' : (pct != null && pct >= 85 ? '#D97706' : '#2563EB');

  const chartSvg = buildHistoryChartSvg(res.history, L);
  const activeNotice = (res.notices || []).find(n => n.category === 'ACTIVE' && !n.isExpired);

  return `<!doctype html>
<html lang="${escapeHtml(L)}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(name)} — Gan Thotiya 1:2 Reservoir Data Card</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700;800&display=swap" rel="stylesheet"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #E2E8F0;
    color: #0F172A;
    font-family: 'Noto Sans Sinhala', 'Noto Sans Tamil', 'Inter', system-ui, sans-serif;
    display: flex;
    justify-content: center;
    padding: ${options.forPrint ? '0' : '24px 12px'};
  }
  .canvas {
    width: 100%;
    max-width: 1080px;
    ${options.forPrint ? 'width: 1080px; height: 2160px; overflow: hidden;' : 'aspect-ratio: 1 / 2; min-height: 1800px;'}
    background: linear-gradient(180deg, #F0F6FF 0%, #FFFFFF 18%, #F8FAFC 100%);
    padding: 34px 36px 28px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    border-radius: ${options.forPrint ? '0' : '20px'};
    box-shadow: ${options.forPrint ? 'none' : '0 20px 50px rgba(15,23,42,0.14)'};
  }
  .hero {
    background: linear-gradient(135deg, #1E3A8A 0%, #1D4ED8 55%, #0284C7 100%);
    color: #FFFFFF;
    border-radius: 22px;
    padding: 26px 28px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
  }
  .brand-tag { font-size: 13px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.9; margin-bottom: 6px; }
  .hero h1 { font-size: 36px; line-height: 1.2; font-weight: 800; }
  .hero-sub { font-size: 16px; font-weight: 600; opacity: 0.92; margin-top: 8px; }
  .status-pill {
    padding: 10px 18px; border-radius: 999px; font-size: 14px; font-weight: 800;
    background: ${fresh.bg}; color: ${fresh.fg}; border: 2px solid ${fresh.border};
    white-space: nowrap;
  }
  .panel {
    background: #FFFFFF;
    border: 1.5px solid #E2E8F0;
    border-radius: 20px;
    padding: 20px 24px;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
  }
  .sec-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; gap: 10px; }
  .sec-title { font-size: 19px; font-weight: 800; color: #0F172A; }
  .pill { padding: 5px 14px; border-radius: 999px; font-size: 13px; font-weight: 800; }
  .pill-blue { background: #DBEAFE; color: #1D4ED8; }
  .pill-red { background: #FEE2E2; color: #B91C1C; }
  .kpi-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .kpi-card {
    background: #EFF6FF;
    border: 1.5px solid #BFDBFE;
    border-radius: 18px;
    padding: 18px 20px;
  }
  .kpi-card .lbl { font-size: 14px; font-weight: 700; color: #1E40AF; }
  .kpi-card .big { font-size: 40px; font-weight: 800; color: #0F172A; margin: 6px 0; line-height: 1.1; }
  .kpi-card .sub { font-size: 13.5px; color: #334155; font-weight: 600; }
  .stat-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .stat-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .mini-box {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 14px;
    padding: 12px 14px;
  }
  .mini-box .lbl { font-size: 12.5px; color: #475569; font-weight: 700; }
  .mini-box .val { font-size: 20px; font-weight: 800; color: #0F172A; margin-top: 4px; }
  .bar-bg { height: 22px; background: #E2E8F0; border-radius: 999px; overflow: hidden; margin: 10px 0 8px; }
  .bar-fill { height: 100%; border-radius: 999px; background: ${barColor}; }
  .gate-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px; }
  .gate-chip {
    border-radius: 10px; padding: 8px 6px; text-align: center; border: 1.5px solid;
  }
  .gate-chip.open { background: #FEF2F2; border-color: #FCA5A5; color: #991B1B; }
  .gate-chip.closed { background: #F0FDF4; border-color: #BBF7D0; color: #166534; }
  .meta-table { width: 100%; border-collapse: collapse; font-size: 14px; }
  .meta-table td { padding: 8px 4px; border-bottom: 1px solid #F1F5F9; }
  .meta-table td:first-child { color: #475569; font-weight: 700; width: 42%; }
  .meta-table td:last-child { color: #0F172A; font-weight: 700; text-align: right; }
  .disclaimer {
    margin-top: auto;
    background: #FEF2F2;
    border: 1.5px solid #FECACA;
    border-radius: 16px;
    padding: 14px 18px;
    color: #991B1B;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.45;
  }
  .toolbar { position: fixed; bottom: 20px; right: 20px; display: ${options.forPrint ? 'none' : 'flex'}; gap: 10px; z-index: 50; }
  .tb-btn { background: #1D4ED8; color: #fff; border: none; padding: 11px 16px; border-radius: 10px; font: 700 13px inherit; text-decoration: none; box-shadow: 0 6px 18px rgba(29,78,216,0.35); cursor: pointer; }
</style>
</head>
<body>
${!options.forPrint ? `<div class="toolbar">
  <a class="tb-btn" href="/api/reservoirs/${encodeURIComponent(res.id)}/card.png?lang=${encodeURIComponent(L)}" target="_blank">🖼️ PNG (1080×2160)</a>
  <a class="tb-btn" style="background:#0F172A" href="/api/reservoirs/${encodeURIComponent(res.id)}/card.pdf?lang=${encodeURIComponent(L)}" target="_blank">📄 PDF</a>
</div>` : ''}
<div class="canvas">
  <!-- 1. Reservoir Name & Location -->
  <header class="hero">
    <div>
      <div class="brand-tag">🌊 ${escapeHtml(t(L, 'appTitle'))} · ${escapeHtml(t(L, 'reservoirs.cardSubtitle'))}</div>
      <h1>${escapeHtml(name)}</h1>
      <div class="hero-sub">
        ${engName && engName !== name ? `${escapeHtml(engName)} · ` : ''}📍 ${escapeHtml(distName)} · ${escapeHtml(res.riverBasin || na)} · ${escapeHtml(res.managingAuthority || na)}
      </div>
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px">
      <span class="status-pill">${escapeHtml(fresh.label)}</span>
      <span style="font-size:12.5px;opacity:0.9;font-weight:700">${escapeHtml((res.categoryLabel && (res.categoryLabel[L] || res.categoryLabel.en)) || '')}</span>
    </div>
  </header>

  ${activeNotice ? `<div style="background:#FEF2F2;border:2px solid #EF4444;border-radius:16px;padding:14px 18px;color:#991B1B;font-weight:800;font-size:14.5px">
    🚨 ${escapeHtml(activeNotice.title || t(L, 'nav.notices'))} (${escapeHtml(activeNotice.issuingAuthority || activeNotice.issuer || 'DMC')}) — ${escapeHtml(activeNotice.issuedDate || '')}
  </div>` : ''}

  <!-- 2 & 3. Current Water Level & Storage Percentage -->
  <section class="panel">
    <div class="sec-head">
      <span class="sec-title">💧 ${escapeHtml(t(L, 'reservoirs.storageCard'))}</span>
      <span style="font-size:13px;font-weight:700;color:#475569">${escapeHtml(r.sourceName || na)}</span>
    </div>
    <div class="kpi-row">
      <div class="kpi-card">
        <div class="lbl">${escapeHtml(t(L, 'reservoirs.currentLevel'))}</div>
        <div class="big">${r.levelMsl != null ? fmtVal(r.levelMsl, 'm MSL', 2, na) : fmtVal(r.waterDepthFt, 'ft', 2, na)}</div>
        <div class="sub">
          ${escapeHtml(t(L, 'reservoirs.fsl'))}: ${fmtVal(eng.fsdFt ?? eng.fslMsl ?? eng.fslFt, eng.fslMsl != null ? 'm' : 'ft', 2, na)} ·
          ${escapeHtml(t(L, 'reservoirs.hfl'))}: ${fmtVal(eng.hflMsl ?? eng.hflFt ?? eng.spillLevelMsl, 'm', 2, na)}
        </div>
      </div>
      <div class="kpi-card">
        <div class="lbl">${escapeHtml(t(L, 'reservoirs.storagePct'))}</div>
        <div class="big">${pct != null ? `${round2(pct)}%` : escapeHtml(na)}</div>
        <div class="bar-bg"><div class="bar-fill" style="width:${pct != null ? pct : 0}%"></div></div>
        <div class="sub">
          ${escapeHtml(t(L, 'reservoirs.available'))}: ${fmtVal(r.effectiveStorageMcm ?? r.grossStorageMcm, 'MCM', 2, na)} / ${fmtVal(eng.grossCapMcm ?? eng.grossCapacityMcm, 'MCM', 2, na)}
        </div>
      </div>
    </div>
    <div class="stat-4" style="margin-top:14px">
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.available'))}</div><div class="val">${fmtVal(r.effectiveStorageMcm, 'MCM', 2, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.grossCap'))}</div><div class="val">${fmtVal(eng.grossCapAcft ?? eng.grossCapacityAcft, 'Ac.ft', 0, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.spillLevel'))}</div><div class="val">${fmtVal(eng.spillLevelMsl ?? eng.hflMsl, 'm', 2, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'weather.rain24h'))}</div><div class="val">${fmtVal(r.rainfall24hMm, 'mm', 1, na)}</div></div>
    </div>
  </section>

  <!-- 4 & 7. Water Inflow / Outflow & Discharge Information -->
  <section class="panel">
    <div class="sec-head">
      <span class="sec-title">🚿 ${escapeHtml(t(L, 'reservoirs.inflowOutflow'))}</span>
    </div>
    <div class="stat-4">
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.inflow'))}</div><div class="val">${fmtVal(dis.inflowRate, dis.inflowUnit || 'cumecs', 2, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.spillDischarge'))}</div><div class="val" style="color:${dis.spillDischargeCumecs > 0 || dis.spillDischargeCusecs > 0 ? '#DC2626' : '#0F172A'}">${dis.spillDischargeCumecs != null ? fmtVal(dis.spillDischargeCumecs, 'm³/s', 2, na) : fmtVal(dis.spillDischargeCusecs, 'cfs', 1, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.sluiceDischarge'))}</div><div class="val">${dis.sluiceDischargeCumecs != null ? fmtVal(dis.sluiceDischargeCumecs, 'm³/s', 2, na) : fmtVal(dis.sluiceDischargeCusecs, 'cfs', 1, na)}</div></div>
      <div class="mini-box"><div class="lbl">${escapeHtml(t(L, 'reservoirs.downstreamDischarge'))}</div><div class="val">${fmtVal(dis.downstreamDischargeCumecs ?? dis.totalOutflowCumecs, 'm³/s', 2, na)}</div></div>
    </div>
  </section>

  <!-- 5 & 6. Dynamic Spillway Gate Summary & Details -->
  ${buildDynamicGateSection(sg, L)}

  <!-- 8. Historical Water-Level Chart -->
  <section class="panel">
    <div class="sec-head">
      <span class="sec-title">📈 ${escapeHtml(t(L, 'reservoirs.historicalChart'))}</span>
      <span style="font-size:12.5px;color:#475569;font-weight:700">${escapeHtml(String((res.history || []).length))}</span>
    </div>
    ${chartSvg}
  </section>

  <!-- 9. Source & Timestamps -->
  <section class="panel">
    <div class="sec-head" style="margin-bottom:8px">
      <span class="sec-title">🔎 ${escapeHtml(t(L, 'common.source'))}</span>
    </div>
    <table class="meta-table">
      <tr><td>${escapeHtml(t(L, 'common.source'))}</td><td>${escapeHtml(r.sourceName || na)}</td></tr>
      <tr><td>${escapeHtml(t(L, 'common.updated'))}</td><td>${escapeHtml(r.publicationDate || r.readingTimestamp || na)}</td></tr>
      <tr><td>${escapeHtml(t(L, 'common.retrieved'))}</td><td>${escapeHtml(r.retrievalTimestamp || na)}</td></tr>
      <tr><td>${escapeHtml(t(L, 'nav.reservoirs'))}</td><td>${escapeHtml(r.isManualEntry ? t(L, 'status.MANUALLY_ENTERED') : (r.verificationStatus || fresh.label))}</td></tr>
    </table>
  </section>

  <footer class="disclaimer">
    ⚠️ ${escapeHtml(t(L, 'common.disclaimer'))} · DMC (117) · ${escapeHtml(t(L, 'common.emergency117'))}
  </footer>
</div>
</body>
</html>`;
}

async function generateTankCardHTML(tank, lang = 'si', options = {}) {
  const L = normalizeLang(lang);
  const na = t(L, 'common.dataUnavailable');
  const name = escapeHtml((tank.name && (tank.name[L] || tank.name.en)) || tank.id);
  const lat = (tank.coords && tank.coords.lat) || 7.8731;
  const lng = (tank.coords && tank.coords.lng) || 80.7718;
  const mapHtml = await getStationMapHTML(lat, lng, (tank.name && tank.name.en) || tank.id, tank.district || 'Sri Lanka', tank.riverBasin || '');
  const r = tank.reading || {};
  const fresh = getFreshnessMeta(r.classification || 'DATA_UNAVAILABLE', L);

  return `<!doctype html>
<html lang="${escapeHtml(L)}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${name} — Gan Thotiya Tank Card</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700;800&display=swap" rel="stylesheet"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #E2E8F0; color: #0F172A; font-family: 'Noto Sans Sinhala', 'Noto Sans Tamil', 'Inter', sans-serif; display: flex; justify-content: center; padding: ${options.forPrint ? '0' : '24px 12px'}; }
  .canvas {
    width: 100%; max-width: 1080px;
    ${options.forPrint ? 'width: 1080px; height: 2160px; overflow: hidden;' : 'aspect-ratio: 1 / 2; min-height: 1600px;'}
    background: linear-gradient(180deg, #F0F6FF 0%, #FFFFFF 22%, #F8FAFC 100%);
    padding: 36px; display: flex; flex-direction: column; gap: 20px;
  }
  .hero { background: linear-gradient(135deg, #0F766E 0%, #0284C7 100%); color: #fff; border-radius: 22px; padding: 28px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .panel { background: #fff; border: 1.5px solid #E2E8F0; border-radius: 20px; padding: 22px 24px; }
  .kv { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #F1F5F9; font-size: 16px; }
  .k { color: #475569; font-weight: 700; }
  .v { color: #0F172A; font-weight: 800; text-align: right; }
</style>
</head>
<body>
<div class="canvas">
  <header class="hero">
    <div>
      <div style="font-size:13px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;opacity:.9">🌾 ${escapeHtml(t(L, 'appTitle'))}</div>
      <h1 style="font-size:34px;font-weight:800;margin-top:6px">${name}</h1>
      <div style="font-size:16px;opacity:.92;margin-top:6px">${escapeHtml(tank.district || na)} · ${escapeHtml(tank.province || na)}</div>
    </div>
    <span style="background:${fresh.bg};color:${fresh.fg};padding:10px 18px;border-radius:999px;font-weight:800;font-size:14px">${escapeHtml(fresh.label)}</span>
  </header>

  <section class="panel">
    <h2 style="font-size:20px;font-weight:800;margin-bottom:12px">📋 ${escapeHtml(t(L, 'nav.tanks'))}</h2>
    <div class="kv"><span class="k">${escapeHtml(t(L, 'reservoirs.currentLevel'))}</span><span class="v">${r.levelMsl != null ? fmtVal(r.levelMsl, 'm MSL', 2, na) : (r.waterDepthFt != null ? fmtVal(r.waterDepthFt, 'ft', 2, na) : escapeHtml(na))}</span></div>
    <div class="kv"><span class="k">${escapeHtml(t(L, 'common.district'))}</span><span class="v">${escapeHtml(tank.district || na)}</span></div>
    <div class="kv"><span class="k">${escapeHtml(t(L, 'common.province'))}</span><span class="v">${escapeHtml(tank.province || na)}</span></div>
    <div class="kv"><span class="k">DSD</span><span class="v">${escapeHtml(tank.dsd || na)}</span></div>
    <div class="kv"><span class="k">ASC</span><span class="v">${escapeHtml(tank.asc || na)}</span></div>
    <div class="kv"><span class="k">GND</span><span class="v">${escapeHtml(tank.gnd || na)}</span></div>
    <div class="kv"><span class="k">${escapeHtml(t(L, 'common.basin'))}</span><span class="v">${escapeHtml(tank.riverBasin || na)}</span></div>
    <div class="kv"><span class="k">${escapeHtml(t(L, 'common.authority'))}</span><span class="v">${escapeHtml(tank.ownership || na)}</span></div>
    <div class="kv"><span class="k">${escapeHtml(t(L, 'common.source'))}</span><span class="v">${escapeHtml(tank.sourceName || 'NSDI / DAD')}</span></div>
  </section>

  <section class="panel" style="flex:1;display:flex;flex-direction:column;overflow:hidden">
    <div style="font-size:18px;font-weight:800;margin-bottom:12px">🗺️ ${escapeHtml(t(L, 'nav.map'))} (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)</div>
    <div style="flex:1;border-radius:14px;overflow:hidden">${mapHtml || `<div style="padding:40px;text-align:center;color:#64748B">${escapeHtml(na)}</div>`}</div>
  </section>

  <footer style="margin-top:auto;background:#FEF2F2;border:1.5px solid #FECACA;border-radius:16px;padding:16px;color:#991B1B;font-size:13.5px;font-weight:700">
    ⚠️ ${escapeHtml(t(L, 'common.disclaimer'))} · DMC (117) · ${escapeHtml(t(L, 'common.emergency117'))}
  </footer>
</div>
</body>
</html>`;
}

module.exports = {
  generateReservoirCardHTML,
  generateTankCardHTML
};
