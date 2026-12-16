# 🌊 Gan Thotiya — National Water Resources, Flood, Weather & Disaster Early Warning Platform (Sri Lanka)

Gan Thotiya is a trilingual (**සිංහල / English / தமிழ்**) national hydrological monitoring and disaster early-warning platform covering Sri Lanka's 25 districts and river basins through:
1. **Public Web Dashboard (`/dashboard`, `/reservoirs`, `/tanks`, `/spill-gates`, `/releases`, `/weather`, `/notices`, `/history`, `/map`)**
2. **1:2 Portrait Reservoir & Tank Information Cards (`/reservoirs/:id/card`, `.png`, `.pdf`)**
3. **Secure Administration & Security Control Panel (`/admin`)**
4. **WhatsApp Cloud API Information & Alert Bot (`apps_script/Code.js` + `/api/whatsapp/webhook`)**

---

## Core Architecture
```
apps_script/Code.js (Google Apps Script WhatsApp Bot)
   │  (x-api-key header, Script Properties secrets)
   ▼
gan-thotiya-renderer/server.js (Node.js HTTP Server + Security Middleware)
   ├── Public Dashboard & Cards: webDashboardEngine.js · reservoirCardEngine.js · a4ReportEngine.js · templateEngine.js
   ├── Admin Panel: adminDashboardEngine.js (bcryptjs + TOTP 2FA + CSRF + RBAC)
   ├── Hydrological & Warning Services: reservoirService.js · dataService.js · landslideService.js
   ├── Alert Detection & Simulation Preview: workers/alertDispatcher.js (WHATSAPP_SENDING_ENABLED=false cost control; /alerts + /admin preview)
   ├── Persistence & Backups: db/postgresStore.js · migrations/001_initial_schema.sql · scripts/backup.js · scripts/restore.js
   └── Centralized Trilingual i18n: locales/si.json · locales/en.json · locales/ta.json · utils/i18n.js
```

## Public Monitoring Registry vs Internal Master Registry
- **Public Monitoring Registry (`registry=public`)**: Exposes ONLY reservoirs and tanks with verified monitoring data (`LIVE`, `OFFICIAL_DAILY`, `MANUALLY_ENTERED`, or `STALE` telemetry). Missing fields are shown explicitly as **"Data Unavailable"** — never `0`.
- **Internal Master Registry (`registry=master`)**: Authenticated admin & authorized service access to all cataloged reservoirs (434+) and minor/village tanks (3,293+ NSDI inventory).

## Quick Start (Development)
```bash
cd gan-thotiya-renderer
cp .env.example .env
npm install
npm start
```

### Database Migration (PostgreSQL)
```bash
node scripts/migrate.js --seed-json
```

### Encrypted Backup & Restore Verification
```bash
BACKUP_ENCRYPTION_KEY="your-strong-passphrase" node scripts/backup.js
BACKUP_ENCRYPTION_KEY="your-strong-passphrase" node scripts/restore.js backups/gan_thotiya_*.gtbak --verify-only
```

### Run Verification Tests
```bash
node test_reservoir_module.js
node test_security_and_platform.js
```

## Attribution & Public Safety Disclaimer
- **Official Data Sources**: Department of Irrigation Sri Lanka (RiverNet / Hydrological Data), Mahaweli Authority of Sri Lanka, Disaster Management Centre (DMC), National Building Research Organisation (NBRO), NSDI.
- **Weather & Maps**: Weather telemetry by **Open-Meteo** (CC BY 4.0); map tiles **© OpenStreetMap contributors** (ODbL).
- **Emergency Notice**: *GAN THOTIYA is an information and early-warning support platform. It does not replace official evacuation orders or emergency instructions from Sri Lankan authorities. In emergencies, follow official DMC instructions and call **117**.*
