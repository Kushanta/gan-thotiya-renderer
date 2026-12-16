/**
 * Gan Thotiya — PostgreSQL Persistence Adapter & Migration Runner
 * Uses parameterized queries exclusively (zero SQL string interpolation).
 * Supports both production PostgreSQL (via DATABASE_URL) and safe local JSON dev/test fallback.
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

let pool = null;

function isPostgresConfigured() {
  return Boolean(process.env.DATABASE_URL && String(process.env.DATABASE_URL).trim());
}

function getPool() {
  if (!isPostgresConfigured()) return null;
  if (!pool) {
    const useSsl = process.env.PGSSLMODE !== 'disable' &&
      !String(process.env.DATABASE_URL).includes('localhost') &&
      !String(process.env.DATABASE_URL).includes('127.0.0.1');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
      ssl: useSsl ? { rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTH !== 'false' } : false
    });
  }
  return pool;
}

async function query(text, params = []) {
  const p = getPool();
  if (!p) throw new Error('PostgreSQL is not configured (DATABASE_URL missing)');
  return p.query(text, params);
}

async function runMigrations() {
  const p = getPool();
  if (!p) {
    return { applied: [], mode: 'LOCAL_JSON_DEV' };
  }
  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();

  const client = await p.connect();
  const applied = [];
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const existingRes = await client.query('SELECT version FROM schema_migrations');
    const existingSet = new Set(existingRes.rows.map(r => r.version));

    for (const file of files) {
      if (existingSet.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }
  return { applied, mode: 'POSTGRES' };
}

async function migrateExistingJsonToPostgres({ dbState, stations, subscriptions }) {
  const p = getPool();
  if (!p) throw new Error('DATABASE_URL is required to migrate into PostgreSQL');

  const client = await p.connect();
  const stats = { reservoirs: 0, tanks: 0, riverStations: 0, readings: 0, gates: 0, notices: 0, subscriptions: 0 };
  try {
    await client.query('BEGIN');

    // 1. Reservoirs
    for (const r of Object.values(dbState.reservoirMaster || {})) {
      const rd = (dbState.reservoirReadings || {})[r.id];
      const sg = (dbState.spillGateInfo || {})[r.id];
      const dis = (dbState.waterDischargeRecords || {})[r.id];
      const hasVerified = Boolean(rd && (
        rd.waterDepthFt !== null || rd.levelMsl !== null ||
        rd.grossStorageMcm !== null || rd.effectiveStorageMcm !== null ||
        rd.storagePercent !== null ||
        (dis && (dis.spillDischargeCumecs !== null || dis.sluiceDischargeCumecs !== null || dis.downstreamDischargeCumecs !== null)) ||
        (sg && (sg.openGates !== null || (Array.isArray(sg.gates) && sg.gates.length > 0)))
      ));

      await client.query(`
        INSERT INTO reservoirs (id, canonical_key, name_en, name_si, name_ta, category, district, province, river_basin, managing_authority, lat, lng, source_ids, engineering, has_verified_monitoring, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
        ON CONFLICT (id) DO UPDATE SET
          name_en = EXCLUDED.name_en, name_si = EXCLUDED.name_si, name_ta = EXCLUDED.name_ta,
          category = EXCLUDED.category, district = EXCLUDED.district, province = EXCLUDED.province,
          river_basin = EXCLUDED.river_basin, managing_authority = EXCLUDED.managing_authority,
          lat = EXCLUDED.lat, lng = EXCLUDED.lng, source_ids = EXCLUDED.source_ids,
          engineering = EXCLUDED.engineering, has_verified_monitoring = EXCLUDED.has_verified_monitoring,
          updated_at = NOW()
      `, [
        r.id, r.canonicalKey,
        (r.name && r.name.en) || r.id, (r.name && r.name.si) || (r.name && r.name.en) || r.id, (r.name && r.name.ta) || (r.name && r.name.en) || r.id,
        r.category || 'medium', r.district || null, r.province || null, r.riverBasin || null,
        r.managingAuthority || null, r.coords ? r.coords.lat : null, r.coords ? r.coords.lng : null,
        JSON.stringify(r.sourceIds || {}), JSON.stringify(r.engineering || {}), hasVerified
      ]);
      stats.reservoirs++;

      if (rd && hasVerified) {
        await client.query(`
          INSERT INTO readings (waterbody_id, waterbody_kind, source_org, source_record_id, measurement_ts, retrieval_ts, data_status, verification_status, water_depth_ft, level_msl, storage_mcm, storage_acft, storage_percent, spill_discharge_cumecs, sluice_discharge_cumecs, rainfall_24h_mm, payload)
          VALUES ($1,'RESERVOIR',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        `, [
          r.id, rd.sourceName || 'Department of Irrigation', rd.sourceId || null,
          rd.readingTimestamp || null, rd.retrievalTimestamp || new Date().toISOString(),
          rd.classification || 'OFFICIAL_DAILY', rd.verificationStatus || 'VERIFIED',
          rd.waterDepthFt ?? null, rd.levelMsl ?? null,
          rd.effectiveStorageMcm ?? rd.grossStorageMcm ?? null,
          rd.effectiveStorageAcft ?? rd.grossStorageAcft ?? null,
          rd.storagePercent ?? null,
          dis ? dis.spillDischargeCumecs : null,
          dis ? dis.sluiceDischargeCumecs : null,
          rd.rainfall24hMm ?? null,
          JSON.stringify({ spillGate: sg || null, discharge: dis || null })
        ]);
        stats.readings++;
      }

      if (sg && Array.isArray(sg.gates) && sg.gates.length > 0) {
        for (const g of sg.gates) {
          await client.query(`
            INSERT INTO gates (waterbody_id, gate_no, gate_type, status, opening_inches, opening_raw, source_org, measurement_ts)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            ON CONFLICT (waterbody_id, gate_no, measurement_ts) DO NOTHING
          `, [
            r.id, g.gateNo, sg.gateType || null, g.status || 'Unknown',
            g.openingInches ?? null, g.openingRaw || null, sg.sourceName || null,
            sg.reportedAt || null
          ]);
          stats.gates++;
        }
      }
    }

    // 2. Tanks (Master Registry)
    for (const t of Object.values(dbState.tankMaster || {})) {
      await client.query(`
        INSERT INTO tanks (id, name_en, name_si, name_ta, category, district, province, dsd, gnd, asc_area, river_basin, ownership, lat, lng, source_id, source_name, has_verified_monitoring)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,FALSE)
        ON CONFLICT (id) DO UPDATE SET
          name_en = EXCLUDED.name_en, district = EXCLUDED.district, province = EXCLUDED.province,
          dsd = EXCLUDED.dsd, gnd = EXCLUDED.gnd, river_basin = EXCLUDED.river_basin,
          ownership = EXCLUDED.ownership, lat = EXCLUDED.lat, lng = EXCLUDED.lng, updated_at = NOW()
      `, [
        t.id, (t.name && t.name.en) || t.id, (t.name && t.name.si) || (t.name && t.name.en) || t.id,
        (t.name && t.name.ta) || (t.name && t.name.en) || t.id, t.category || 'minor',
        t.district || null, t.province || null, t.dsd || null, t.gnd || null, t.asc || null,
        t.riverBasin || null, t.ownership || null, t.coords ? t.coords.lat : null, t.coords ? t.coords.lng : null,
        t.sourceId || null, t.sourceName || null
      ]);
      stats.tanks++;
    }

    // 3. River stations (deduplicated by id)
    const seenStations = new Set();
    for (const s of Object.values(stations || {})) {
      if (!s || !s.id || seenStations.has(s.id)) continue;
      seenStations.add(s.id);
      await client.query(`
        INSERT INTO river_stations (id, location, unit_id, device_key, basin, is_tributary, district, province, lat, lng, has_official_thresholds, thresholds, i18n)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET
          location = EXCLUDED.location, thresholds = EXCLUDED.thresholds, i18n = EXCLUDED.i18n, updated_at = NOW()
      `, [
        s.id, s.location, s.unitId || null, s.deviceKey || s.id, s.basin || null,
        Boolean(s.isTributary), s.district || null, s.province || null,
        s.coordinates ? s.coordinates.latitude : null, s.coordinates ? s.coordinates.longitude : null,
        Boolean(s.hasOfficialThresholds), JSON.stringify(s.thresholds || {}), JSON.stringify(s.i18n || {})
      ]);
      stats.riverStations++;
    }

    // 4. Notices
    for (const n of Object.values(dbState.officialNotices || {})) {
      await client.query(`
        INSERT INTO notices (notice_id, category, notice_type, title, issuing_authority, districts, waterbody_ids, issued_at, official_url, pdf_url, message, last_verified_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
        ON CONFLICT (notice_id) DO UPDATE SET
          category = EXCLUDED.category, title = EXCLUDED.title, message = EXCLUDED.message, last_verified_at = NOW()
      `, [
        n.noticeId, n.category || 'ACTIVE', n.noticeType || 'BULLETIN',
        n.title, n.issuingAuthority || 'DMC', JSON.stringify(n.districts || []),
        JSON.stringify(n.waterbodyIds || []), n.effectiveAt || null,
        n.officialUrl || null, n.pdfUrl || null, n.message || ''
      ]);
      stats.notices++;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return stats;
}

async function checkPostgresHealth() {
  if (!isPostgresConfigured()) {
    return { configured: false, mode: 'LOCAL_JSON_DEV', healthy: true };
  }
  try {
    const start = Date.now();
    await query('SELECT 1 AS ok');
    return { configured: true, mode: 'POSTGRES', healthy: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { configured: true, mode: 'POSTGRES', healthy: false, error: err.message };
  }
}

async function upsertGeneratedNotificationsPostgres(items = []) {
  const p = getPool();
  if (!p || !Array.isArray(items) || items.length === 0) return 0;
  let saved = 0;
  for (const n of items) {
    await p.query(`
      INSERT INTO generated_notifications (alert_id, alert_type, category, severity, target_type, target_id, target_name, district, source_name, delivery_mode, whatsapp_sent, messages, metadata, detected_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NOW())
      ON CONFLICT (alert_id) DO UPDATE SET
        severity = EXCLUDED.severity,
        delivery_mode = EXCLUDED.delivery_mode,
        messages = EXCLUDED.messages,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()
    `, [
      n.alertId, n.alertType, n.category, n.severity,
      n.targetType || 'SYSTEM', n.targetId || 'ALL', n.targetName || 'Sri Lanka',
      n.district || null, n.sourceName || 'Gan Thotiya',
      n.deliveryMode || 'SIMULATION_PREVIEW', Boolean(n.whatsappSent),
      JSON.stringify(n.messages || {}), JSON.stringify(n.metadata || {}),
      n.detectedAt || new Date().toISOString()
    ]);
    saved++;
  }
  return saved;
}

module.exports = {
  isPostgresConfigured,
  getPool,
  query,
  runMigrations,
  migrateExistingJsonToPostgres,
  checkPostgresHealth,
  upsertGeneratedNotificationsPostgres
};
