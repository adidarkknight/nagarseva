# NagarSeva Component Registry

> Authoritative status registry reconciled against actual codebase inspection on 2026-12-17.
> Status vocabulary: `PENDING` | `IN_PROGRESS` | `COMPLETED` | `PARTIAL` | `BLOCKED` | `NOT_TESTED`

---

## 0. Cross-Cutting P0 Security & Infrastructure Components

| ID | Component | Status | Gap Ref | Primary Files | Blocking / Notes |
|---|---|---|---|---|---|
| **SEC-WS** | WebSocket Auth & Per-Channel Authorization | `PARTIAL` | `GAP-001` | `server/ws.ts`, `server.ts`, `server/routes.ts`, `src/lib/api.ts`, `server/ws.test.ts` | Code & tests written; **NOT_TESTED** at runtime due to missing Node.js & `node_modules`. |
| **SEC-KYC** | Production KYC Separation & Document Lifecycle | `PARTIAL` | `GAP-002` | `server/adapters/kycAdapter.ts`, `server/routes.ts`, `server/f1.test.ts` | Prod mock block, DigiLocker OAuth/callback, encrypted manual doc upload, retention purge & localized rejection SMS implemented; pending runtime test. |
| **SEC-SMS** | Real SMS Delivery, DLT & Status State Machine | `PARTIAL` | `GAP-003` | `server/adapters/telephonySmsAdapter.ts`, `server/locales/smsTemplates.ts`, `server/f1.test.ts` | MSG91/Fast2SMS/Twilio HTTP delivery, `queued->submitted->delivered/failed/unknown`, retries, opt-out & 8-lang templates implemented; pending runtime test. |
| **SEC-HOOK** | IVR & SMS Webhook Signature & Replay Guard | `PARTIAL` | `GAP-004` | `server/routes.ts`, `server/adapters/telephonySmsAdapter.ts`, `server/p0-webhooks-db.test.ts` | HMAC/shared-secret/timestamp/nonce replay guard, DTMF validation, caller-scoped tracking & outbound verify implemented; pending runtime test. |
| **SEC-ENV** | Production Secrets Fail-Fast & Key Rotation | `PARTIAL` | `GAP-005` | `server/config.ts`, `server/crypto.ts`, `server.ts`, `server/f1.test.ts` | Production secret validation & `v1:<kid>` key rotation implemented; pending runtime test. |
| **SEC-DB** | DB Archive Hygiene, Seed Script & Backup/Restore | `PARTIAL` | `GAP-006` | `.gitignore`, `server/db.ts`, `server/seed.ts`, `server/scripts/backup-restore.ts` | `.gitignore` updated, prod auto-seed disabled, standalone seed & checksummed backup/restore added; pending runtime test. |
| **INFRA-JOB** | Durable Scheduled Jobs (11 Jobs + Retries/DLQ) | `PARTIAL` | `GAP-008` | `server/jobs/scheduler.ts`, `server/jobs-features.test.ts` | All 11 idempotent scheduled jobs + DLQ + `/admin/jobs` API/UI implemented; pending runtime test. |
| **INFRA-DEV** | Makefile, Docker Compose & Storage Adapter | `PARTIAL` | `GAP-009`, `GAP-010` | `Makefile`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `server/adapters/storageAdapter.ts` | All DevOps files, CI, `/ready`, cross-platform test runner & media/voice limits implemented; pending runtime test. |

---

## 1. Feature Component Registry (F1–F17)

