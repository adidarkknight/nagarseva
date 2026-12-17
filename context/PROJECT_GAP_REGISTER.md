# NagarSeva — Project Gap Register & Audit Reconciliation

- **Audit Reconciled On**: 2026-12-17
- **Authoritative Context Read**:
  - `public/assets/aistudio/PROJECT_CONTEXT_b5b65dc6.md` (note: expected at `context/PROJECT_CONTEXT.md` per Section 0, stored at `public/assets/aistudio/PROJECT_CONTEXT_b5b65dc6.md`)
  - `context/PROGRESS.md`
  - `context/logs/001-full-stack-build.md`, `context/logs/002-e2e-and-adapter-audit.md`, `context/logs/003-full-audit-auth-and-polish.md`
  - `context/FINAL_PROJECT_REPORT.md`, `context/SECURITY_REVIEW.md`, `context/FINAL_PERFORMANCE_SECURITY_REPORT.md`, `context/BACKEND_ARCHITECTURE.md`
- **Environment Finding**:
  - Repository currently uses React 19 + Vite 8 + Express 4 + `node:sqlite` (34 tables) + `ws` + Leaflet + Tailwind v4 instead of the original `PROJECT_CONTEXT` target stack (Next.js + FastAPI + PostgreSQL/PostGIS/pgvector + Redis + Celery + S3/MinIO + Makefile + Docker Compose).
  - Dependencies (`node_modules/`) and a local Node.js runtime (`node`/`npm`) are not installed in the current Windows workspace archive; historical test results (`16/16`) cannot be independently re-executed until dependencies and Node.js are available.

---

## 1. Reconciled Task Status (T-001 to T-048)

Previously, `context/PROGRESS.md` grouped `T-001 to T-048` into a single `Completed` row. Based on the independent audit against `PROJECT_CONTEXT` acceptance criteria, tasks are reopened or marked `Partial` where mandatory acceptance criteria, production integrations, scheduled jobs, or infrastructure are incomplete:

