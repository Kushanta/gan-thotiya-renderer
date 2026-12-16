#!/usr/bin/env node
/**
 * Encrypted Backup Restore & Integrity Verification Tool (AES-256-GCM)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { deriveKey } = require('./backup');

function decryptBackupArchive(archivePath, secretKey) {
  const pass = secretKey || process.env.BACKUP_ENCRYPTION_KEY;
  if (!pass || pass.length < 16) {
    throw new Error('BACKUP_ENCRYPTION_KEY (min 16 chars) is required to decrypt backup');
  }
  const envelope = JSON.parse(fs.readFileSync(archivePath, 'utf8'));
  if (envelope.format !== 'GAN_THOTIYA_BACKUP_V1') {
    throw new Error('Unsupported backup archive format');
  }

  const salt = Buffer.from(envelope.salt, 'hex');
  const iv = Buffer.from(envelope.iv, 'hex');
  const authTag = Buffer.from(envelope.authTag, 'hex');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  const key = deriveKey(pass, salt);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  const actualHash = crypto.createHash('sha256').update(compressed).digest('hex');
  if (actualHash !== envelope.sha256Plain) {
    throw new Error('Backup integrity check failed (SHA-256 mismatch)');
  }

  return JSON.parse(zlib.gunzipSync(compressed).toString('utf8'));
}

function restoreLocalJsonFiles(payload, targetBaseDir) {
  const restored = [];
  for (const [relPath, content] of Object.entries(payload.files || {})) {
    const cleanRel = relPath.replace(/\\/g, '/');
    if (cleanRel.includes('..') || path.isAbsolute(cleanRel)) {
      throw new Error(`Unsafe restore path rejected: ${relPath}`);
    }
    const baseResolved = path.resolve(targetBaseDir);
    const fullTarget = path.resolve(baseResolved, cleanRel);
    if (!fullTarget.startsWith(baseResolved + path.sep)) {
      throw new Error(`Path traversal rejected: ${relPath}`);
    }
    fs.mkdirSync(path.dirname(fullTarget), { recursive: true });
    fs.writeFileSync(fullTarget, content, 'utf8');
    restored.push(cleanRel);
  }
  return restored;
}

if (require.main === module) {
  const archivePath = process.argv[2];
  const verifyOnly = process.argv.includes('--verify-only');
  if (!archivePath) {
    console.error('Usage: BACKUP_ENCRYPTION_KEY=... node scripts/restore.js <archive.gtbak> [--verify-only]');
    process.exit(1);
  }
  try {
    const payload = decryptBackupArchive(archivePath);
    console.log('✅ Backup decrypted & verified:', {
      createdAt: payload.createdAt,
      sourceMode: payload.sourceMode,
      fileCount: Object.keys(payload.files || {}).length,
      tableCount: Object.keys(payload.tables || {}).length
    });
    if (!verifyOnly && payload.sourceMode === 'LOCAL_JSON') {
      const targetDir = path.join(__dirname, '..');
      const restored = restoreLocalJsonFiles(payload, targetDir);
      console.log('✅ Restored files:', restored);
    }
  } catch (err) {
    console.error('❌ Restore failed:', err.message);
    process.exit(1);
  }
}

module.exports = { decryptBackupArchive, restoreLocalJsonFiles };