### F1 — Authentication and Citizen Onboarding (`PARTIAL` — Pending Runtime Test)
- **Dependencies**: `SEC-SMS`, `SEC-KYC`, `SEC-ENV`
- **Subcomponents**:
  - `F1.1` Citizen registration: `PARTIAL` (manual KYC doc upload + consent + username check wired; Gmail OAuth optional/deferred; pending runtime test)
  - `F1.2` Citizen login: `PARTIAL` (`portal: 'citizen'` role isolation + OTP attempt lockout wired; pending runtime test)
  - `F1.3` Worker registration: `PARTIAL` (`departmentId` + `employeeId` required in UI & API, starts `pending_verification`; pending runtime test)
  - `F1.4` Worker login: `PARTIAL` (`portal: 'worker'` role isolation enforced; pending runtime test)
  - `F1.5` Admin/officer login: `PARTIAL` (`portal: 'admin'` role isolation enforced; pending runtime test)
  - `F1.6` OTP and verification: `PARTIAL` (per-phone cooldown, 5-attempt lockout, non-prod dev hint, real SMS adapter wired; pending runtime test)
  - `F1.7` Password recovery: `PARTIAL` (`/auth/password-reset/request` & `/confirm` + UI implemented; pending runtime test)
  - `F1.8` Session management: `PARTIAL` (SQLite `sessions`, `sid` check, logout, logout-all; requires runtime re-test)
  - `F1.9` Refresh-token rotation: `PARTIAL` (`HttpOnly` cookie rotation in `/auth/refresh`; requires runtime re-test)
  - `F1.10` Device-session management: `PARTIAL` (`GET /auth/sessions`, `DELETE /auth/sessions/:id`; requires runtime re-test)
  - `F1.11` KYC consent: `PARTIAL` (enforced on both `/auth/register` and standalone `/kyc/submit` + UI)
  - `F1.12` KYC provider integration: `PARTIAL` (prod mock disabled; DigiLocker OAuth start/callback implemented; live creds needed for live verify)
  - `F1.13` Manual KYC verification: `PARTIAL` (encrypted doc upload, admin viewer, retention purge implemented; pending runtime test)
  - `F1.14` Account approval and rejection: `PARTIAL` (mandatory rejection reason + localized SMS/notification in user's language; pending runtime test)
  - `F1.15` Account suspension and restoration: `COMPLETED` (`/admin/user-state` revokes sessions)
  - `F1.16` Language and profile persistence: `COMPLETED` (`PATCH /users/language`, `PATCH /users/me`, `GET /users/profile/:username`)

### F2 — Admin Dashboard and System Management (`PARTIAL`)
- **Dependencies**: `F1`
- **Subcomponents**:
  - `F2.1` Admin dashboard (`PARTIAL`), `F2.2` User management (`PARTIAL` — no search/filter UI), `F2.3` KYC approval queue (`PARTIAL` — no document preview or reject reason input in UI), `F2.4` Worker management (`PENDING`), `F2.5` Department management (`PENDING`), `F2.6` Ward management (`PENDING`), `F2.7` Category management (`PENDING`), `F2.8` SLA configuration (`PENDING` — only 6 config keys in `app_config`), `F2.9` Tanker fleet management (`PENDING`), `F2.10` News & scheme CMS (`PENDING`), `F2.11` Fake complaint review (`PARTIAL` — API exists, no dedicated queue UI), `F2.12` Appeals management (`PARTIAL` — API exists, no UI panel in `OperationsConsole`), `F2.13` Audit logs (`PARTIAL` — top 40 only), `F2.14` Performance analytics (`PENDING`), `F2.15` WCI analytics (`PARTIAL` — lives in `WaterModule`).

### F3 — Complaint Filing (`PARTIAL`)
- **Dependencies**: `F1`, `INFRA-DEV` (`GAP-010`)
- **Subcomponents**:
  - `F3.1` Complaint form (`COMPLETED`), `F3.2` Category selection (`COMPLETED`), `F3.3` Image uploads (`PARTIAL` — client 5-img + EXIF strip; no server size/MIME limit or S3 storage), `F3.4` Voice recording (`PARTIAL` — no 2-minute max limit enforced), `F3.5` Speech transcription (`PARTIAL`), `F3.6` GPS & map pin (`COMPLETED`), `F3.7` Address search (`PENDING` — manual text input only, no Nominatim search), `F3.8` Ward detection (`COMPLETED` — ray-casting polygon), `F3.9` Offline drafts (`COMPLETED` — `localStorage`), `F3.10` Offline sync (`PARTIAL` — manual button only, no auto-sync on `online` event), `F3.11` Duplicate prevention (`COMPLETED` — `clientRequestKey`), `F3.12` Ticket generation (`COMPLETED` — `NS-<CITY>-<YYMM>-<6>`), `F3.13` Department assignment (`COMPLETED`), `F3.14` SLA initialization (`COMPLETED`), `F3.15` Complaint notifications (`PARTIAL` — SMS mock only).

### F4 — NagarSeva AI Assistant (`PARTIAL`)
- **Dependencies**: `F3`, `F6`, `F9`, `F11`, `F12`, `F16`
- **Subcomponents**:
  - `F4.1`–`F4.6` Chat, 8-lang, voice in/out, describe, categorize (`PARTIAL` — keyword/Gemini fallback; needs full multi-lang prompt tests); `F4.7` Conversational slot collection (`PENDING` — single-turn draft only); `F4.8` Confirmation cards (`COMPLETED`); `F4.9`–`F4.11` Complaint/track/tanker tools (`PARTIAL` — `track_complaint` doesn't check ownership on private fields); `F4.12`–`F4.15` Nearby/helplines/RAG/citations (`PARTIAL` — `kb_chunks` & embeddings missing); `F4.16` Injection defense (`PARTIAL` — 3 regex patterns); `F4.17` Tool audit logs (`PENDING` — no AI tool-call audit log).

### F5 — Eight-Language Localization (`PARTIAL`)
- `F5.1`–`F5.8` 8 JSON files (`228` keys parity) exist (`PARTIAL` — `_reviewed: false`, needs native review & hardcoded-string sweep in components like `CivicUtilitiesView`, `AiAssistantDrawer`, `HomeView`); `F5.9` Backend error localization (`PENDING` — returns raw error codes); `F5.10` SMS/email templates (`PENDING`); `F5.11` IVR audio prompts (`PARTIAL` — text only, no TTS audio cache); `F5.12`–`F5.13` AI lang + `Intl` formatting (`COMPLETED`); `F5.14` QA (`PENDING`).

### F6 — Water Tanker Management (`PARTIAL`)
- **Dependencies**: `F1`, `SEC-WS`, `INFRA-JOB`
- `F6.1`–`F6.7` Order flow (`PARTIAL` — missing `floor_notes` UI input & `GET /water/orders` leaks all fleet/trips to citizens); `F6.8` Payment/subsidy flow (`PENDING`); `F6.9`–`F6.12` Fleet/driver/capacity/trip CRUD (`PARTIAL`); `F6.13`–`F6.14` Smart batching & OSRM (`PARTIAL` — greedy 500m/2h works manually; no adjacent-ward check, no scheduled job, no OSRM routing); `F6.15`–`F6.18` Live tracking, WS, OTP/QR, delivery photo (`PARTIAL` — WS fixed in `GAP-001` pending test; no QR or real camera proof capture on delivery).

### F7 — Water Crisis Index and Agriculture (`PARTIAL`)
- **Dependencies**: `INFRA-JOB`
- `F7.1`–`F7.9` WCI formula (`computeWaterCrisisIndex` exists, but **no nightly job** updates `water_crisis_scores` from live 30d data); `F7.10`–`F7.14` Map/trends/exports (`PARTIAL` — polygon map, ranked list & CSV exist; missing heatmap toggle, historical trend chart, PDF export, state/city filters); `F7.15`–`F7.16` Agri layers (`PARTIAL` — seeded data only).

### F8 — IVR and SMS (`PARTIAL`)
- **Dependencies**: `SEC-SMS`, `SEC-HOOK`
- `F8.1`–`F8.16`: Local DTMF simulator & `sms_logs` exist; **no real Exotel/Twilio/MSG91/Fast2SMS integration, no webhook security (`GAP-004`), no real voice complaint/tanker persistence, no `make ivr-sim`**.

### F9 — SOS and Helplines (`PARTIAL`)
- Offline cache, `tel:` links, location copy, and public stats charts exist; missing official helpline verification audit, city filter, date filter on public stats, and WhatsApp/SMS location share integration.

### F10 — Complaint Feed and +1 Support (`PARTIAL`)
- Feed, category/ward/status/sort filters, one-support-per-user, and priority score formula exist; missing near-me/date filters, supporter notifications on updates, and hourly priority recomputation job (`GAP-008`).

### F11 — Ticket Tracking and Duplicate Detection (`PARTIAL`)
- Timeline, masked worker phone, delay reason, SLA countdown, 100m/bigram duplicate prompt, and officer merge exist; missing multilingual embeddings, configurable lookback window, child status synchronization on master updates, and runtime-verified WS tracking (`GAP-001`).

### F12 — What's Near Me (`PARTIAL`)
- Overpass adapter with 24h tile cache + 9 seeded POIs + Google Maps navigate link exist; missing map/list toggle in UI, genuine `opening_hours` validation, ATM/bus stop chips, and explicit offline fallback badge.

### F13 — Proof-Based Complaint Resolution (`PARTIAL`)
- **Dependencies**: `F3`, `F14`, `INFRA-JOB`
- Server geofence (`<=75m`) + timestamp (`<=20m`) validation + citizen confirm/reopen + worker strike exist; **critical gaps**: `OperationsConsole.tsx` defaults `proofPhoto` to a static banner URL instead of enforcing in-app camera capture (`capture="environment"`), no gallery upload block, no Gemini vision advisory check, **no 72-hour auto-resolution scheduled job** (`unconfirmed_auto_resolved`), no admin sampling audit queue, and no supporter notifications.

### F14 — Smart Assignment and SLA (`PARTIAL`)
- **Dependencies**: `F3`, `INFRA-JOB`
- Category->dept routing, manual reassign, SLA pause reason, and countdown exist; **critical gaps**: worker auto-assign uses `ORDER BY RANDOM()` instead of workload/skill/proximity/zone teams, and **zero scheduled SLA jobs** exist for 50% reminder and 100/150/200% escalations.

### F15 — Weather and AQI (`PARTIAL`)
- Open-Meteo 15m cache + 5-day forecast + fallback exist; missing CPCB AQI cross-check, localized alert banners in 8 languages, and city/ward location selector.

### F16 — Glance: Schemes, Budgets, Taxes and News (`PARTIAL`)
- Seeded schemes/news + hardcoded budget/tax/daily briefing exist; missing Admin CMS CRUD (publish/unpublish/pin), language filter, and AI-generated daily briefing job (`GAP-008`).

### F17 — Gamification (`PARTIAL`)
- **Dependencies**: `F3`, `F10`, `F13`, `INFRA-JOB`
- Points ledger, IST daily streak, badges, citizen/worker leaderboard query, fake-flag `-100` pts + strikes, and appeal workflow exist; missing +1 daily cap, 1/month streak freeze logic, `leaderboard_snapshots` table + monthly archive job, 12-month strike decay job, team points sharing, and admin appeals/fake queue UI.
