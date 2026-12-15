/**
 * HD 1600x920 PNG Profile Card Renderer for Individual Reservoirs & Tanks
 * Delivered via WhatsApp Cloud API & /api/reservoirs/:id/card.png or /api/tanks/:id/card.png
 */

const { getStationMapHTML } = require('./mapService');
const { DISTRICT_I18N, PROVINCE_DATA, round2, acftToMcm } = require('./utils/hydroUtils');

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLangLabels(lang = 'si') {
  if (lang === 'en') {
    return {
      reservoirTitle: 'Gan Thotiya — Official Reservoir Telemetry',
      tankTitle: 'Gan Thotiya — Official Tank Profile',
      storage: 'Water Storage & Capacity',
      level: 'Water Level',
      spillGates: 'Spill Gate Monitoring',
      discharge: 'Water Discharge & Releases',
      notices: 'Official Safety Notices',
      location: 'Location & Basin',
      noLiveSensor: 'Live Water Level Data Not Available',
      inventoryOnly: 'Official Inventory Profile (NSDI / DAD)',
      disclaimer: 'Water-level and gate information is subject to official source updates. Follow official government warnings and DMC (117) emergency instructions.',
      updated: 'Source Timestamp',
      retrieved: 'Retrieved',
      fsl: 'FSL',
      hfl: 'HFL',
      dead: 'Dead Storage',
      grossCap: 'Gross Capacity',
      available: 'Available Storage',
      spillDis: 'Spill Discharge',
      sluiceDis: 'Sluice / Canal Release',
      downstreamDis: 'Downstream Discharge',
      openGates: 'Open Gates',
      closedGates: 'Closed',
      totalGates: 'Total Gates',
      notReported: 'Unavailable (not reported by source)'
    };
  }
  if (lang === 'ta') {
    return {
      reservoirTitle: 'கன் தொட்டியா — நீர்த்தேக்க நேரலை தகவல்',
      tankTitle: 'கன் தொட்டியா — குளம் விவரம்',
      storage: 'நீர் சேமிப்பு & கொள்ளளவு',
      level: 'நீர் மட்டம்',
      spillGates: 'வான் கதவு கண்காணிப்பு',
      discharge: 'நீர் வெளியேற்றம்',
      notices: 'அதிகாரப்பூர்வ அறிவிப்புகள்',
      location: 'அமைவிடம் & ஆற்றுப் படுகை',
      noLiveSensor: 'நேரலை நீர் மட்டத் தரவு இல்லை',
      inventoryOnly: 'அதிகாரப்பூர்வ குளப் பதிவு (NSDI / DAD)',
      disclaimer: 'நீர் மட்டம் மற்றும் கதவு தகவல்கள் அதிகாரப்பூர்வ மூலங்களுக்கு உட்பட்டவை. DMC (117) அவசர அறிவிப்புகளைப் பின்பற்றவும்.',
      updated: 'அறிக்கை நேரம்',
      retrieved: 'பெறப்பட்டது',
      fsl: 'FSL',
      hfl: 'HFL',
      dead: 'செயலற்ற அளவு',
      grossCap: 'மொத்த கொள்ளளவு',
      available: 'தற்போதைய சேமிப்பு',
      spillDis: 'வான் வெளியேற்றம்',
      sluiceDis: 'மதகு வெளியேற்றம்',
      downstreamDis: 'கீழ்நிலைய வெளியேற்றம்',
      openGates: 'திறந்த கதவுகள்',
      closedGates: 'மூடியவை',
      totalGates: 'மொத்த கதவுகள்',
      notReported: 'கிடைக்கவில்லை (மூலத்தில் குறிப்பிடப்படவில்லை)'
    };
  }
  return {
    reservoirTitle: 'ගං තොටියා — ජාතික ජලාශ නිරීක්ෂණ පද්ධතිය',
    tankTitle: 'ගං තොටියා — වැව් තොරතුරු පැතිකඩ',
    storage: 'ජල ධාරිතාව සහ තත්ත්වය',
    level: 'වත්මන් ජල මට්ටම',
    spillGates: 'වාන් දොරටු නිරීක්ෂණය',
    discharge: 'ජලය මුදා හැරීම (Discharge)',
    notices: 'නිල නිවේදන සහ අනතුරු ඇඟවීම්',
    location: 'ස්ථානය සහ ජල ද්‍රෝණිය',
    noLiveSensor: 'සජීවී ජල මට්ටම් දත්ත ලබාගත නොහැක (Live Data Not Available)',
    inventoryOnly: 'නිල වැව් ලේඛනය (NSDI / DAD)',
    disclaimer: 'ජල මට්ටම් සහ වාන් දොරටු තොරතුරු නිල රජයේ යාවත්කාලීන මත පදනම් වේ. හදිසි අවස්ථාවලදී DMC (117) නිල උපදෙස් පිළිපදින්න.',
    updated: 'වාර්තා දිනය/වේලාව',
    retrieved: 'ලබාගත් වේලාව',
    fsl: 'FSL (පූර්ණ මට්ටම)',
    hfl: 'HFL (උපරිම මට්ටම)',
    dead: 'අක්‍රීය ධාරිතාව',
    grossCap: 'මුළු ධාරිතාව',
    available: 'පවතින ජල ධාරිතාව',
    spillDis: 'වාන් දැමීම (Spill)',
    sluiceDis: 'සොරොව්ව (Sluice)',
    downstreamDis: 'පහළට මුදාහැරීම',
    openGates: 'විවෘත දොරටු',
    closedGates: 'වසා ඇති',
    totalGates: 'මුළු දොරටු',
    notReported: 'නිල මූලාශ්‍රයේ සඳහන් නොවේ'
  };
}

