# Gan Thotiya — Production Deployment & Operations Checklist

> **Important:** Do NOT commit `.env`, `.clasp.json`, `.clasprc.json`, `data/`, or `backups/` to Git.

## 1. Rotate Previously Exposed Credentials
- [ ] **WhatsApp Cost Control**: Verify `WHATSAPP_SENDING_ENABLED=false` is set so outgoing Meta Graph API delivery stays in **Simulation / Preview Mode Only** (no messaging credits or paid token required). Do NOT configure an automatic paid WhatsApp sending trigger until authorized.
- [ ] Generate a verify token & App Secret only if you intend to test incoming webhook validation:
  - `WHATSAPP_VERIFY_TOKEN`
  - `WHATSAPP_APP_SECRET`
  - (`WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` may remain empty while `WHATSAPP_SENDING_ENABLED=false`)
- [ ] Strip any GitHub PAT from local `.git/config` and replace with SSH or credential manager.
- [ ] Generate new secrets (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`):
  - `RENDERER_API_KEY`
  - `BACKUP_ENCRYPTION_KEY`

## 2. Provision PostgreSQL & Run Schema Migrations
- [ ] Provision Managed PostgreSQL (Render PostgreSQL or equivalent with TLS `sslmode=require`).
- [ ] Set `DATABASE_URL` and `PGSSL_MODE=require` in environment configuration.
- [ ] Run initial DDL + seed migration from existing JSON datasets:
  ```bash
  node scripts/migrate.js --seed-json
  ```
- [ ] Verify status with:
  ```bash
  node scripts/migrate.js --status
  ```

## 3. Configure Backend Service (Render.com / Docker)
- [ ] Populate environment variables from `.env.example`:
  - `NODE_ENV=production`
  - `PORT=5050`
  - `CORS_ALLOW_ORIGIN=https://<your-domain>`
  - `DATABASE_URL`
  - `RENDERER_API_KEY`
  - `ADMIN_BOOTSTRAP_USERNAME` & `ADMIN_BOOTSTRAP_PASSWORD` (strong >=12 char password)
  - `BACKUP_ENCRYPTION_KEY`
  - `WHATSAPP_SENDING_ENABLED=false` (Keep `false` unless live paid WhatsApp Cloud API delivery is explicitly authorized)
  - `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, and (only when enabling live sending) `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`
- [ ] Sign in to `/admin`, enable TOTP 2FA on your Super Administrator account, and generate dedicated scoped API keys (`gt_live_*`) for the Apps Script bot.

## 4. Configure Google Apps Script WhatsApp Bot
- [ ] Push updated `apps_script/Code.js` (`clasp push` / Apps Script editor).
- [ ] In the Apps Script editor, run `setupScriptProperties({...})` ONCE with:
  - `WHATSAPP_SENDING_ENABLED` (`false` — Simulation / Preview Mode; set to `true` ONLY after explicit cost review)
  - `WHATSAPP_VERIFY_TOKEN`
  - `WHATSAPP_PHONE_NUMBER_ID` (optional while `WHATSAPP_SENDING_ENABLED=false`)
  - `WHATSAPP_ACCESS_TOKEN` (optional while `WHATSAPP_SENDING_ENABLED=false`)
  - `FIREBASE_URL`
  - `SHEET_ID`
  - `RENDERER_URL`
  - `RENDERER_API_KEY` (the newly issued `gt_live_*` key)
- [ ] **Cost Control Guard**: Do **NOT** configure automatic outgoing WhatsApp Cloud API triggers while `WHATSAPP_SENDING_ENABLED=false`. Use `/dashboard` (`/alerts`) and `/admin` (**WhatsApp Alert Preview**) to inspect and copy generated trilingual messages at zero messaging cost.

## 5. Backups & Post-Deploy Verification
- [ ] Schedule periodic encrypted backups (`node scripts/backup.js`) to encrypted off-host storage.
- [ ] Test backup integrity verification (`node scripts/restore.js <file.gtbak> --verify-only`).
- [ ] Verify `/health` reports `maintenanceMode: false`, `editLocked: false`, and `postgres.connected: true`.
- [ ] Confirm `/dashboard` renders cleanly in **සිංහල / English / தமிழ்** and exposes only verified monitoring records.