| Original Tasks | Reconciled Status | Reason for Reopen / Partial |
|---|---|---|
| T-001 Scaffold | **Partial** | Missing `Makefile`, `docker-compose.yml`, `docs/`, and `context/PROJECT_CONTEXT.md` canonical path; `data/nagarseva.db*` committed/included in archive. |
| T-002 Backend skeleton | **Partial** | Express + `node:sqlite` implemented instead of FastAPI + Alembic + Postgres; missing `/ready` endpoint, structured JSON logger, and production secret startup enforcement. |
| T-003 Frontend skeleton | **Completed (Demo)** | React/Vite `100dvh` no-scroll shell + dark/light themes + PWA present; requires full screen-by-screen skeleton/empty/error/a11y sweep. |
| T-004 i18n framework | **Partial** | 8 frontend JSON files (`228` keys) exist, but `_reviewed: false`, missing backend locale files (`backend/app/core/locales/`), and incomplete SMS/IVR/email translations. |
| T-005 Data model v1 | **Partial** | 34 SQLite tables seeded, but missing PostGIS polygons, pgvector embeddings, `zones`/`teams`/`team_members`/`driver_locations`/`leaderboard_snapshots`/`kb_chunks`, and reversible migrations. |
| T-006 Auth | **Partial** | Session-backed JWT + refresh cookies + scrypt implemented; missing real SMS OTP delivery, Gmail OAuth, password reset/recovery, and production secret requirement. |
| T-007 Signup/login UI | **Partial** | Combined auth panel exists; missing 3 distinct login entry points (Citizen, Worker, Admin/Officer) and verified worker employee/department onboarding flow. |
| T-008 KYC | **Partial** | Masking (`XXXX-XXXX-NNNN`) and AES-256-GCM metadata exist, but `kycAdapter.ts` auto-approves in mock mode when DigiLocker creds are missing and has no production block, no real API Setu HTTP flow, and no auto-purge retention job. |
| T-009 Admin verification | **Partial** | Basic KYC queue + user state + config exist; missing department/ward/category/SLA/fleet/CMS CRUD, rejection notifications in user's language via SMS/email, and analytics drilldowns. |
| T-010 Profiles | **Completed (Demo)** | Public `@username` profile omits phone/email and displays badges, stats, streak, and title. |
| T-011 Complaint model & APIs | **Partial** | Ticket ID `NS-<CITY>-<YYMM>-<6chars>`, ward ray-casting, and SLA deadline work; missing PostGIS Geo-query, persistent cloud media storage, and full private-field isolation checks. |
| T-012 Media & voice | **Partial** | Client canvas EXIF strip + 5-image slice + MediaRecorder exist; missing server-side image/size/MIME validation, 2-minute voice limit enforcement, and S3/MinIO presigned upload adapter. |
| T-013 File-complaint wizard | **Partial** | 4-step wizard + offline drafts in `localStorage` exist; missing automatic background offline-to-online sync, address search autocomplete, and explicit ward selector override. |
| T-014 Feed & priority | **Partial** | Filters, priority formula, and sorting exist; missing hourly scheduled priority recomputation job and near-me radius filter in feed. |
| T-015 +1 & duplicates | **Partial** | +1 support + token-bigram similarity + officer merge exist; missing multilingual embeddings/pgvector search, configurable lookback window, and automatic child-status sync on master updates. |
| T-016 Tracking | **Partial** | Timeline modal exists, but `/ws/ticket/:id` had **zero authentication or per-ticket authorization** (GAP-001) and lacked masked worker proxy call. |
| T-017 Assignment & teams | **Partial** | Random same-dept worker auto-assign and officer reassign exist; missing zone teams, workload/skill/proximity scoring, and department/ward officer scoping. |
| T-018 SLA & escalation | **Partial** | UI countdown and manual `delay_reason` / `sla_paused` exist; **no scheduled background job** performs 50% reminders or 100/150/200% escalations. |
| T-019 Worker app | **Partial** | Worker dashboard and `<=75m`/`<=20m` proof validation exist; `OperationsConsole` defaults to a static image path instead of enforcing real in-app camera capture (`capture="environment"`), and AI before/after vision check is hardcoded string. |
| T-020 Citizen verification & reopen | **Partial** | Confirm/reopen + shorter SLA + worker strike exist; missing **72-hour auto-resolution scheduled job** with `unconfirmed_auto_resolved` flag, admin sampling audit queue, and supporter confirmation fan-out. |
| T-021 Tanker model & fleet | **Partial** | Fleet seeded in SQLite, but no admin CRUD UI/API for adding/editing tankers, maintenance status, or driver user accounts. |
| T-022 Order flow UI | **Partial** | Quantity/purpose/urgency/slot/map pin/saved addresses work; missing floor/flat notes UI field, free/subsidized/paid Razorpay/UPI stub flow, and WT order validation limits. |
| T-023 Smart batching | **Partial** | Manual `POST /water/run-batch` greedy clustering works on 500m/2h; **no scheduled interval job**, no adjacent-ward clustering rule, no OSRM route optimization, and driver trip view is stubbed. |
| T-024 Tanker tracking | **Partial** | `/ws/tanker/:id` had **zero authentication or order ownership checks** (GAP-001); missing dedicated driver app view, QR delivery confirmation, and geotagged delivery photo capture. |
| T-025 Crisis index (WCI) | **Partial** | `water_crisis_scores` seeded and CSV export works; **no nightly WCI computation job**, no WCI trend history table, no heatmap layer toggle, and no PDF export. |
| T-026 Agri layers | **Partial** | Seeded `agri_layers` overlay exists; missing live ISRIC SoilGrids / India-WRIS / CGWB ingestion and explicit disclaimer/methodology metadata. |
| T-027 to T-031 AI & Voice | **Partial** | Gemini adapter + mock fallback + injection regex exist; missing explicit tool-call audit logging, real Bhashini STT/TTS/NMT adapter, true RAG vector chunking (`kb_chunks`), and conversational multi-turn slot filling for missing fields. |
| T-032 to T-034 IVR & SMS | **Partial** | Local DTMF simulator and `sms_logs` DB insert exist; **no real MSG91/Fast2SMS HTTP delivery**, **no Exotel/Twilio webhook signature/timestamp/replay verification**, no DLT template validation, no SMS opt-out, and no `make ivr-sim`. |
| T-035 to T-038 Civic utilities | **Partial** | Helplines, Overpass cache, Open-Meteo, Glance, and public stats work in demo mode; missing CPCB AQI cross-check, admin CMS CRUD for schemes/news/budgets/taxes, daily AI city briefing cron, and helpline verification audit. |
| T-039 to T-043 Gamification | **Partial** | Points ledger, streaks, strikes, appeals, and leaderboard work on-demand; missing monthly leaderboard snapshot job, 1-per-month streak freeze enforcement, +1 daily points cap, 12-month strike decay job, team points sharing, and worker monthly leaderboard UI. |
| T-044 to T-048 Hardening & QA | **Partial** | Basic security headers, RBAC, and Playwright smoke suite exist; missing production secrets fail-fast, DB exclusion from Git/ZIP, backup/restore runbook, load/perf benchmarks, axe/Lighthouse audits, and 70% coverage measurement. |

