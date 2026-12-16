#!/usr/bin/env node
/**
 * Encrypted Backup Tool (AES-256-GCM)
 * Produces an authenticated, encrypted backup archive of PostgreSQL (if configured)
 * or local JSON/NDJSON/registry datasets.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { isPostgresConfigured, query, getPool } = require('../db/postgresStore');

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32);
}

async function collectBackupPayload() {
  const rootDir = path.join(__dirname, '..');
  const payload = {
    createdAt: new Date().toISOString(),
    version: 1,
    sourceMode: isPostgresConfigured() ? 'POSTGRES' : 'LOCAL_JSON',
    files: {},
    tables: {}
  };

  if (isPostgresConfigured()) {
    const tables = [
      'reservoirs', 'tanks', 'river_stations', 'readings', 'gates',
      'notices', 'admin_users', 'api_keys', 'subscriptions',
      'notification_deliveries', 'audit_logs', 'collection_logs', 'system_settings'
    ];
    for (const tbl of tables) {
      const res = await query(`SELECT * FROM ${tbl}`);
      payload.tables[tbl] = res.rows;
    }
  } else {
    const candidates = [
      'data/waterbodies_db.json',
      'data/subscriptions.json',
      'data/security_state.json',
      'data/readings_history.ndjson',
      'data/collection_logs.ndjson',
      'stations.json'
    ];
    for (const rel of candidates) {
      const full = path.join(rootDir, rel);
      if (fs.existsSync(full)) {
        payload.files[rel] = fs.readFileSync(full, 'utf8');
      }
    }
  }
  return payload;
}

async function createEncryptedBackup(outFilePath, secretKey) {
  const pass = secretKey || process.env.BACKUP_ENCRYPTION_KEY;
  if (!pass || pass.length < 16) {
    throw new Error('BACKUP_ENCRYPTION_KEY (min 16 chars) is required for encrypted backup');
  }

  const payload = await collectBackupPayload();
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(pass, salt);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope = {
    format: 'GAN_THOTIYA_BACKUP_V1',
    alg: 'aes-256-gcm',
    kdf: 'scrypt',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    ciphertext: encrypted.toString('base64'),
    sha256Plain: crypto.createHash('sha256').update(compressed).digest('hex')
  };

  fs.mkdirSync(path.dirname(outFilePath), { recursive: true });
  fs.writeFileSync(outFilePath, JSON.stringify(envelope), 'utf8');

  return {
    path: outFilePath,
    filename: path.basename(outFilePath),
    bytes: fs.statSync(outFilePath).size,
    sha256: envelope.sha256Plain,
    sourceMode: payload.sourceMode,
    createdAt: payload.createdAt
  };
}

if (require.main === module) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = process.argv[2] || path.join(__dirname, '..', 'backups', `gan_thotiya_${stamp}.gtbak`);
  createEncryptedBackup(outPath)
    .then(async (info) => {
      console.log('✅ Encrypted backup created:', info);
      const p = getPool();
      if (p) await p.end();
    })
    .catch(err => {
      console.error('❌ Backup failed:', err.message);
      process.exit(1);
    });
}

module.exports = { createEncryptedBackup, deriveKey };
