/**
 * Source 06 & 07 Adapter — Disaster Management Centre (DMC) & NBRO Official Notices
 * Fetches:
 *  - DMC Flood & Dam Spill Warnings (report_type_id=8)
 *  - DMC Water Level & Rainfall Bulletins (report_type_id=6)
 *  - DMC Situation Reports (report_type_id=1)
 *  - Checks drrweb.dmc.gov.lk honestly (reports TLS failure cleanly without bypassing cert checks)
 *  - Integrates existing NBRO Landslide Warnings from landslideService.js
 */

const { fetchWithRetry } = require('../utils/httpClient');
const { sanitizeText } = require('../utils/hydroUtils');
const { getLatestLandslideReport } = require('../landslideService');

let pdfParse = null;
try { pdfParse = require('pdf-parse'); } catch (e) {}

const DMC_BASE = 'https://www.dmc.gov.lk';
const DMC_FEEDS = [
  { id: 'dmc_flood_warnings', typeId: 8, name: 'DMC Flood & Reservoir Spill Warnings' },
  { id: 'dmc_water_levels', typeId: 6, name: 'DMC Water Level & Rainfall Bulletins' },
  { id: 'dmc_situation', typeId: 1, name: 'DMC Situation Reports' }
];

function parseDmcTableRows(html, typeId, feedName) {
  const notices = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const rowHtml = m[1];
    const pdfM = rowHtml.match(/href=["']([^"']*\/images\/dmcreports\/[^"']+\.pdf)["']/i);
    if (!pdfM) continue;

    const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(c =>
      sanitizeText(c[1].replace(/<[^>]+>/g, ' '), 200)
    );
    const title = cells[0] || pdfM[1].split('/').pop().replace(/__?\d+\.pdf$/i, '').replace(/_/g, ' ');
    const dateStr = cells.find(c => /\b20\d{2}-\d{2}-\d{2}\b/.test(c)) || null;
    const timeStr = cells.find(c => /\b\d{1,2}:\d{2}\b/.test(c)) || null;
    const pdfUrl = pdfM[1].startsWith('http') ? pdfM[1] : `${DMC_BASE}${pdfM[1]}`;

    let category = 'ACTIVE';
    if (/withdrawal|cancel|de-escalat|ended/i.test(title)) {
      category = 'CANCELLED';
    } else if (dateStr) {
      const issuedMs = Date.parse(`${dateStr}T${timeStr || '12:00'}:00+05:30`);
      if (!isNaN(issuedMs) && Date.now() - issuedMs > 72 * 3600000) {
        category = 'EXPIRED';
      }
    }

    notices.push({
      noticeId: `DMC_${typeId}_${Buffer.from(pdfUrl).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(-14)}`,
      category,
      noticeType: typeId === 8 ? 'FLOOD_OR_SPILL_WARNING' : (typeId === 6 ? 'WATER_LEVEL_BULLETIN' : 'SITUATION_REPORT'),
      title: sanitizeText(title, 180),
      issuingAuthority: 'Disaster Management Centre (DMC) / Department of Irrigation',
      refNo: null,
      issuedDate: dateStr,
      issuedTime: timeStr,
      effectiveAt: dateStr ? `${dateStr}T${timeStr || '12:00'}:00+05:30` : null,
      expiresAt: null,
      officialUrl: `${DMC_BASE}/index.php?option=com_dmcreports&view=reports&Itemid=273&report_type_id=${typeId}&lang=en`,
      pdfUrl,
      pdfFilename: pdfUrl.split('/').pop(),
      message: `${feedName}: ${sanitizeText(title, 160)}`,
      safetyActions: typeId === 8
        ? ['Follow downstream evacuation and DMC (117) advisories immediately', 'Avoid crossing flooded causeways and spill channels']
        : ['Monitor official DMC (117) and Irrigation Department updates'],
      waterbodyIds: [],
      waterbodyNames: [],
      districts: [],
      downstreamAreas: [],
      linkConfidence: 'GENERAL_BASIN',
      lastVerifiedAt: new Date().toISOString()
    });
  }
  return notices.slice(0, 12);
}

// Match official notice text/title conservatively against known reservoir names, basins, and districts
function linkNoticeToWaterbodies(notice, reservoirList, fullText = '') {
  const haystack = `${notice.title} ${fullText}`.toLowerCase();
  const matchedIds = [];
  const matchedNames = [];
  const matchedDistricts = new Set();

  for (const res of reservoirList) {
    const enName = (res.name && res.name.en || '').replace(/\s+(reservoir|tank|dam|wewa|barrage)$/i, '').trim().toLowerCase();
    if (enName.length >= 5) {
      const escaped = enName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'i');
      if (re.test(haystack)) {
        matchedIds.push(res.id);
        matchedNames.push(res.name.en);
        if (res.district) matchedDistricts.add(res.district);
      }
    }
  }

  // Also detect Sri Lankan river basins & districts mentioned in warning titles/text
  const districts = [
    'Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo', 'Galle', 'Gampaha',
    'Hambantota', 'Jaffna', 'Kalutara', 'Kandy', 'Kegalle', 'Kilinochchi', 'Kurunegala',
    'Mannar', 'Matale', 'Matara', 'Moneragala', 'Mullaitivu', 'Nuwara Eliya', 'Polonnaruwa',
    'Puttalam', 'Ratnapura', 'Trincomalee', 'Vavuniya'
  ];
  for (const d of districts) {
    if (new RegExp(`\\b${d}\\b`, 'i').test(haystack)) matchedDistricts.add(d);
  }

  const basinMatch = haystack.match(/\b(kelani|kalu|gin|nilwala|walawe|mahaweli|deduru|mi\s*oya|kala\s*oya|malwathu|yan\s*oya|gal\s*oya|maduru\s*oya|kirindi\s*oya|attangalu)\b/i);

  return {
    ...notice,
    waterbodyIds: matchedIds,
    waterbodyNames: matchedNames,
    riverBasin: basinMatch ? basinMatch[0].replace(/\b\w/g, c => c.toUpperCase()) : null,
    districts: [...matchedDistricts],
    linkConfidence: matchedIds.length > 0 ? 'VERIFIED_DIRECT' : 'GENERAL_BASIN'
  };
}