---

## 2. Priority 0 — Critical Security & Architecture Gap Register

### GAP-001: Unauthenticated & Unauthorized WebSocket Subscriptions
- **Original Feature ID**: F6 (Tanker Tracking), F11 (Ticket Tracking), Section 11 (Security)
- **Exact Missing Functionality**:
  - `server.ts` accepts any `/ws/ticket/:id` or `/ws/tanker/:id` (or unknown `/ws/*` falling back to `'global'`) upgrade without verifying user identity, JWT/session validity, ticket ownership, tanker order ownership, or worker/officer assignment.
  - Active WebSocket connections are never terminated when a user's session is revoked/expired or their account is suspended/deactivated.
  - Broadcast payloads are not filtered/scoped by subscriber role (risk of leaking PII/OTPs/internal fields).
  - No security audit logs for WebSocket auth/authz denials or session terminations.
- **Existing Implementation**: `server.ts` lines 29–60 (`wss` + `channelSubs` Map), `src/lib/api.ts` lines 245–264 (`connectChannelWebSocket`), `src/components/ComplaintsView.tsx` line 120, `src/components/WaterModule.tsx` line 157.
- **Files Involved**: `server.ts`, `server/ws.ts` (new), `server/routes.ts`, `server/authz.ts`, `src/lib/api.ts`, `src/components/ComplaintsView.tsx`, `src/components/WaterModule.tsx`, `server/ws.test.ts` (new).
- **Security Risk**: **Critical (IDOR / Broken Access Control)**. Any anonymous user or malicious user who guesses/observes a ticket ID or tanker order ID can subscribe to private live updates, driver coordinates, and status events.
- **Dependencies**: `server/crypto.ts` (`verifyJwt`), `server/db.ts` (`sessions`, `users`, `complaints`, `tanker_orders`, `tanker_trips`, `tankers`, `audit_logs`).
- **Acceptance Criteria**:
  1. Unauthenticated upgrade requests are rejected at HTTP upgrade (`401`) before establishing WebSocket connection.
  2. Expired JWTs, revoked `sessions`, and `suspended`/`deactivated`/`rejected` users are rejected (`401`/`403`).
  3. Citizens can only subscribe to their own tickets (`citizen_id === user.id`) and own tanker orders (`citizen_id === user.id`).
  4. Workers can only subscribe to tickets assigned to them (`assigned_worker_id === user.id`) or water tanker orders in their authorized water operations scope (`department_id === 'dept-water'`).
  5. Dept officers can only subscribe to tickets in their assigned scope (`assigned_officer_id`, `department_id`, or `ward_id`) and water orders in their scope.
  6. Admins/Super Admins (approved) have oversight access; unknown channels/non-existent IDs are rejected.
  7. Broadcast payloads are sanitized per role (no unmasked phone/OTP/internal PII to unauthorized viewers).
  8. Active WS connections are terminated (`4001`) when session is revoked/expired or user restricted, and all listeners/maps are cleaned up on close.
  9. Security events (`ws_auth_denied`, `ws_authz_denied`, `ws_connected`, `ws_session_terminated`) are written to `audit_logs`.