function getFreshnessBadge(cls) {
  if (cls === 'LIVE') return { bg: '#DCFCE7', fg: '#15803D', label: 'LIVE' };
  if (cls === 'OFFICIAL_DAILY') return { bg: '#DBEAFE', fg: '#1D4ED8', label: 'OFFICIAL DAILY' };
  if (cls === 'STALE') return { bg: '#FEF3C7', fg: '#B45309', label: 'STALE' };
  return { bg: '#F1F5F9', fg: '#475569', label: 'UNAVAILABLE' };
}

async function generateReservoirCardHTML(res, lang = 'si') {
  const L = getLangLabels(lang);
  const name = escapeHtml((res.name && (res.name[lang] || res.name.en)) || res.id);
  const catLbl = escapeHtml((res.categoryLabel && (res.categoryLabel[lang] || res.categoryLabel.en)) || res.category);
  const distInfo = res.district && DISTRICT_I18N[res.district] ? (DISTRICT_I18N[res.district][lang] || res.district) : (res.district || '-');
  const provInfo = res.province && PROVINCE_DATA[res.province] ? (PROVINCE_DATA[res.province][lang] || res.province) : (res.province || '');

  const rd = res.reading || {};
  const eng = res.engineering || {};
  const sg = res.spillGate || {};
  const dis = res.discharge || {};
  const badge = getFreshnessBadge(rd.classification);

  const pct = rd.storagePercent !== null && rd.storagePercent !== undefined ? Math.min(120, Math.max(0, rd.storagePercent)) : null;
  const ringFill = pct !== null ? Math.round((Math.min(100, pct) / 100) * 440) : 0;
  const ringColor = sg.isSpilling ? '#DC2626' : (pct !== null && pct >= 85 ? '#EA580C' : '#2563EB');

  const availMcm = rd.effectiveStorageMcm ?? rd.grossStorageMcm ?? acftToMcm(rd.effectiveStorageAcft ?? rd.grossStorageAcft);
  const availAcft = rd.effectiveStorageAcft ?? rd.grossStorageAcft;
  const grossCapMcm = eng.grossCapMcm ?? acftToMcm(eng.grossCapAcft);
  const grossCapAcft = eng.grossCapAcft;

  const lat = (res.coords && res.coords.lat) || 7.8731;
  const lng = (res.coords && res.coords.lng) || 80.7718;
  const mapHtml = await getStationMapHTML(lat, lng, res.name.en, res.district || 'Sri Lanka', res.riverBasin || '');

  // Spill gate list rows (2-column compact layout so up to 10 gates fit cleanly)
  let gateRowsHtml = '';
  if (sg.gates && sg.gates.length > 0) {
    const shown = sg.gates.slice(0, 10);
    const itemsHtml = shown.map(g => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:7px;background:${g.status === 'Open' ? '#FEF2F2' : '#F8FAFC'};border:1px solid ${g.status === 'Open' ? '#FECACA' : '#E2E8F0'};font-size:11.5px">
        <span style="font-weight:700;color:#0F172A">G${String(g.gateNo).padStart(2, '0')}</span>
        <span style="font-weight:800;color:${g.status === 'Open' ? '#DC2626' : '#475569'}">${escapeHtml(g.status)}${g.openingInches !== null ? ` ${g.openingInches}"` : ''}</span>
      </div>
    `).join('');
    const extra = sg.gates.length > 10 ? `<div style="grid-column:1/-1;font-size:11px;color:#64748B;text-align:center">+${sg.gates.length - 10} more gates reported</div>` : '';
    gateRowsHtml = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:5px">${itemsHtml}${extra}</div>`;
  } else if (sg.ungatedSpilling) {
    gateRowsHtml = `<div style="padding:10px 12px;border-radius:10px;background:#FFF7ED;border:1px solid #FED7AA;color:#9A3412;font-size:13px;font-weight:700">🌊 Ungated Spilling Active${sg.ungatedDepthInches ? ` (${sg.ungatedDepthInches}" overflow)` : ''}</div>`;
  } else {
    gateRowsHtml = `<div style="padding:10px 12px;border-radius:10px;background:#F8FAFC;border:1px solid #E2E8F0;color:#475569;font-size:12.5px;font-weight:600">${escapeHtml(sg.detailsUnavailableReason || L.notReported)}</div>`;
  }

  // Historical SVG mini-chart (if seasonal/daily points exist)
  const hist = (res.history || []).slice(-14);
  let histSvg = `<div style="color:#64748B;font-size:12px;padding:18px 0">Historical series not available for this reservoir</div>`;
  if (hist.length >= 2) {
    const vals = hist.map(h => h.pct !== null ? h.pct : (h.storageMcm || 0));
    const maxV = Math.max(100, ...vals);
    const pts = vals.map((v, idx) => {
      const x = Math.round(16 + (idx / (vals.length - 1)) * 660);
      const y = Math.round(108 - (Math.max(0, v) / maxV) * 86);
      return `${x},${y}`;
    });
    const polyLine = `M${pts.join(' L')}`;
    const areaPath = `${polyLine} L676,108 L16,108 Z`;
    histSvg = `
      <svg viewBox="0 0 700 128" style="width:100%;height:122px">
        <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2563EB" stop-opacity="0.35"/><stop offset="100%" stop-color="#60A5FA" stop-opacity="0.04"/></linearGradient></defs>
        <line x1="16" y1="22" x2="676" y2="22" stroke="#E2E8F0" stroke-dasharray="4 4"/>
        <line x1="16" y1="65" x2="676" y2="65" stroke="#E2E8F0" stroke-dasharray="4 4"/>
        <line x1="16" y1="108" x2="676" y2="108" stroke="#CBD5E1"/>
        <path d="${areaPath}" fill="url(#hg)"/>
        <path d="${polyLine}" fill="none" stroke="#2563EB" stroke-width="2.5"/>
        <text x="16" y="123" font-size="10.5" fill="#64748B" font-weight="600">${escapeHtml(hist[0].date)}</text>
        <text x="676" y="123" font-size="10.5" fill="#64748B" font-weight="600" text-anchor="end">${escapeHtml(hist[hist.length - 1].date)}</text>
      </svg>`;
  }

  const activeNotices = (res.notices || []).filter(n => n.category === 'ACTIVE');
  const noticeBanner = !res.noticesSourceAvailable
    ? `<div style="padding:10px 12px;border-radius:10px;background:#FEF3C7;border:1px solid #FDE68A;color:#92400E;font-size:12.5px;font-weight:700">⚠️ Notice source temporarily unavailable</div>`
    : (activeNotices.length > 0
      ? `<div style="padding:10px 12px;border-radius:10px;background:#FEF2F2;border:1px solid #FECACA;color:#991B1B;font-size:12.5px;font-weight:700">🚨 ${escapeHtml(activeNotices[0].title)} (${escapeHtml(activeNotices[0].issuingAuthority)})</div>`
      : `<div style="padding:10px 12px;border-radius:10px;background:#F0FDF4;border:1px solid #BBF7D0;color:#166534;font-size:12.5px;font-weight:700">✅ No reservoir-specific active flood/spill alerts in verified DMC notices</div>`);

  return `<!doctype html>
<html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1600px;height:920px;overflow:hidden;background:#F1F5F9;font-family:'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif;color:#0F172A}
.wrap{width:1600px;height:920px;padding:20px 24px;display:flex;flex-direction:column;gap:14px}
.card{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:16px 18px;box-shadow:0 2px 8px rgba(15,23,42,.04)}
.chip{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;font-size:12.5px;font-weight:800}
.kv{display:flex;justify-content:space-between;align-items:baseline;padding:5px 0;border-bottom:1px solid #F1F5F9;font-size:13px}
.kv:last-child{border-bottom:none}
.k{color:#475569;font-weight:600}.v{color:#0F172A;font-weight:800}
</style></head><body>
<div class="wrap">
  <div style="display:flex;justify-content:space-between;align-items:center;height:56px">
    <div style="display:flex;align-items:center;gap:14px">
      <div style="width:42px;height:42px;border-radius:12px;background:#0284C7;display:flex;align-items:center;justify-content:center;color:#fff;font-size:22px;font-weight:800">🏞️</div>
      <div>
        <div style="font-size:21px;font-weight:800">${name} <span style="font-size:14px;font-weight:700;color:#2563EB;background:#EFF6FF;padding:3px 10px;border-radius:999px;margin-left:8px">${catLbl}</span></div>
        <div style="font-size:13px;color:#475569;font-weight:600;margin-top:2px">${escapeHtml(L.reservoirTitle)} · ${escapeHtml(distInfo)}${provInfo ? ` (${escapeHtml(provInfo)})` : ''} · ${escapeHtml(res.riverBasin || 'River Basin N/A')} · ${escapeHtml(res.managingAuthority)}</div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:14px">
      <div style="text-align:right;font-size:12px">
        <div style="color:#64748B;font-weight:600">${escapeHtml(L.updated)}: <strong style="color:#0F172A">${escapeHtml(rd.publicationDate || rd.readingTimestamp || '--')}</strong></div>
        <div style="color:#64748B">${escapeHtml(rd.sourceName || '')}</div>
      </div>
      <span class="chip" style="background:${badge.bg};color:${badge.fg}">${badge.label}</span>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:360px 1fr 400px;gap:16px;flex:1;min-height:0">
    <!-- Left column: Storage Gauge & Specs -->
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card" style="text-align:center">
        <div style="font-size:14px;font-weight:800;text-align:left;margin-bottom:6px">💧 ${escapeHtml(L.storage)}</div>
        <svg width="160" height="160" viewBox="0 0 160 160">
          <circle cx="80" cy="80" r="70" fill="none" stroke="#E2E8F0" stroke-width="10"/>
          <circle cx="80" cy="80" r="70" fill="none" stroke="${ringColor}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${ringFill} 440" transform="rotate(-90 80 80)"/>
          <text x="80" y="78" text-anchor="middle" font-size="30" font-weight="800" fill="#0F172A">${pct !== null ? `${pct.toFixed(1)}%` : '--'}</text>
          <text x="80" y="98" text-anchor="middle" font-size="11.5" font-weight="700" fill="#475569">${rd.percentageBasis === 'effective_capacity' ? 'Effective Storage' : 'Gross Storage'}</text>
        </svg>
        <div class="kv"><span class="k">${escapeHtml(L.level)}</span><span class="v">${rd.levelMsl !== null ? `${rd.levelMsl} m MSL` : (rd.waterDepthFt !== null ? `${rd.waterDepthFt} ft (${rd.waterDepthM} m)` : '--')}</span></div>
        <div class="kv"><span class="k">${escapeHtml(L.available)}</span><span class="v">${availMcm !== null ? `${availMcm} MCM` : '--'}${availAcft !== null ? ` (${Number(availAcft).toLocaleString()} Acft)` : ''}</span></div>
        <div class="kv"><span class="k">${escapeHtml(L.grossCap)}</span><span class="v">${grossCapMcm !== null ? `${grossCapMcm} MCM` : '--'}${grossCapAcft !== null ? ` (${Number(grossCapAcft).toLocaleString()} Acft)` : ''}</span></div>
        <div class="kv"><span class="k">${escapeHtml(L.dead)}</span><span class="v">${eng.deadMcm !== null && eng.deadMcm !== undefined ? `${eng.deadMcm} MCM` : '--'}</span></div>
        <div class="kv"><span class="k">${escapeHtml(L.fsl)} / ${escapeHtml(L.hfl)}</span><span class="v">${eng.fslMsl ? `${eng.fslMsl}m` : (eng.fsdFt ? `${eng.fsdFt}ft` : '--')} / ${eng.hflMsl ? `${eng.hflMsl}m` : '--'}</span></div>
      </div>

      <div class="card" style="flex:1">
        <div style="font-size:14px;font-weight:800;margin-bottom:8px">🌧️ ${lang === 'si' ? 'වර්ෂාපතනය සහ බලපෑම' : 'Rainfall & Downstream'}</div>
        <div class="kv"><span class="k">24h Rainfall</span><span class="v">${rd.rainfall24hMm !== null && rd.rainfall24hMm !== undefined ? `${rd.rainfall24hMm} mm` : '--'}</span></div>
        <div class="kv"><span class="k">Downstream Impact</span><span class="v">${escapeHtml(rd.dsImpact || 'Not reported')}</span></div>
      </div>
    </div>

    <!-- Center column: Spill Gates, Discharge, History, Notices -->
    <div style="display:flex;flex-direction:column;gap:14px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <span style="font-size:14px;font-weight:800">🚧 ${escapeHtml(L.spillGates)}</span>
            <span class="chip" style="background:${sg.isSpilling ? '#FEE2E2' : '#DCFCE7'};color:${sg.isSpilling ? '#991B1B' : '#166534'}">${escapeHtml(sg.spillwayStatus || 'Normal')}</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px;text-align:center">
            <div style="background:#F8FAFC;border-radius:8px;padding:6px"><div style="font-size:11px;color:#64748B">${escapeHtml(L.totalGates)}</div><div style="font-size:18px;font-weight:800">${sg.totalGates ?? '--'}</div></div>
            <div style="background:#FEF2F2;border-radius:8px;padding:6px"><div style="font-size:11px;color:#991B1B">${escapeHtml(L.openGates)}</div><div style="font-size:18px;font-weight:800;color:#DC2626">${sg.openGates ?? '--'}</div></div>
            <div style="background:#F0FDF4;border-radius:8px;padding:6px"><div style="font-size:11px;color:#166534">${escapeHtml(L.closedGates)}</div><div style="font-size:18px;font-weight:800;color:#16A34A">${sg.closedGates ?? '--'}</div></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px">${gateRowsHtml}</div>
        </div>

        <div class="card">
          <div style="font-size:14px;font-weight:800;margin-bottom:8px">🌊 ${escapeHtml(L.discharge)}</div>
          <div class="kv"><span class="k">${escapeHtml(L.spillDis)}</span><span class="v">${dis.spillDischargeCumecs !== null && dis.spillDischargeCumecs !== undefined ? `${dis.spillDischargeCumecs} m³/s (${dis.spillDischargeCusecs} cusec)` : '0 / Not reported'}</span></div>
          <div class="kv"><span class="k">${escapeHtml(L.sluiceDis)}</span><span class="v">${dis.sluiceDischargeCumecs !== null && dis.sluiceDischargeCumecs !== undefined ? `${dis.sluiceDischargeCumecs} m³/s (${dis.sluiceDischargeCusecs} cusec)` : '--'}</span></div>
          <div class="kv"><span class="k">${escapeHtml(L.downstreamDis)}</span><span class="v">${dis.downstreamDischargeCumecs !== null && dis.downstreamDischargeCumecs !== undefined ? `${dis.downstreamDischargeCumecs} m³/s (${dis.downstreamDischargeCusecs} cusec)` : '--'}</span></div>
          <div class="kv"><span class="k">Diversion</span><span class="v">${dis.diversionCumecs !== null && dis.diversionCumecs !== undefined ? `${dis.diversionCumecs} m³/s (${dis.diversionCusecs} cusec)` : '--'}</span></div>
          ${sg.sluiceNotes ? `<div style="margin-top:8px;font-size:11.5px;color:#475569;background:#F8FAFC;padding:6px 8px;border-radius:6px"><strong>Official Note:</strong> ${escapeHtml(sg.sluiceNotes)}</div>` : ''}
        </div>
      </div>

      <div class="card">
        <div style="font-size:14px;font-weight:800;margin-bottom:4px">📈 Historical Storage Trend</div>
        ${histSvg}
      </div>

      <div class="card">
        <div style="font-size:14px;font-weight:800;margin-bottom:8px">📢 ${escapeHtml(L.notices)}</div>
        ${noticeBanner}
      </div>
    </div>

    <!-- Right column: Map -->
    <div class="card" style="padding:0;overflow:hidden;display:flex;flex-direction:column">
      <div style="padding:14px 16px 10px;display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-size:15px;font-weight:800">${escapeHtml(L.location)}</div>
          <div style="font-size:12px;color:#475569;font-weight:600">${escapeHtml(res.riverBasin || 'Sri Lanka')} · ${escapeHtml(distInfo)}</div>
        </div>
        <span style="font-size:11px;font-weight:700;color:#1D4ED8;background:#EFF6FF;padding:4px 8px;border-radius:6px">${lat.toFixed(4)}°, ${lng.toFixed(4)}°</span>
      </div>
      ${mapHtml || `<div style="padding:30px;color:#64748B;text-align:center">Map unavailable</div>`}
    </div>
  </div>

  <div style="text-align:center;font-size:11.5px;color:#475569;font-weight:600">
    ${escapeHtml(L.disclaimer)}
  </div>
</div></body></html>`;
}

async function generateTankCardHTML(tank, lang = 'si') {
  const L = getLangLabels(lang);
  const name = escapeHtml((tank.name && (tank.name[lang] || tank.name.en)) || tank.id);
  const lat = (tank.coords && tank.coords.lat) || 7.8731;
  const lng = (tank.coords && tank.coords.lng) || 80.7718;
  const mapHtml = await getStationMapHTML(lat, lng, tank.name.en, tank.district || 'Sri Lanka', tank.riverBasin || '');

  return `<!doctype html>
<html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Noto+Sans+Sinhala:wght@500;600;700;800&family=Noto+Sans+Tamil:wght@500;600;700;800&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box;margin:0;padding:0}body{width:1600px;height:920px;overflow:hidden;background:#F1F5F9;font-family:'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif;color:#0F172A}.card{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:20px 24px}.kv{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #F1F5F9;font-size:15px}.k{color:#475569;font-weight:600}.v{color:#0F172A;font-weight:800}</style></head><body>
<div style="width:1600px;height:920px;padding:24px;display:flex;flex-direction:column;gap:16px">
  <div style="display:flex;justify-content:space-between;align-items:center">
    <div>
      <div style="font-size:24px;font-weight:800">🌾 ${name}</div>
      <div style="font-size:14px;color:#475569;font-weight:600;margin-top:4px">${escapeHtml(L.tankTitle)} · ${escapeHtml(L.inventoryOnly)}</div>
    </div>
    <span style="background:#FEF3C7;color:#92400E;padding:8px 16px;border-radius:999px;font-weight:800;font-size:14px">${escapeHtml(L.noLiveSensor)}</span>
  </div>
  <div style="display:grid;grid-template-columns:1fr 440px;gap:20px;flex:1;min-height:0">
    <div class="card" style="display:flex;flex-direction:column;justify-content:space-between">
      <div>
        <div style="font-size:17px;font-weight:800;margin-bottom:12px">📍 Tank Registry Details</div>
        <div class="kv"><span class="k">District</span><span class="v">${escapeHtml(tank.district || '--')}</span></div>
        <div class="kv"><span class="k">Province</span><span class="v">${escapeHtml(tank.province || '--')}</span></div>
        <div class="kv"><span class="k">Divisional Secretariat (DSD)</span><span class="v">${escapeHtml(tank.dsd || '--')}</span></div>
        <div class="kv"><span class="k">Agrarian Service Centre (ASC)</span><span class="v">${escapeHtml(tank.asc || '--')}</span></div>
        <div class="kv"><span class="k">Grama Niladhari Div (GND)</span><span class="v">${escapeHtml(tank.gnd || '--')} ${tank.gndNumber ? `(${escapeHtml(tank.gndNumber)})` : ''}</span></div>
        <div class="kv"><span class="k">River Basin</span><span class="v">${escapeHtml(tank.riverBasin || '--')}</span></div>
        <div class="kv"><span class="k">Managing Authority / Ownership</span><span class="v">${escapeHtml(tank.ownership || '--')}</span></div>
        <div class="kv"><span class="k">Live Sensor Status</span><span class="v" style="color:#B45309">${escapeHtml(L.noLiveSensor)}</span></div>
      </div>
      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px;font-size:13px;color:#334155">
        <strong>Source:</strong> ${escapeHtml(tank.sourceName || 'NSDI / Department of Agrarian Development')}<br/>
        ${escapeHtml(L.disclaimer)}
      </div>
    </div>
    <div class="card" style="padding:0;overflow:hidden;display:flex;flex-direction:column">
      <div style="padding:14px 18px;font-weight:800">${escapeHtml(L.location)} (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)</div>
      ${mapHtml || `<div style="padding:40px;text-align:center;color:#64748B">Map unavailable</div>`}
    </div>
  </div>
</div></body></html>`;
}

module.exports = {
  generateReservoirCardHTML,
  generateTankCardHTML
};
