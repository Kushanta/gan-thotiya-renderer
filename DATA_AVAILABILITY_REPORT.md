# Gan Thotiya — Verified Data Availability Report

## 1. Executive Summary & Public Monitoring Registry Rule
Per **Part 3.1 (Only Display Waterbodies with Verified Data)**, Gan Thotiya separates waterbodies into:
1. **Public Monitoring Registry (`registry=public`)** — exposed on the public web dashboard (`/dashboard`, `/reservoirs`, `/tanks`) and public JSON endpoints (`/api/reservoirs`, `/api/tanks`). Strictly includes waterbodies with at least one valid monitoring reading (level, storage, storage %, discharge, spill gate opening, or verified admin manual entry).
2. **Internal Master Registry (`registry=master`)** — restricted to authenticated administrators (`/admin`, `/api/admin/master-registry`) or authorized service keys (`x-api-key`). Holds all known reservoirs and tanks awaiting official live data integration.

## 2. Reservoir Registry Audit (`data/waterbodies_db.json`)
| Metric | Verified Count | Notes |
|---|---:|---|
| Total Master Reservoirs Registered | **434** | Stored in `reservoirMaster` (Internal Master Registry) |
| Public Monitored Reservoirs | **116** | Strict `hasVerifiedData === true` subset exposed via `registry=public` |
| Daily / Official Verified Readings | **122** | Department of Irrigation daily CSV (`OFFICIAL_DAILY`; some rows lack numeric telemetry and are excluded from Public Monitoring) |
| Stale Reservoir Readings | **15** | Exceeded 48h freshness window (`STALE`) |
| Currently Spilling Reservoirs | **47** | Verified via Irrigation CSV / spill remarks |
| Unavailable Live Data (`UNAVAILABLE`) | **297** | Plus 21 rows without numeric measurements = **318** excluded from Public Monitoring Registry |
| Historical Seasonal Series | **116 reservoirs** | **8,799** historical data points |

## 3. Tank Inventory Audit (`NSDI / DAD`)
| Metric | Verified Count | Notes |
|---|---:|---|
| Locally Cached Master Tanks | **3,293** | NSDI Layer 11 inventory (`nsdi_minor_tanks_l11`) |
| Tanks with Verified Live Sensors | **0** | Public `GET /api/tanks` returns `0` public monitoring items with honest unavailability notice; never fabricated |

## 4. External Data Sources Status
| Source ID | Agency | Status | Access / Integration Notes |
|---|---|---|---|
| `irrigation_daily_csv` | Department of Irrigation | `OK` | 155 CSV rows mapped to canonical reservoir IDs + spill remark parsing |
| `irrigation_scheme_gis` | Department of Irrigation ArcGIS | `OK` | 648 engineering / scheme GIS metadata records |
| `nsdi_minor_tanks_l11` | NSDI Sri Lanka | `OK` | Inventory metadata only; no water-level telemetry |
| `dmc_official_notices` | Disaster Management Centre | `OK` | 31 flood/spill bulletins (`drrweb.dmc.gov.lk` host returned `ENOTFOUND`) |
| `mahaweli_wms_pdf` | Mahaweli Authority | `OK` (parser fixed) | Daily PDF parser in `adapters/mahaweliAdapter.js` updated with multi-whitespace tolerance |
| RiverNet + Firebase RTDB | Dept. of Irrigation / Firebase | `ACTIVE` | 61 river stations across 16 basins (`stations.json`, `dataService.js`) |
| Open-Meteo API | Open-Meteo (CC BY 4.0) | `ACTIVE` | Live & 24h rainfall/weather (`dataService.js`) |
| NBRO / DMC Landslide Bulletins | NBRO / DMC | `ACTIVE` | Official PDF bulletin parser (`landslideService.js`) |
| `hmis_gov_lk` | HMIS Sri Lanka | `AUTH_REQUIRED` | Requires official agency credentials; adapter documented, not bypassed |
| `agrarian_ntdb` | Dept. of Agrarian Development | `AWAITING_PUBLIC_API` | Awaits public/authorized API access |

## 5. Data Quality & Safety Guarantees
- **Missing Fields Never Shown as Zero**: `reservoirCardEngine.js` and `webDashboardEngine.js` render `"Data Unavailable"` (or `දත්ත නොමැත` / `தரவு கிடைக்கவில்லை`) whenever a measurement is `null`/`undefined`.
- **Dynamic Spillway Gates**: Gate counts and statuses come strictly from verified engineering & remark parses (e.g., 6-gate vs 30-gate structures). Closed gates are computed only when both `totalGates` and `openGates` are verified.
- **Manual Entry Isolation**: Manual overrides entered via `/admin` are stored separately under `manualOverrides`, tagged `MANUALLY_ENTERED` (`verificationStatus: 'MANUAL_ADMIN_ENTRY'`), and logged in the append-only `data/audit_logs.ndjson`.
