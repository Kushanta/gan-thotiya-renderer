# Gan Thotiya — Security & Verification Testing Report

## 1. Security Architecture Summary (`security/cryptoAuth.js` & `server.js`)
- **Fail-Closed Service Authentication**: Protected endpoints (`/api/report-bundle/*`, `/api/water-sync`, `/api/subscriptions`, `/api/subscriptions/pending-alerts`, `/api/alerts/dispatch`, and `?registry=master`) strictly require an active API key via the `x-api-key` HTTP header or a valid Administrator session cookie. Requests passing `?api_key=` in the URL query string are explicitly rejected with HTTP `401`.
- **API Key Lifecycle**: Keys (`gt_live_*` / `gt_dev_*`) are SHA-256 hashed at rest, verified via `crypto.timingSafeEqual`, masked in admin listings, and support creation (raw key shown once), activation/deactivation, rotation (immediately revoking old key), and revocation.
- **Administrator Authentication & RBAC**:
  - Password complexity policy (`>= 12` chars, upper, lower, digit, special char) hashed with `bcryptjs`.
  - RFC 6238 TOTP 2FA support.
  - 5-attempt failed login lockout (`15` minutes, HTTP `423`).
  - Session tokens SHA-256 hashed in storage, delivered via `HttpOnly; SameSite=Strict` cookies (`Secure` over HTTPS).
  - Double-submit `x-csrf-token` required on all state-mutating Admin POST/DELETE operations (`403` on mismatch).
  - Roles: `SUPER_ADMIN`, `DATA_ADMIN`, `WARNING_EDITOR`, `READ_ONLY_ADMIN`.
- **Meta WhatsApp Webhook Hardening**:
  - `GET /api/whatsapp/webhook` verifies `hub.verify_token` with `timingSafeEqual` (fails closed if unset).
  - `POST /api/whatsapp/webhook` verifies `X-Hub-Signature-256` HMAC-SHA256 against `WHATSAPP_APP_SECRET`, checks `phone_number_id`, drops duplicate `msg.id` replays (15-min sliding window), and enforces 20 messages / 60s per sender phone number (`429`).
- **HTTP Security Headers & Input Validation**:
  - Enforces `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
  - Request body capped at `64 KB` (`413` on overflow), HTTP timeouts enforced (`60s` request / `20s` headers), ArcGIS filter terms sanitized via strict whitelist (`sanitizeArcGisTerm`), and database writes parameterized (`db/postgresStore.js`).
- **Encrypted Backups**: AES-256-GCM + `scrypt` key derivation + gzip + SHA-256 integrity envelope (`scripts/backup.js`, `scripts/restore.js` with path traversal rejection).

## 2. Automated Test Execution Results (Post-Final-Edit)
- `node test_reservoir_module.js`: **13/13 scenarios PASSED** (spill gate parsing, ungated spill handling, Mahaweli parser, freshness classification, canonical deduplication, hydrological unit conversions, notice linking, unavailable tank honesty, trilingual card HTML, subscriptions & dedupe, source governance).
- **WhatsApp Cost Control (`WHATSAPP_SENDING_ENABLED=false`)**: Outgoing Meta Graph API requests are strictly disabled at the backend (`workers/alertDispatcher.js` & `apps_script/Code.js`) and cannot be bypassed from any frontend or admin UI toggle. Alerts are still detected, formatted in Sinhala/English/Tamil, saved to the database (`data/generated_notifications.json` + `generated_notifications` table), shown on the Web Dashboard (`/alerts`), and reviewable/copyable inside `/admin` (**WhatsApp Alert Preview**). All unit tests run exclusively with mocked sender stubs.
- `node test_security_and_platform.js`: **11/11 suites PASSED** (adds Suite 11: WhatsApp Cost Control Simulation/Preview enforcement, zero Meta API calls, DB notification persistence, Public `/api/alerts/feed`, and Admin Preview API).
  1. `I18N`: Key parity across `en.json`, `si.json`, `ta.json` and Unicode validation.
  2. `Registry Separation`: Verified public vs master filtering.
  3. `UI & 1:2 Portrait Card`: Trilingual HTML, dynamic 30-gate grid, missing-data labels.
  4. `Security Auth`: Password policy, `bcryptjs`, TOTP 2FA verification, 5-attempt lockout (`423`).
  5. `HTTP Security`: CSP/HSTS headers, fail-closed `401`, query-string rejection, CSRF (`403`), API key rotation, RBAC (`READ_ONLY_ADMIN` blocked `403`), Edit Lock (`423`).
  6. `Webhook Security`: `X-Hub-Signature-256` verification, replay deduplication, zero hardcoded Meta/GitHub/Live tokens in `apps_script/Code.js`.
  7. `Landslide Safety`: `EXPIRED` and `SOURCE_UNAVAILABLE` bulletins never labeled `Normal` / `Safe`, include emergency number `117`.
  8. `Database Migration SQL`: All 14 schema tables + `schema_migrations` verified in `migrations/001_initial_schema.sql`.
  9. `Backup & Restore`: AES-256-GCM round-trip, wrong-key failure, SHA-256 verification.
  10. `WhatsApp Notification Worker`: Localized river/district alert formatting (`si`/`en`/`ta`), dedupe, delivery history tracking.
  11. `WhatsApp Cost Control`: Backend enforcement of `WHATSAPP_SENDING_ENABLED=false` simulation mode & `/api/alerts/feed`.
- `node test_load_and_e2e.js`: **6/6 expanded suites PASSED** (HMAC length/format/malformed JSON checks, production CORS fail-closed & PII phone masking, stations GPS verification metadata & zero-OSM scraping, 30-concurrent API reads + `429` rate limit, AES-256-GCM full restore round-trip & path traversal rejection, and `apps_script/Code.js` VM end-to-end WhatsApp simulation).
- `node -c` syntax verification: **40/40 JS files PASSED**.

## 3. Environment & Live Integration Caveats
- **PostgreSQL**: PostgreSQL (`psql` / `DATABASE_URL`) is not provisioned in this local Windows sandbox; therefore `pg` query/migration scripts were validated syntactically and by schema inspection, while runtime state ran in `LOCAL_JSON_DEV` mode (`pg` live execution is **NOT VERIFIED** until connected to PostgreSQL).
- **Puppeteer Chromium Binary & Live Network**: 1:2 HTML generation and Puppeteer render queue code were verified, while live Chromium binary invocation and live government endpoint fetches during the final test run were skipped/mocked where external network or Chromium binary is sandbox-restricted.

## 4. Urgent Credential Rotation Advisory (Part 10.8)
Before moving to production deployment, **immediately revoke and rotate** any secrets that existed in earlier repository commits or local `.git` config:
1. Meta WhatsApp Cloud API permanent/system access token (`WHATSAPP_ACCESS_TOKEN`) and webhook verify token (`WHATSAPP_VERIFY_TOKEN`).
2. Render `RENDERER_API_KEY`.
3. Any GitHub Personal Access Token (PAT) stored in `.git/config` remote URLs.
4. Set all rotated credentials strictly in Render Environment Variables and Google Apps Script `PropertiesService` (`setupScriptProperties(...)`).
