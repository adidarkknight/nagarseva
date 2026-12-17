# NagarSeva — How the Backend Works

## 1. Entry Point & Request Lifecycle (`server.ts`)
1. **Startup Security Gate**: Calls `validateProductionSecrets()` (`server/config.ts`). When `NODE_ENV=production` or `ENV=production`, startup aborts immediately if `SECRET_KEY` or `KYC_ENCRYPTION_KEY` is missing, `< 32` characters, or uses a placeholder from `.env.example`.
2. **Database & Migrations**: Calls `getDb()` (`server/db.ts`), opening SQLite (`WAL` mode, foreign keys ON), creating tables, running idempotent `ensureSchemaMigrations()`, seeding default `app_config` policy thresholds, and seeding demo data **only** in non-production (`!isProductionEnv() && AUTO_SEED !== 'false'`).
3. **HTTP + Middleware**:
   - Captures `req.rawBody` during `express.json()` parsing for HMAC webhook verification (`GAP-004`).
   - Attaches security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`).
   - Mounts `/api/v1` router (`server/routes.ts`) with centralized JSON error middleware (`400 invalid_json`, `413 payload_too_large`, `500 internal_error`).
   - Serves Vite middleware in development or built `dist/` SPA assets in production.
4. **Authenticated WebSocket Gateway (`server/ws.ts`)**:
   - Intercepts `/ws/*` upgrades **before** `wss.handleUpgrade`.
   - Authenticates via `Authorization: Bearer <jwt>` or single-use 30s `?ticket=` issued by `POST /api/v1/auth/ws-ticket` (rejecting raw `?token=` in query strings).
   - Enforces per-channel ownership/role authorization (`ticket:<id>`, `tanker:<id>`), sanitizes broadcast payloads per role, revalidates sessions periodically and on logout/revocation (closing expired sockets with `4001`), and logs `ws_*` security events to `audit_logs`.
5. **Durable Background Job Scheduler (`server/jobs/scheduler.ts`)**:
   - Runs 11 idempotent jobs (`wci_nightly`, `sla_escalation`, `citizen_verification_72h`, `tanker_smart_batching`, `priority_recompute`, `leaderboard_snapshot`, `streak_maintenance`, `strike_decay`, `daily_ai_briefing`, `notification_retry`, `data_retention_cleanup`), tracking runs in `job_runs` and failures in `job_dead_letters`.

---

## 2. Authentication & 7-Tier RBAC (`server/authz.ts`, `server/crypto.ts`)
- **Passwords**: Salted `scrypt` + `crypto.timingSafeEqual`.
- **Sessions & Refresh Rotation**:
  - Access JWT (`HS256`, 12h expiry) contains `{ sub, role, username, sid }`.
  - Refresh token (`32`-byte random hex) is SHA-256 hashed in SQLite `sessions` and stored in an `HttpOnly` cookie (`nagarseva_refresh` on `/api/v1/auth`).
  - `optionalAuth` checks BOTH JWT signature/expiry AND that `sessions.revoked === 0` and `expires_at > now`.
- **7 Authorization Levels (`AuthLevel 0..6`)**:
  - `0 PUBLIC`: Read public feed (anonymous `citizen_id` stripped), crisis zones, helplines, glance, weather, public stats.
  - `1 AUTHENTICATED_UNVERIFIED`: `pending_verification` user can read own profile, manage sessions, submit KYC, and export/delete DPDP data, **but cannot file complaints or order tankers (`403 kyc_approval_required`)**.
  - `2 VERIFIED_CITIZEN`: File complaints, +1 support (daily cap `20` pts), order tankers, confirm/reopen own complaints, confirm own tanker OTP, appeal strikes.
  - `3 FIELD_WORKER`: View assigned/dept tasks, upload geofenced (`<= 75m`, `<= 20m` fresh) closure proof only on assigned tickets, advance water tanker GPS.
  - `4 DEPT_OFFICER`: Officer triage queue, reassign workers, pause SLA (with mandatory reason), merge duplicates (with child status sync), run smart tanker batching, flag fake complaints, manage fleet.
  - `5 ADMIN`: Approve/reject KYC (with mandatory rejection reason + localized SMS + encrypted doc viewer), suspend/restore users, decide appeals, manage helplines/CMS/jobs.
  - `6 SUPER_ADMIN`: Assign roles, edit `app_config` live municipal policies, full audit access.

---

## 3. Core Domain Workflows
- **Complaint Filing (`POST /api/v1/complaints`)**:
  1. Validates `<= 5` images (`validateComplaintImages`), `<= 120s` voice note (`validateVoiceNote`), and persists media (`storageAdapter.ts`).
  2. Resolves ward via ray-casting `pointInPolygon` (`server/geo.ts`).
  3. Generates `NS-<CITYCODE>-<YYMM>-<6HEX>` ticket ID and checks `clientRequestKey` for idempotency.
  4. Selects best approved worker in the department by ward match & lowest active workload (`selectBestWorker`).
  5. Sets SLA deadline, computes priority score, awards points, sends localized SMS (`sendSmsAsync`), and broadcasts to `ticket:<id>`.
- **Proof-Based Closure (`POST /operations/worker/proof` -> `POST /operations/citizen/verify`)**:
  - Server enforces `assertWorkerTaskAccess` + `canTransitionComplaint` + `validateClosureProof` (`<= 75m` Haversine, `<= 20m` age).
  - Notifies reporter + supporters and syncs merged children.
  - Citizen confirms (`resolved` + rating + worker early bonus) or rejects (`reopened` + half SLA + senior officer escalation + worker strike).
  - Unconfirmed tickets after `72h` are auto-resolved by `citizen_verification_72h` with `unconfirmed_auto_resolved = 1` for `/admin/unconfirmed-audit`.
- **Water Tanker Smart Batching (`server/geo.ts`, `POST /water/run-batch`)**:
  - Emergency orders dispatch immediately without batching delay.
  - Normal/urgent orders within `500m` and `2h` window are greedily clustered into capacity-fitted `TankerTrip` routes ordered by nearest-neighbor travel, calculating `tripsSaved` and `litresSavedEquivalent`.

---

## 4. External Adapters (`server/adapters/`)
Every external service is isolated behind an adapter with automatic dev fallback and strict production guards:
- `kycAdapter.ts`: DigiLocker/API Setu OAuth + manual AES-256-GCM encrypted document upload + `doc_purge_at` retention (`mock` forbidden in production).
- `telephonySmsAdapter.ts`: MSG91 / Fast2SMS / Twilio async HTTP delivery (`queued -> submitted -> delivered/failed/unknown`), retries, `STOP`/`START` opt-out, 8-lang templates (`server/locales/smsTemplates.ts`), HMAC+timestamp+nonce webhook guard, and caller-scoped IVR DTMF.
- `llmAdapter.ts`: Gemini Interactions API + RAG over `kb_documents`/`schemes` + prompt injection guard + mock fallback.
- `weatherAdapter.ts`: Open-Meteo weather & AQI with 15-min cache + fallback.
- `mapsAdapter.ts`: Overpass OSM nearby civic amenities with 24h tile cache + fallback.
- `storageAdapter.ts`: Local disk / S3-compatible media validation & storage.
