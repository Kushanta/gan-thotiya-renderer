/**
 * Gan Thotiya — Security, Auth, RBAC, 2FA TOTP, API Key Lifecycle & Webhook Verification
 * Implements strict fail-closed authentication, timing-safe cryptographic checks,
 * password policy enforcement, account lockout, CSRF protection, and audit logging.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { recordAuditLog } = require('../reservoirDb');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SECURITY_FILE = path.join(DATA_DIR, 'security_state.json');

const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  DATA_ADMIN: 'DATA_ADMIN',
  WARNING_EDITOR: 'WARNING_EDITOR',
  READ_ONLY_ADMIN: 'READ_ONLY_ADMIN'
};

const ROLE_PERMISSIONS = {
  SUPER_ADMIN: ['*'],
  DATA_ADMIN: ['data:read', 'data:write', 'sync:run', 'reservoirs:write', 'tanks:write', 'stations:write', 'backup:run', 'logs:read'],
  WARNING_EDITOR: ['data:read', 'notices:write', 'alerts:send', 'i18n:write', 'logs:read'],
  READ_ONLY_ADMIN: ['data:read', 'logs:read']
};

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const RESET_TTL_MS = 15 * 60 * 1000;

const recentWebhookIds = new Map();

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function defaultState() {
  return {
    users: {},          // username -> user object
    sessions: {},       // sessionHash -> session object
    apiKeys: {},        // keyId -> apiKey record (sha256 hash only)
    resetTokens: {},    // tokenHash -> { username, expiresAt }
    settings: {
      maintenanceMode: false,
      maintenanceMessage: 'Scheduled national platform maintenance is in progress. Verified public safety readings remain accessible.',
      editLocked: false,
      updatedAt: null,
      updatedBy: null
    }
  };
}

let state = defaultState();

function loadSecurityState(customPath = null) {
  const file = customPath || SECURITY_FILE;
  ensureDir();
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      state = {
        ...defaultState(),
        ...parsed,
        settings: { ...defaultState().settings, ...(parsed.settings || {}) }
      };
    } catch (e) {
      console.warn('⚠️ Failed to parse security_state.json:', e.message);
      state = defaultState();
    }
  }
  bootstrapEnvAdminIfNeeded();
  return state;
}

function saveSecurityState(customPath = null) {
  const file = customPath || SECURITY_FILE;
  ensureDir();
  const tmp = `${file}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

function timingSafeStrEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function validatePasswordStrength(password) {
  const pw = String(password || '');
  const reasons = [];
  if (pw.length < 12) reasons.push('Password must be at least 12 characters long');
  if (!/[A-Z]/.test(pw)) reasons.push('Password must contain at least one uppercase letter');
  if (!/[a-z]/.test(pw)) reasons.push('Password must contain at least one lowercase letter');
  if (!/[0-9]/.test(pw)) reasons.push('Password must contain at least one digit');
  if (!/[^A-Za-z0-9]/.test(pw)) reasons.push('Password must contain at least one special character');
  return { valid: reasons.length === 0, reasons };
}

// ---------- RFC 6238 TOTP Two-Factor Authentication ----------
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

function generateTotpCode(secretBase32, timestampMs = Date.now(), stepSec = 30) {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSec);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(codeInt % 1000000).padStart(6, '0');
}

function verifyTotpToken(secretBase32, code, windowSteps = 1) {
  const cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode) || !secretBase32) return false;
  const now = Date.now();
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const candidate = generateTotpCode(secretBase32, now + delta * 30000);
    if (timingSafeStrEqual(cleanCode, candidate)) return true;
  }
  return false;
}

function buildOtpAuthUri(username, secretBase32, issuer = 'GanThotiya') {
  const label = encodeURIComponent(`${issuer}:${username}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secretBase32)}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
}

// ---------- Admin User Management & Authentication ----------
function bootstrapEnvAdminIfNeeded() {
  const userCount = Object.keys(state.users).length;
  const bootUser = process.env.ADMIN_BOOTSTRAP_USERNAME;
  const bootPass = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (userCount === 0 && bootUser && bootPass) {
    try {
      createOrUpdateAdminUser({
        username: bootUser,
        password: bootPass,
        role: ROLES.SUPER_ADMIN,
        enableTotp: Boolean(process.env.ADMIN_BOOTSTRAP_TOTP_SECRET),
        totpSecret: process.env.ADMIN_BOOTSTRAP_TOTP_SECRET || null,
        actor: 'system_bootstrap'
      });
    } catch (err) {
      console.warn('⚠️ ADMIN_BOOTSTRAP skipped:', err.message);
    }
  }
}

function createOrUpdateAdminUser({ username, password, role = ROLES.READ_ONLY_ADMIN, email = null, enableTotp = false, totpSecret = null, actor = 'system', ipAddress = null }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(cleanUser)) {
    throw new Error('Username must be 3-40 characters (lowercase letters, digits, ., _, -)');
  }
  if (!Object.values(ROLES).includes(role)) {
    throw new Error(`Invalid role: ${role}`);
  }
  const existing = state.users[cleanUser];
  let passwordHash = existing ? existing.passwordHash : null;
  if (password) {
    const check = validatePasswordStrength(password);
    if (!check.valid) throw new Error(check.reasons.join('; '));
    passwordHash = bcrypt.hashSync(password, 10);
  }
  if (!passwordHash) throw new Error('Password is required for new admin accounts');

  const finalSecret = enableTotp ? (totpSecret || (existing && existing.totpSecret) || generateTotpSecret()) : null;
  state.users[cleanUser] = {
    username: cleanUser,
    email: email ? String(email).trim() : (existing ? existing.email : null),
    role,
    passwordHash,
    totpEnabled: Boolean(enableTotp),
    totpSecret: finalSecret,
    isActive: true,
    failedAttempts: 0,
    lockedUntil: null,
    createdAt: existing ? existing.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastLoginAt: existing ? existing.lastLoginAt : null
  };
  saveSecurityState();
  recordAuditLog({
    actor,
    action: existing ? 'ADMIN_USER_UPDATED' : 'ADMIN_USER_CREATED',
    entityType: 'admin_user',
    entityId: cleanUser,
    details: { role, totpEnabled: Boolean(enableTotp) },
    ipAddress
  });
  return {
    username: cleanUser,
    role,
    totpEnabled: Boolean(enableTotp),
    otpauthUri: finalSecret ? buildOtpAuthUri(cleanUser, finalSecret) : null
  };
}

function authenticateAdmin({ username, password, totpCode = null, ipAddress = null }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const user = state.users[cleanUser];
  if (!user || !user.isActive) {
    recordAuditLog({ actor: cleanUser || 'unknown', action: 'ADMIN_LOGIN_FAILED', details: { reason: 'unknown_or_inactive' }, ipAddress });
    return { ok: false, statusCode: 401, error: 'Invalid credentials' };
  }

  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
    recordAuditLog({ actor: cleanUser, action: 'ADMIN_LOGIN_LOCKED', details: { lockedUntil: user.lockedUntil }, ipAddress });
    return { ok: false, statusCode: 423, error: 'Account temporarily locked due to repeated failed login attempts' };
  }

  const passwordValid = bcrypt.compareSync(String(password || ''), user.passwordHash);
  if (!passwordValid) {
    user.failedAttempts = (user.failedAttempts || 0) + 1;
    if (user.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      user.lockedUntil = new Date(Date.now() + LOCKOUT_MS).toISOString();
    }
    saveSecurityState();
    recordAuditLog({
      actor: cleanUser,
      action: 'ADMIN_LOGIN_FAILED',
      details: { failedAttempts: user.failedAttempts, lockedUntil: user.lockedUntil },
      ipAddress
    });
    return { ok: false, statusCode: user.lockedUntil ? 423 : 401, error: user.lockedUntil ? 'Account locked for 15 minutes after repeated failures' : 'Invalid credentials' };
  }

  if (user.totpEnabled) {
    if (!totpCode) {
      return { ok: false, statusCode: 401, requiresTotp: true, error: 'Two-factor authentication code required' };
    }
    if (!verifyTotpToken(user.totpSecret, totpCode)) {
      user.failedAttempts = (user.failedAttempts || 0) + 1;
      if (user.failedAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockedUntil = new Date(Date.now() + LOCKOUT_MS).toISOString();
      }
      saveSecurityState();
      recordAuditLog({ actor: cleanUser, action: 'ADMIN_TOTP_FAILED', details: { failedAttempts: user.failedAttempts }, ipAddress });
      return { ok: false, statusCode: 401, requiresTotp: true, error: 'Invalid 2FA verification code' };
    }
  }

  user.failedAttempts = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date().toISOString();

  const sessionToken = crypto.randomBytes(32).toString('hex');
  const sessionHash = sha256Hex(sessionToken);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  state.sessions[sessionHash] = {
    sessionHash,
    username: cleanUser,
    role: user.role,
    csrfToken,
    ipAddress: ipAddress || null,
    createdAt: new Date().toISOString(),
    expiresAt
  };
  pruneExpiredSessions();
  saveSecurityState();

  recordAuditLog({ actor: cleanUser, role: user.role, action: 'ADMIN_LOGIN_SUCCESS', ipAddress });
  return {
    ok: true,
    sessionToken,
    csrfToken,
    expiresAt,
    user: { username: cleanUser, role: user.role, totpEnabled: user.totpEnabled }
  };
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [h, sess] of Object.entries(state.sessions)) {
    if (Date.parse(sess.expiresAt) <= now) delete state.sessions[h];
  }
  for (const [h, rt] of Object.entries(state.resetTokens)) {
    if (Date.parse(rt.expiresAt) <= now) delete state.resetTokens[h];
  }
}

function verifyAdminSession(sessionToken) {
  if (!sessionToken) return null;
  pruneExpiredSessions();
  const h = sha256Hex(sessionToken);
  const sess = state.sessions[h];
  if (!sess) return null;
  const user = state.users[sess.username];
  if (!user || !user.isActive) return null;
  return { ...sess, role: user.role };
}

function destroyAdminSession(sessionToken, ipAddress = null) {
  if (!sessionToken) return false;
  const h = sha256Hex(sessionToken);
  const sess = state.sessions[h];
  if (!sess) return false;
  delete state.sessions[h];
  saveSecurityState();
  recordAuditLog({ actor: sess.username, role: sess.role, action: 'ADMIN_LOGOUT', ipAddress });
  return true;
}

function createPasswordResetToken(username, actor = 'system') {
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!state.users[cleanUser]) throw new Error('User not found');
  const rawToken = crypto.randomBytes(24).toString('hex');
  state.resetTokens[sha256Hex(rawToken)] = {
    username: cleanUser,
    expiresAt: new Date(Date.now() + RESET_TTL_MS).toISOString()
  };
  saveSecurityState();
  recordAuditLog({ actor, action: 'ADMIN_PASSWORD_RESET_REQUESTED', entityType: 'admin_user', entityId: cleanUser });
  return { username: cleanUser, resetToken: rawToken, expiresInMinutes: 15 };
}

function consumePasswordResetToken({ resetToken, newPassword, ipAddress = null }) {
  pruneExpiredSessions();
  const h = sha256Hex(resetToken);
  const entry = state.resetTokens[h];
  if (!entry) throw new Error('Invalid or expired password reset token');
  const check = validatePasswordStrength(newPassword);
  if (!check.valid) throw new Error(check.reasons.join('; '));
  const user = state.users[entry.username];
  if (!user) throw new Error('User not found');
  user.passwordHash = bcrypt.hashSync(newPassword, 10);
  user.failedAttempts = 0;
  user.lockedUntil = null;
  user.updatedAt = new Date().toISOString();
  delete state.resetTokens[h];
  // Invalidate existing sessions for safety
  for (const [sh, s] of Object.entries(state.sessions)) {
    if (s.username === entry.username) delete state.sessions[sh];
  }
  saveSecurityState();
  recordAuditLog({ actor: entry.username, action: 'ADMIN_PASSWORD_RESET_COMPLETED', entityType: 'admin_user', entityId: entry.username, ipAddress });
  return { username: entry.username };
}

function hasPermission(role, permission) {
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;
  return perms.includes('*') || perms.includes(permission);
}

function listAdminUsers() {
  return Object.values(state.users).map(u => ({
    username: u.username,
    email: u.email,
    role: u.role,
    totpEnabled: Boolean(u.totpEnabled),
    isActive: Boolean(u.isActive),
    failedAttempts: u.failedAttempts || 0,
    lockedUntil: u.lockedUntil,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt
  }));
}

// ---------- API Key Lifecycle Management ----------
function createApiKey({ name, env = 'prod', scopes = ['read', 'bot', 'sync'], actor = 'admin', ipAddress = null }) {
  const cleanName = String(name || 'Unnamed Key').trim().slice(0, 80);
  const normEnv = env === 'dev' ? 'dev' : 'prod';
  const prefix = normEnv === 'dev' ? 'gt_dev_' : 'gt_live_';
  const rawSecret = `${prefix}${crypto.randomBytes(24).toString('hex')}`;
  const keyId = `key_${crypto.randomBytes(6).toString('hex')}`;
  const keyHash = sha256Hex(rawSecret);

  state.apiKeys[keyId] = {
    id: keyId,
    name: cleanName,
    env: normEnv,
    prefix: rawSecret.slice(0, 14) + '...' + rawSecret.slice(-4),
    keyHash,
    scopes: Array.isArray(scopes) && scopes.length ? scopes : ['read'],
    isActive: true,
    revokedAt: null,
    usageCount: 0,
    lastUsedAt: null,
    createdBy: actor,
    createdAt: new Date().toISOString()
  };
  saveSecurityState();
  recordAuditLog({ actor, action: 'API_KEY_CREATED', entityType: 'api_key', entityId: keyId, details: { name: cleanName, env: normEnv, scopes }, ipAddress });
  return {
    id: keyId,
    name: cleanName,
    env: normEnv,
    prefix: state.apiKeys[keyId].prefix,
    scopes: state.apiKeys[keyId].scopes,
    rawKey: rawSecret // Returned ONCE on creation only!
  };
}

function listApiKeys() {
  return Object.values(state.apiKeys).map(k => ({
    id: k.id,
    name: k.name,
    env: k.env,
    maskedKey: k.prefix,
    scopes: k.scopes,
    isActive: Boolean(k.isActive && !k.revokedAt),
    revokedAt: k.revokedAt,
    usageCount: k.usageCount || 0,
    lastUsedAt: k.lastUsedAt,
    createdBy: k.createdBy,
    createdAt: k.createdAt
  }));
}

function verifyApiKey(providedKey, requiredScope = null) {
  if (!providedKey || typeof providedKey !== 'string') return { valid: false, reason: 'missing_key' };

  // Check managed DB API keys first
  const providedHash = sha256Hex(providedKey);
  for (const record of Object.values(state.apiKeys)) {
    if (timingSafeStrEqual(providedHash, record.keyHash)) {
      if (!record.isActive || record.revokedAt) {
        return { valid: false, reason: 'key_inactive_or_revoked' };
      }
      if (requiredScope && !record.scopes.includes(requiredScope) && !record.scopes.includes('*')) {
        return { valid: false, reason: 'insufficient_scope' };
      }
      record.lastUsedAt = new Date().toISOString();
      record.usageCount = (record.usageCount || 0) + 1;
      saveSecurityState();
      return { valid: true, keyId: record.id, env: record.env, scopes: record.scopes };
    }
  }

  // Fallback to environment RENDERER_API_KEY (never fail open when unset!)
  const envKey = process.env.RENDERER_API_KEY;
  if (envKey && envKey.length >= 16 && timingSafeStrEqual(providedKey, envKey)) {
    return { valid: true, keyId: 'env_primary', env: process.env.NODE_ENV || 'prod', scopes: ['*'] };
  }

  return { valid: false, reason: 'invalid_key' };
}

function setApiKeyActive(keyId, isActive, actor = 'admin', ipAddress = null) {
  const k = state.apiKeys[keyId];
  if (!k || k.revokedAt) throw new Error('API key not found or already revoked');
  k.isActive = Boolean(isActive);
  saveSecurityState();
  recordAuditLog({ actor, action: k.isActive ? 'API_KEY_ACTIVATED' : 'API_KEY_DEACTIVATED', entityType: 'api_key', entityId: keyId, ipAddress });
  return { id: k.id, isActive: k.isActive };
}

function revokeApiKey(keyId, actor = 'admin', ipAddress = null) {
  const k = state.apiKeys[keyId];
  if (!k) throw new Error('API key not found');
  k.isActive = false;
  k.revokedAt = new Date().toISOString();
  saveSecurityState();
  recordAuditLog({ actor, action: 'API_KEY_REVOKED', entityType: 'api_key', entityId: keyId, ipAddress });
  return { id: k.id, revokedAt: k.revokedAt };
}

function rotateApiKey(keyId, actor = 'admin', ipAddress = null) {
  const old = state.apiKeys[keyId];
  if (!old) throw new Error('API key not found');
  const next = createApiKey({ name: old.name, env: old.env, scopes: old.scopes, actor, ipAddress });
  revokeApiKey(keyId, actor, ipAddress);
  recordAuditLog({ actor, action: 'API_KEY_ROTATED', entityType: 'api_key', entityId: next.id, details: { replacedKeyId: keyId }, ipAddress });
  return next;
}

// ---------- Webhook & Secret Leak Protection ----------
function verifyMetaWebhookSignature(rawBodyBuffer, signatureHeader, appSecret = process.env.WHATSAPP_APP_SECRET) {
  if (typeof appSecret !== 'string' || !appSecret.trim()) {
    return { valid: false, reason: 'app_secret_not_configured' };
  }
  if (!Buffer.isBuffer(rawBodyBuffer) || rawBodyBuffer.length === 0) {
    return { valid: false, reason: 'invalid_or_empty_body' };
  }
  if (typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'missing_or_malformed_signature' };
  }
  const match = signatureHeader.trim().match(/^sha256=([0-9a-f]{64})$/i);
  if (!match) {
    return { valid: false, reason: 'malformed_signature_format' };
  }
  const sigBuf = Buffer.from(match[1].toLowerCase(), 'hex');
  const expectedBuf = crypto.createHmac('sha256', appSecret).update(rawBodyBuffer).digest();
  if (sigBuf.length !== 32 || sigBuf.length !== expectedBuf.length) {
    return { valid: false, reason: 'signature_length_mismatch' };
  }
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'signature_mismatch' };
  }
  return { valid: true };
}

function registerWebhookMessageId(messageId, ttlMs = 15 * 60 * 1000) {
  const now = Date.now();
  for (const [id, exp] of recentWebhookIds.entries()) {
    if (exp <= now) recentWebhookIds.delete(id);
  }
  if (!messageId) return false;
  if (recentWebhookIds.has(messageId)) return true; // Duplicate / replay
  recentWebhookIds.set(messageId, now + ttlMs);
  return false;
}

function scanForSecretLeaks(text) {
  const s = String(text || '');
  const patterns = [
    { name: 'Meta_Token', regex: /EAA[A-Za-z0-9]{20,}/g },
    { name: 'GitHub_PAT', regex: /ghp_[A-Za-z0-9]{20,}/g },
    { name: 'GanThotiya_Live_Key', regex: /gt_live_[a-f0-9]{24,}/g }
  ];
  const findings = [];
  for (const p of patterns) {
    if (p.regex.test(s)) findings.push(p.name);
  }
  return findings;
}

// ---------- Platform Settings (Maintenance Mode & Edit Lock) ----------
function getPlatformSettings() {
  return { ...state.settings };
}

function updatePlatformSettings({ maintenanceMode, maintenanceMessage, editLocked }, actor = 'admin', ipAddress = null) {
  if (typeof maintenanceMode === 'boolean') state.settings.maintenanceMode = maintenanceMode;
  if (typeof maintenanceMessage === 'string') state.settings.maintenanceMessage = maintenanceMessage.slice(0, 300);
  if (typeof editLocked === 'boolean') state.settings.editLocked = editLocked;
  state.settings.updatedAt = new Date().toISOString();
  state.settings.updatedBy = actor;
  saveSecurityState();
  recordAuditLog({
    actor,
    action: 'PLATFORM_SETTINGS_UPDATED',
    entityType: 'system_settings',
    details: { maintenanceMode: state.settings.maintenanceMode, editLocked: state.settings.editLocked },
    ipAddress
  });
  return getPlatformSettings();
}

loadSecurityState();

module.exports = {
  ROLES,
  ROLE_PERMISSIONS,
  loadSecurityState,
  saveSecurityState,
  validatePasswordStrength,
  generateTotpSecret,
  generateTotpCode,
  verifyTotpToken,
  buildOtpAuthUri,
  createOrUpdateAdminUser,
  authenticateAdmin,
  verifyAdminSession,
  destroyAdminSession,
  createPasswordResetToken,
  consumePasswordResetToken,
  hasPermission,
  listAdminUsers,
  createApiKey,
  listApiKeys,
  verifyApiKey,
  setApiKeyActive,
  revokeApiKey,
  rotateApiKey,
  verifyMetaWebhookSignature,
  registerWebhookMessageId,
  scanForSecretLeaks,
  getPlatformSettings,
  updatePlatformSettings,
  timingSafeStrEqual
};