async function fetchDmcOfficialNotices(reservoirs = []) {
  const collected = [];
  const sourceStatus = [];

  for (const feed of DMC_FEEDS) {
    const url = `${DMC_BASE}/index.php?option=com_dmcreports&view=reports&Itemid=273&report_type_id=${feed.typeId}&lang=en`;
    try {
      const res = await fetchWithRetry(url, { retries: 1, timeoutMs: 25000 });
      const parsed = parseDmcTableRows(res.text, feed.typeId, feed.name);

      // Parse top PDF of type 8 (Flood/Spill Warnings) for downstream & reservoir details when available
      if (feed.typeId === 8 && parsed[0] && parsed[0].pdfUrl && pdfParse) {
        try {
          const pdfRes = await fetchWithRetry(parsed[0].pdfUrl, { retries: 0, timeoutMs: 20000 });
          const pdfData = await pdfParse(pdfRes.buffer);
          parsed[0]._extractedText = sanitizeText(pdfData.text || '', 3000);
          if (parsed[0]._extractedText) {
            parsed[0].message = `${parsed[0].title} — ${parsed[0]._extractedText.slice(0, 320)}`;
          }
        } catch (e) {}
      }

      for (const n of parsed) {
        const textCtx = n._extractedText || '';
        delete n._extractedText;
        collected.push(linkNoticeToWaterbodies(n, reservoirs, textCtx));
      }

      sourceStatus.push({ sourceId: feed.id, ok: true, count: parsed.length });
    } catch (err) {
      sourceStatus.push({ sourceId: feed.id, ok: false, error: err.message });
    }
  }

  // Check drrweb.dmc.gov.lk honestly without bypassing TLS certificate errors
  try {
    await fetchWithRetry('https://drrweb.dmc.gov.lk/', { retries: 0, timeoutMs: 8000 });
    sourceStatus.push({ sourceId: 'dmc_drrweb', ok: true, count: 0 });
  } catch (err) {
    sourceStatus.push({ sourceId: 'dmc_drrweb', ok: false, error: err.message });
  }

  // Include active/recent NBRO Landslide bulletin link cleanly
  try {
    const ls = await getLatestLandslideReport(false);
    if (ls && ls.sourceAvailable) {
      collected.push({
        noticeId: `NBRO_${ls.bulletinNo || 'LATEST'}`,
        category: ls.isExpired ? 'EXPIRED' : 'ACTIVE',
        noticeType: 'LANDSLIDE_WARNING',
        title: `NBRO Landslide Early Warning (${ls.bulletinNo || 'Latest'})`,
        issuingAuthority: 'National Building Research Organisation (NBRO) via DMC',
        refNo: ls.bulletinNo || null,
        issuedDate: ls.issued ? `${ls.issued.y}-${String(ls.issued.m).padStart(2, '0')}-${String(ls.issued.d).padStart(2, '0')}` : null,
        issuedTime: ls.issued ? ls.issued.time : null,
        effectiveAt: ls.issued ? ls.issued.iso : null,
        expiresAt: ls.validUntil ? ls.validUntil.iso : null,
        officialUrl: 'https://nbro.gov.lk/',
        pdfUrl: ls.pdfUrl || null,
        pdfFilename: ls.pdfFilename || null,
        message: ls.districts && ls.districts.length > 0
          ? `Districts listed: ${ls.districts.map(d => `${d.district} (Level ${d.levelNum})`).join('; ')}`
          : 'No active landslide warnings in latest NBRO bulletin.',
        safetyActions: ['Call 117 for landslide emergencies; monitor slope stability in listed districts'],
        waterbodyIds: [],
        waterbodyNames: [],
        districts: (ls.districts || []).map(d => d.district),
        downstreamAreas: [],
        linkConfidence: 'GENERAL_BASIN',
        lastVerifiedAt: new Date().toISOString()
      });
    }
  } catch (e) {}

  return {
    notices: collected,
    sourceStatus,
    anyAvailable: sourceStatus.some(s => s.ok),
    retrievedAt: new Date().toISOString()
  };
}

module.exports = {
  fetchDmcOfficialNotices,
  linkNoticeToWaterbodies
};