- **Test Plan**: `server/ws.test.ts` covering anonymous, wrong citizen, expired token, revoked session, suspended user, unassigned worker, cross-dept worker/officer, non-existent ID, legitimate citizen/worker/officer/admin, payload sanitization, close cleanup, and session-revocation termination.
- **Status**: `Partial` (Implementation & `server/ws.test.ts` completed; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

### GAP-002: Mock KYC Leakage & Missing Real DigiLocker / Manual Document Lifecycle
- **Original Feature ID**: F1 (Onboarding), F2 (Admin Verification), Section 11 (DPDP & Aadhaar Compliance)
- **Exact Missing Functionality**:
  - `resolveKycProvider` silently falls back to `digilocker_mock` and auto-approves KYC (`status: 'approved'`) even when `ENV=production` or `NODE_ENV=production`.
  - No real DigiLocker / API Setu OAuth + token exchange + response verification adapter.
  - Manual document uploads (`documentDataUrl`) are only noted as a boolean (`hasUploadedDoc`) in `encryptedMeta`, not securely persisted encrypted-at-rest for admin review with retention auto-purge (`doc_purge_at`).
  - Admin rejection notification is stored as a DB key without localized SMS/email dispatch in the user's preferred language.
  - No `POST /users/dpdp/delete` full erasure/anonymization audit for uploaded KYC docs and retention policy enforcement.
- **Existing Implementation**: `server/adapters/kycAdapter.ts`, `server/routes.ts` (`/auth/register`, `/kyc/submit`, `/admin/kyc-decide`, `/users/dpdp/delete`).
- **Files Involved**: `server/adapters/kycAdapter.ts`, `server/config.ts`, `server/routes.ts`, `server/db.ts`, `src/components/OperationsConsole.tsx`.
- **Security Risk**: **Critical**. Unverified accounts can obtain automatic `approved` civic status in production via mock fallback.
- **Dependencies**: External DigiLocker/API Setu credentials for live mode; `GAP-005` for mandatory `KYC_ENCRYPTION_KEY`.
- **Acceptance Criteria**:
  1. `NODE_ENV=production` / `ENV=production` strictly forbids `digilocker_mock` auto-approval (fails startup or forces `manual_admin_review` `pending` state unless valid DigiLocker credentials and verified API Setu callback are present).
  2. Full Aadhaar numbers are never logged, persisted, or returned; only `XXXX-XXXX-NNNN`, `last4`, and `provider_ref`.
  3. Manual document uploads encrypted at rest with AES-256-GCM, restricted to Level 5+ admins during review, and auto-purged after `decision + N days`.
  4. Approve/reject notifications sent in user's `preferred_lang` (including `hi`/`en` + all 8 languages).
  5. Delete-my-data purges KYC blobs and revokes all sessions.
- **Test Plan**: Unit & integration tests verifying production mode rejects mock auto-approval, Aadhaar regex guard, encrypted manual doc round-trip + admin review + purge, and pending user filing block.
- **Status**: `Partial` (`GAP-002` implementation & `server/f1.test.ts` completed; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

### GAP-003: Non-Functional SMS Delivery & Missing Provider/DLT Lifecycle
- **Original Feature ID**: F1 (OTP), F8 (IVR & SMS)
- **Exact Missing Functionality**:
  - `sendSmsWithAdapter` only inserts a row into `sms_logs` with `status = 'dispatched_msg91'` without making an actual HTTP request to MSG91/Fast2SMS/Twilio.
  - Missing status state machine (`queued -> submitted -> delivered | failed | unknown`), retry/backoff on transient errors, delivery receipt webhook, OTP rate limiting per phone, DLT template validation, opt-out list (`sms_opt_outs`), and 8-language SMS templates.
- **Existing Implementation**: `server/adapters/telephonySmsAdapter.ts` lines 49–66, `server/routes.ts` (`/auth/otp/request`, `/sms/inbound`).
- **Files Involved**: `server/adapters/telephonySmsAdapter.ts`, `server/db.ts`, `server/routes.ts`, `server/locales/`.
- **Security Risk**: **High**. Silent false-positive SMS delivery status and lack of per-phone OTP abuse/opt-out controls.
- **Dependencies**: External MSG91 / Fast2SMS DLT credentials for live verification; `GAP-008` for async retry queue.
- **Acceptance Criteria**: Real HTTP adapter implementation for MSG91/Fast2SMS (mocked via `fetch` in unit tests), truthful `queued -> submitted -> delivered/failed/unknown` transitions, OTP expiry & per-phone rate limit, DLT template IDs, opt-out enforcement (`STOP`), and 8-language template rendering.
- **Test Plan**: Mocked HTTP provider tests (200, 4xx, 5xx, timeout), status transition tests, opt-out suppression test, and 8-language SMS template verification.
- **Status**: `Partial` (`GAP-003` implementation & `server/f1.test.ts` completed; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

### GAP-004: Unauthenticated Public IVR & Inbound SMS Webhooks
- **Original Feature ID**: F8 (IVR & SMS)
- **Exact Missing Functionality**:
  - `POST /api/v1/ivr/dtmf` and `POST /api/v1/sms/inbound` are completely public without provider signature verification (Exotel/Twilio HMAC), shared secret validation, timestamp freshness checks, or replay-attack protection.
  - `ivr/dtmf` case `'3'` queries the latest complaint globally instead of scoping by caller `phone`, exposing other citizens' ticket IDs and statuses!
  - `ivr/dtmf` case `'2'` and `'4'` generate mock ticket/order IDs without creating real `complaints` / `tanker_orders` records or validating DTMF inputs.
- **Existing Implementation**: `server/routes.ts` lines 1864–1945, `server/adapters/telephonySmsAdapter.ts` lines 111–215.
- **Files Involved**: `server/routes.ts`, `server/adapters/telephonySmsAdapter.ts`, `server/config.ts`.
- **Security Risk**: **Critical (Spoofing & Information Disclosure)**. Attackers can forge inbound IVR/SMS webhooks and read latest complaint status via DTMF `'3'`.
- **Dependencies**: `GAP-003`, `GAP-005`.
- **Acceptance Criteria**: Provider signature + shared-secret + timestamp + nonce replay check on public webhooks (with dev simulator clearly gated behind auth or non-production flag), caller-phone scoping on DTMF track, valid DTMF validation, and real ticket/order creation.
- **Test Plan**: Negative tests for missing/bad signature, stale timestamp, replayed nonce, cross-caller ticket lookup; positive simulator & signed webhook tests.
- **Status**: `Partial` (`GAP-004` implementation & `server/p0-webhooks-db.test.ts` completed; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

### GAP-005: Ephemeral Random Secrets Fallback in Production
- **Original Feature ID**: Section 10 & 11 (Secrets & Compliance)
- **Exact Missing Functionality**:
  - `server/config.ts` lines 18–29 generate `EPHEMERAL_SECRET_KEY` and `EPHEMERAL_KYC_KEY` on process start even when `NODE_ENV=production` or `ENV=production`, invalidating all JWTs and breaking AES-256-GCM decryption of existing KYC records across restarts.
  - No key rotation strategy or startup fail-fast validation.
- **Existing Implementation**: `server/config.ts` lines 18–29, `server/crypto.ts`.
- **Files Involved**: `server/config.ts`, `server/crypto.ts`, `server.ts`, `.env.example`.
- **Security Risk**: **Critical (Data Loss & Session Invalidation)**.
- **Dependencies**: None.
- **Acceptance Criteria**: Production startup fails immediately if `SECRET_KEY` or `KYC_ENCRYPTION_KEY` is missing, shorter than 32 chars, or matches `.env.example` placeholders; key-ID (`kid`) rotation support for `decryptPii` and tests.
- **Test Plan**: Startup validation unit test in production vs development mode; encryption/decryption + key rotation round-trip test.
- **Status**: `Partial` (`GAP-005` implementation & `server/f1.test.ts` completed; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

### GAP-006: SQLite Database & WAL Files Included in Repository / Archive
- **Original Feature ID**: Section 11 & 13 (Data Protection & Demo Hygiene)
- **Exact Missing Functionality**:
  - `data/nagarseva.db` and `data/nagarseva.db-wal` are present in the workspace archive and not excluded in `.gitignore`.
  - No standalone `seed` script separated from runtime app boot (`getDb()` auto-seeds empty DBs even in production).
  - No documented/tested backup & restore procedure.
- **Existing Implementation**: `.gitignore` (missing `data/*.db*`), `data/nagarseva.db`, `data/nagarseva.db-wal`, `server/db.ts`.
- **Files Involved**: `.gitignore`, `server/db.ts`, `server/seed.ts` (new), `docs/backup-restore.md` (new).
- **Security Risk**: **High**. Risk of leaking runtime database snapshots or auto-seeding demo admin accounts with known password `NagarSeva@2026` in production.
- **Dependencies**: `GAP-007`.
- **Acceptance Criteria**: `.gitignore` excludes `data/*.db*`; synthetic data verified; auto-seeding disabled in production; dedicated `seed` script + backup/restore verification script/test.
- **Test Plan**: Backup & restore integrity test; production mode non-seeding check.
- **Status**: `Partial` (`GAP-006` implementation, `server/seed.ts`, `server/scripts/backup-restore.ts` & `server/p0-webhooks-db.test.ts` completed; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

### GAP-007: Architecture Reconciliation & Endpoint Access-Control Hardening
- **Original Feature ID**: Section 3, 4, 7, 11 (Architecture & Isolation)
- **Exact Missing Functionality**:
  - Formal Architecture Decision Record needed choosing between:
    - **Option A**: Formally adopt React + Express + hardened DB/jobs/storage and reconcile `PROJECT_CONTEXT.md` / `BACKEND_ARCHITECTURE.md` / `Makefile` / `docker-compose.yml`.
    - **Option B**: Migrate to FastAPI + PostgreSQL 16 + PostGIS + pgvector + Redis + Celery + S3/MinIO.
  - Endpoint isolation gaps found during audit:
    - `GET /complaints` and `GET /complaints/:id` expose `citizen_id` and `lat/lng` even when `is_anonymous = 1` or to unauthenticated callers; `GET /complaints/:id` lacks visibility checks for `fake_rejected` / `merged` / private internal fields.
    - `GET /water/orders` returns all `tankers` (with `driver_name` and live GPS) and all `tanker_trips` to any authenticated citizen (`lines 1559–1568`), leaking other citizens' trip schedules/tanker positions.
- **Existing Implementation**: `server/routes.ts`, `context/BACKEND_ARCHITECTURE.md`.
- **Files Involved**: `context/ARCHITECTURE_DECISION.md` (new), `server/routes.ts`, `server/authz.ts`.
- **Security Risk**: **High (Privacy / IDOR)**.
- **Dependencies**: User/Stakeholder confirmation on Option A vs Option B.
- **Acceptance Criteria**: Signed-off ADR; private fields, anonymous `citizen_id`, and non-owned tanker trips/fleet filtered strictly by role/ownership.
- **Test Plan**: Integration tests for anonymous complaint masking, citizen `GET /water/orders` trip isolation, and officer department/ward isolation.
- **Status**: `Partial` (`GAP-007` ADR-001 signed off & endpoint isolation implemented + `server/p0-webhooks-db.test.ts`; runtime verification blocked until Node.js v22+ and `node_modules` are installed).

---

## 3. Infrastructure & Background Jobs Gaps (GAP-008 to GAP-010)

| Gap ID | Feature | Missing Functionality | Existing Implementation | Files Involved | Risk | Status |
|---|---|---|---|---|---|---|
| **GAP-008** | Sec 6/13/14 (Jobs) | Zero scheduled background jobs exist for: nightly WCI, SLA 50/100/150/200% escalations, 72h citizen auto-verification (`unconfirmed_auto_resolved`), periodic tanker batching, hourly priority recompute, month-end leaderboard snapshots, daily streak/freeze reset, 12-month strike decay, daily AI city briefing, notification retries, and KYC document purge. | Computed only on seed or manual API click (`run-batch`, `streak-checkin`). | `server/jobs/` (new), `server/db.ts`, `server.ts` | High | `Partial` |
| **GAP-009** | Sec 4 (DevOps) | Missing `Makefile` (`setup, infra, backend, frontend, worker, dev, migrate, seed, test, lint, build, clean`), `docker-compose.yml`, `/ready` probe, and Windows-compatible `package.json` test scripts (`rm -f` fails on Windows PowerShell). | `package.json` has POSIX-only `test` script; no `Makefile` or `docker-compose.yml`. | `Makefile`, `docker-compose.yml`, `package.json`, `server/routes.ts` | Medium | `Partial` |
| **GAP-010** | F3, F13, Sec 3 | Media & KYC documents stored as base64 data URLs inside SQLite rows (`complaint_media`, `proofs`); no `StorageProvider` adapter (S3/MinIO/R2/local encrypted disk), no server-side 5-image/MIME/size check, no 2-minute voice limit validation. | Client-side slice(0,5) and canvas compression in `FileComplaintWizard.tsx`. | `server/adapters/storageAdapter.ts` (new), `server/routes.ts`, `src/components/FileComplaintWizard.tsx` | Medium | `Partial` |

---

## 4. Feature-Wise Functional Gaps (F1–F17)

| Gap ID | Feature | Missing Functionality | Existing Implementation | Files Involved | Status |
|---|---|---|---|---|---|
| **GAP-011** | **F1 Auth & Onboarding** | Separate 3 login portals (Citizen, Worker, Admin/Officer), Gmail OAuth option, password reset/recovery, worker department/employee verification UX, explicit KYC consent UI step on manual KYC submit. | Single combined login/register modal in `ProfileAndGamificationView.tsx` + demo quick-switch. | `src/components/ProfileAndGamificationView.tsx`, `server/routes.ts` | `Open` |
| **GAP-012** | **F2 Admin Dashboard** | Department, ward, category, SLA, tanker fleet, and Glance CMS (schemes/news/helplines) CRUD; search/filter users; fake complaint review queue UI; worker performance, SLA breach, and ward analytics dashboards. | `OperationsConsole.tsx` only shows KYC queue, user state toggle, role assign, audit log, and 6 config keys. | `src/components/OperationsConsole.tsx`, `server/routes.ts` | `Open` |
| **GAP-013** | **F3 Complaint Filing** | Server-side 5-image/2-min voice validation, address search autocomplete, manual ward picker override, automatic offline-to-online sync on reconnect, and cloud/persistent storage. | 4-step wizard + `localStorage` draft save/manual load. | `src/components/FileComplaintWizard.tsx`, `server/routes.ts` | `Open` |
| **GAP-014** | **F4 AI Assistant** | Multi-turn conversational slot collection, true RAG chunking/embeddings, tool-call audit log table, complaint submission confirmation card persisted cleanly for all templates, and real nearby/scheme tool execution in Gemini + mock modes. | `llmAdapter.ts` has basic keyword intent + top-level `kb_documents` bigram search. | `server/adapters/llmAdapter.ts`, `src/components/AiAssistantDrawer.tsx`, `server/db.ts` | `Open` |
| **GAP-015** | **F5 8-Language System** | Native-speaker review (`_reviewed` flag still unverified), backend locale JSON files (`server/locales/`), localized SMS/email/IVR audio prompts, audit for remaining hardcoded English strings in components (e.g., `CivicUtilitiesView` initial IVR prompt, `WaterModule` slot strings). | 8 frontend JSONs (`228` keys parity) + `Intl` formatters. | `src/i18n/messages/*.json`, `server/adapters/telephonySmsAdapter.ts`, `src/components/*.tsx` | `Open` |
| **GAP-016** | **F6 Water Tanker** | Floor/flat notes input in UI, payment mode (free/subsidized/paid stub), fleet maintenance & assignment UI, adjacent-ward clustering + OSRM routing, dedicated driver app UI, QR delivery confirmation, and geotagged delivery photo upload. | Order form, manual greedy 500m/2h batching, simulated `driver-step`, 4-digit OTP confirm. | `src/components/WaterModule.tsx`, `server/geo.ts`, `server/routes.ts` | `Open` |
| **GAP-017** | **F7 WCI & Agri** | Nightly WCI recalculation from live 30d complaints/tanker demand, historical WCI trend table/chart, Leaflet heatmap layer toggle, PDF export, live SoilGrids/CGWB/India-WRIS data sync, state/city filter persistence. | Static seeded `water_crisis_scores` + `agri_layers`, polygon map, CSV export. | `src/components/WaterModule.tsx`, `server/routes.ts`, `server/db.ts` | `Open` |
| **GAP-018** | **F8 IVR & SMS** | Real Exotel/Twilio webhook handler + TwiML/XML responses, pre-generated 8-language TTS audio prompts, voice transcription -> AI categorize -> DTMF confirm -> real ticket/order DB creation, outbound closure verification call trigger, `make ivr-sim`. | Local `POST /ivr/dtmf` & `POST /sms/inbound` simulator. | `server/adapters/telephonySmsAdapter.ts`, `server/routes.ts` | `Open` |
| **GAP-019** | **F9 SOS & Helplines** | Official verification of all emergency numbers, city-specific helpline filtering, live location share SMS/WhatsApp payload generation, offline Service Worker / localStorage helpline cache, public dashboard date-range filter. | Seeded 11 helplines, `tel:` links, public stats totals/charts. | `src/components/SosDrawer.tsx`, `src/components/CivicUtilitiesView.tsx`, `server/routes.ts` | `Open` |
| **GAP-020** | **F10 Feed & +1** | Near-me distance filter, date-range filter, supporter update notifications on status change, hourly priority recompute job, anti-spam duplicate support protection. | Category/ward/status/sort filters + one-tap +1 support. | `src/components/ComplaintsView.tsx`, `server/routes.ts` | `Open` |
| **GAP-021** | **F11 Tracking & Duplicates** | Multilingual embedding similarity (vs bigram text), configurable duplicate lookback days, child complaint status sync when master complaint updates, proxy/masked call flow for worker contact. | Ticket timeline modal, bigram duplicate check, officer merge endpoint. | `src/components/ComplaintsView.tsx`, `server/routes.ts`, `server/geo.ts` | `Open` |
| **GAP-022** | **F12 What's Near Me** | Map/list view toggle parity, genuine OSM `opening_hours` parsing (not defaulting unknown to `'Open'`), offline fallback cache indicator in UI, ATM & bus stop filters. | Overpass adapter with 24h in-memory cache + 9 seeded POIs. | `server/adapters/mapsAdapter.ts`, `src/components/CivicUtilitiesView.tsx` | `Open` |
| **GAP-023** | **F13 Proof-Based Closure** | Real in-app camera capture UI (`getUserMedia` / `capture="environment"`, disallowing gallery/static default URL), device metadata & EXIF timestamp check, optional Gemini vision before/after check, supporter confirmation notifications, 72h auto-resolve job + admin sampling audit queue. | Geofence (`<=75m`) + timestamp (`<=20m`) validation in `validateClosureProof`; `OperationsConsole` uses hardcoded static banner URL. | `src/components/OperationsConsole.tsx`, `server/routes.ts`, `server/adapters/llmAdapter.ts` | `Open` |
| **GAP-024** | **F14 Smart Assignment & SLA** | Workload, availability, skill tags, proximity, and zone team selection (instead of `ORDER BY RANDOM()`), automated 50/100/150/200% SLA escalation job + notifications, SLA pause elapsed-time adjustment. | Random same-dept worker pick + manual reassign/pause. | `server/routes.ts`, `server/jobs/` | `Open` |
| **GAP-025** | **F15 Weather & AQI** | CPCB AQI cross-check adapter, localized alert/health advice banners in all 8 languages, city/ward selector for weather widget. | Open-Meteo adapter with 15m cache + fallback. | `server/adapters/weatherAdapter.ts`, `src/components/HomeView.tsx` | `Open` |
| **GAP-026** | **F16 Glance CMS** | Admin CMS endpoints & UI for schemes/news/budgets/taxes (publish/unpublish/pin), language filter, daily AI briefing scheduled generator with source citations. | Read-only seeded `schemes` & `news_items` + hardcoded budget/tax/briefing strings in `routes.ts`. | `server/routes.ts`, `src/components/CivicUtilitiesView.tsx`, `src/components/OperationsConsole.tsx` | `Open` |
| **GAP-027** | **F17 Gamification** | +1 daily point cap enforcement, monthly 1-freeze streak logic, `leaderboard_snapshots` table + month-end archive job, 12-month strike decay job, team points sharing, worker monthly leaderboard UI, duplicate-spam penalty. | Points ledger, IST streak check-in, strikes/appeals, live citizen/worker leaderboard query. | `server/routes.ts`, `server/db.ts`, `src/components/ProfileAndGamificationView.tsx` | `Open` |
