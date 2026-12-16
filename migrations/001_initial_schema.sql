-- Gan Thotiya National Water Resources, Flood, Weather & Disaster Early Warning Platform
-- Migration 001: Core Production PostgreSQL Schema
-- Preserves full provenance, data freshness classification, dynamic gates, RBAC security, and audit trails.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reservoirs (
  id VARCHAR(128) PRIMARY KEY,
  canonical_key VARCHAR(128) NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_si TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  category VARCHAR(32) NOT NULL DEFAULT 'medium',
  district VARCHAR(64),
  province VARCHAR(64),
  river_basin VARCHAR(128),
  managing_authority TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  source_ids JSONB NOT NULL DEFAULT '{}'::jsonb,
  engineering JSONB NOT NULL DEFAULT '{}'::jsonb,
  has_verified_monitoring BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reservoirs_district ON reservoirs(district);
CREATE INDEX IF NOT EXISTS idx_reservoirs_public ON reservoirs(has_verified_monitoring);

CREATE TABLE IF NOT EXISTS tanks (
  id VARCHAR(128) PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_si TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  category VARCHAR(32) NOT NULL DEFAULT 'minor',
  district VARCHAR(64),
  province VARCHAR(64),
  dsd VARCHAR(128),
  gnd VARCHAR(128),
  asc_area VARCHAR(128),
  river_basin VARCHAR(128),
  ownership TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  source_id VARCHAR(64),
  source_name TEXT,
  has_verified_monitoring BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tanks_district ON tanks(district);
CREATE INDEX IF NOT EXISTS idx_tanks_public ON tanks(has_verified_monitoring);

CREATE TABLE IF NOT EXISTS river_stations (
  id VARCHAR(64) PRIMARY KEY,
  location TEXT NOT NULL,
  unit_id VARCHAR(32),
  device_key VARCHAR(64) NOT NULL,
  basin VARCHAR(64),
  is_tributary BOOLEAN NOT NULL DEFAULT FALSE,
  district VARCHAR(64),
  province VARCHAR(64),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  has_official_thresholds BOOLEAN NOT NULL DEFAULT FALSE,
  thresholds JSONB NOT NULL DEFAULT '{}'::jsonb,
  i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_river_stations_district ON river_stations(district);

CREATE TABLE IF NOT EXISTS readings (
  id BIGSERIAL PRIMARY KEY,
  waterbody_id VARCHAR(128) NOT NULL,
  waterbody_kind VARCHAR(24) NOT NULL, -- 'RESERVOIR' | 'TANK' | 'RIVER'
  source_org TEXT NOT NULL,
  source_record_id TEXT,
  measurement_ts TIMESTAMPTZ,
  retrieval_ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  data_status VARCHAR(32) NOT NULL, -- LIVE | OFFICIAL_DAILY | STALE | UNAVAILABLE | DATA_UNAVAILABLE | MANUALLY_ENTERED
  verification_status VARCHAR(32) NOT NULL DEFAULT 'UNVERIFIED',
  is_manual BOOLEAN NOT NULL DEFAULT FALSE,
  water_level_m DOUBLE PRECISION,
  water_depth_ft DOUBLE PRECISION,
  level_msl DOUBLE PRECISION,
  storage_mcm DOUBLE PRECISION,
  storage_acft DOUBLE PRECISION,
  storage_percent DOUBLE PRECISION,
  inflow_cumecs DOUBLE PRECISION,
  outflow_cumecs DOUBLE PRECISION,
  spill_discharge_cumecs DOUBLE PRECISION,
  sluice_discharge_cumecs DOUBLE PRECISION,
  rainfall_24h_mm DOUBLE PRECISION,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_readings_wb_ts ON readings(waterbody_id, measurement_ts DESC);
CREATE INDEX IF NOT EXISTS idx_readings_status ON readings(data_status);

CREATE TABLE IF NOT EXISTS gates (
  id BIGSERIAL PRIMARY KEY,
  waterbody_id VARCHAR(128) NOT NULL,
  gate_no INTEGER NOT NULL,
  gate_type VARCHAR(64),
  status VARCHAR(32) NOT NULL,
  opening_inches DOUBLE PRECISION,
  opening_raw TEXT,
  discharge_cumecs DOUBLE PRECISION,
  source_org TEXT,
  measurement_ts TIMESTAMPTZ,
  retrieval_ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(waterbody_id, gate_no, measurement_ts)
);
CREATE INDEX IF NOT EXISTS idx_gates_wb ON gates(waterbody_id);

CREATE TABLE IF NOT EXISTS notices (
  notice_id VARCHAR(128) PRIMARY KEY,
  category VARCHAR(24) NOT NULL, -- ACTIVE | EXPIRED | CANCELLED
  notice_type VARCHAR(48) NOT NULL,
  title TEXT NOT NULL,
  issuing_authority TEXT NOT NULL,
  districts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ds_divisions JSONB NOT NULL DEFAULT '[]'::jsonb,
  waterbody_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  warning_level TEXT,
  issued_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  official_url TEXT,
  pdf_url TEXT,
  message TEXT,
  is_manual BOOLEAN NOT NULL DEFAULT FALSE,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notices_category ON notices(category);

CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL, -- SUPER_ADMIN | DATA_ADMIN | WARNING_EDITOR | READ_ONLY_ADMIN
  totp_secret TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  reset_token_hash TEXT,
  reset_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  csrf_token VARCHAR(128) NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_exp ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  key_prefix VARCHAR(24) NOT NULL,
  key_hash VARCHAR(128) NOT NULL UNIQUE,
  environment VARCHAR(16) NOT NULL DEFAULT 'production', -- development | production
  role_scope VARCHAR(32) NOT NULL DEFAULT 'bot',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES admin_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY,
  phone VARCHAR(32) NOT NULL,
  channel VARCHAR(24) NOT NULL DEFAULT 'whatsapp',
  target_type VARCHAR(24) NOT NULL, -- RIVER | RESERVOIR | DISTRICT | NATIONAL
  target_id VARCHAR(128) NOT NULL,
  categories JSONB NOT NULL DEFAULT '["flood","landslide","heavy_rain"]'::jsonb,
  lang VARCHAR(8) NOT NULL DEFAULT 'si',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(phone, target_type, target_id)
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_phone ON subscriptions(phone);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id UUID PRIMARY KEY,
  alert_key VARCHAR(256) NOT NULL UNIQUE,
  subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  phone VARCHAR(32) NOT NULL,
  lang VARCHAR(8) NOT NULL,
  status VARCHAR(24) NOT NULL, -- PENDING | SENT | FAILED | RETRYING
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notification_deliveries(status);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_type VARCHAR(24) NOT NULL, -- ADMIN | API_KEY | SYSTEM
  actor_id VARCHAR(128) NOT NULL,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(48),
  entity_id VARCHAR(128),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS collection_logs (
  id BIGSERIAL PRIMARY KEY,
  run_id VARCHAR(128) NOT NULL,
  source_id VARCHAR(64) NOT NULL,
  status VARCHAR(24) NOT NULL,
  records_processed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
  key VARCHAR(64) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by VARCHAR(128),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS generated_notifications (
  alert_id VARCHAR(256) PRIMARY KEY,
  alert_type VARCHAR(48) NOT NULL,
  category VARCHAR(32) NOT NULL, -- flood | landslide | heavy_rain | spill
  severity VARCHAR(32) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_id VARCHAR(128) NOT NULL,
  target_name TEXT NOT NULL,
  district VARCHAR(64),
  source_name TEXT NOT NULL,
  delivery_mode VARCHAR(32) NOT NULL DEFAULT 'SIMULATION_PREVIEW',
  whatsapp_sent BOOLEAN NOT NULL DEFAULT FALSE,
  messages JSONB NOT NULL DEFAULT '{}'::jsonb, -- { si, en, ta }
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gen_notif_detected ON generated_notifications(detected_at DESC);
