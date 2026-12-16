#!/usr/bin/env node
/**
 * Database Migration & JSON-to-PostgreSQL Seed Script
 * Usage: DATABASE_URL=postgres://... node scripts/migrate.js
 */

const fs = require('fs');
const path = require('path');
const { isPostgresConfigured, runMigrations, migrateExistingJsonToPostgres, getPool } = require('../db/postgresStore');
const { getDb } = require('../reservoirDb');
const stations = require('../stations.json');

async function main() {
  if (!isPostgresConfigured()) {
    console.log('ℹ️ DATABASE_URL is not set. Verified schema SQL at migrations/001_initial_schema.sql; running in LOCAL_JSON_DEV mode.');
    process.exit(0);
  }
  const mig = await runMigrations();
  console.log('✅ Schema migrations applied:', mig.applied.length ? mig.applied : 'up to date');

  const dbState = getDb();
  const subPath = path.join(__dirname, '..', 'data', 'subscriptions.json');
  const subs = fs.existsSync(subPath) ? JSON.parse(fs.readFileSync(subPath, 'utf8')) : { items: {} };
  const stats = await migrateExistingJsonToPostgres({ dbState, stations, subscriptions: subs.items || {} });
  console.log('✅ Migrated existing records to PostgreSQL:', stats);

  const pool = getPool();
  if (pool) await pool.end();
}

main().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
