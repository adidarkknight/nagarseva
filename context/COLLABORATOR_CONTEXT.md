# NagarSeva Collaborator Context & Handoff Guide (Post Phase 3 Review)

> **Current status as of 2026-12-17**: **Phases 0, 1, 2, and 3 (`T-001` through `T-020`, including `T-005a`, `Phase 1 Review`, `Phase 2 Review`, and `Phase 3 Review`) are 100% completed, audited, and verified.** Commit `b8677f1` pushed cleanly to `origin/main` with all **3 GitHub Actions CI checks (`i18n-parity`, `backend`, `frontend`) passing**.
> **Next task to execute**: **`T-021: Tanker data model, fleet and admin`** (starting **Phase 4: Water USP**).

---

## 1. Source-of-Truth Files to Read First

1. [`context/PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — full architecture, tech stack, UI/UX rules (`100dvh` no-scroll `AppShell`), features `F1`–`F17`, execution plan (`T-001`–`T-048`), and Section 15 logging protocol.
2. [`context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`](ADDENDUM_01_CITIES_AND_TELEPHONY.md) — overrides `PROJECT_CONTEXT.md` wherever they conflict (4 seeded cities: `IND`, `BPL`, `MUM`, `DEL`; synthetic ward boundaries & `Demo data` badges; placeholder telephony `1800-XXX-XXXX`; tasks `T-005a` & `T-034a`).
3. [`context/PROGRESS.md`](PROGRESS.md) — live status table of all completed tasks (`24` milestones/reviews completed so far).
4. [`context/logs/`](logs/) — full task logs (`001-scaffold.md` through `020-citizen-verification-and-reopen.md`, `review-phase-1.md`, `review-phase-2.md`, `review-phase-3.md`).
5. [`docs/DEMO_ACCOUNTS.md`](../docs/DEMO_ACCOUNTS.md) — 45 seeded demo users across all 4 cities and roles (Demo OTP: `123456`, Demo Password: `Demo@1234`).

---

## 2. Work Completed vs Remaining

### Completed (Phases 0–3: `T-001` through `T-020` + 3 Phase Reviews)
- **Phase 0 — Foundation (100% done, `T-001`–`T-004`)**:
  - Monorepo scaffold, Docker-free `Makefile` (`make infra` checks Postgres+PostGIS+pgvector, Redis, optional storage), `.gitignore`, `.env.example`, `backend/scripts/check_infra.py`.
  - FastAPI skeleton with async SQLAlchemy 2, Alembic, `structlog` JSON logging, `/api/v1/health` & `/api/v1/ready`.
  - Next.js 14 App Router, Tailwind civic theme + shadcn primitives, strict `100dvh` no-page-level-scroll `AppShell` (desktop left sidebar + right panel, mobile 5-tab bar), floating SOS & AI Help sheets, offline banner, PWA manifest/SW.
  - Full 8-language `next-intl` routing (`/{locale}/...` for `en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`), Noto Sans Indic fonts, `LanguageSwitcher` persisted in profile + localStorage + cookie, backend `LanguageContext` + `Content-Language`, CI parity check (`scripts/check_i18n.py`: **`686` frontend keys** / **`66` backend keys** per locale, `_reviewed: false` on non-English files).
- **Phase 1 — Identity & Governance (100% done, `T-005`, `T-005a`, `T-006`–`T-010`, `Phase 1 Review`)**:
  - Multi-city schema (`cities`, `zones`, `wards` PostGIS, `departments`, `categories`, `subcategories`, `roles`, `users`, `user_profiles`, `otp_codes`, `sessions`, `app_config`, `kyc_records`, `audit_logs`, `notifications`) + 4-city seed (`IND`, `BPL`, `MUM`, `DEL`, 36 synthetic wards, 11 categories, 45 demo accounts).
  - `X-City` middleware + `/api/v1/cities` (`/current`, `/resolve` 60 km GPS) + `CitySelector` + `Demo data` badge.
  - `SmsProvider` adapter, Argon2 + JWT access/refresh rotation, Redis OTP rate limit, onboarding wizard (`/[locale]/auth`), Fernet KYC encryption + strict Aadhaar last-4 enforcement (`422` + ORM guard), DPDP export/delete & `/[locale]/privacy`, Admin console (`/[locale]/admin`), public zero-PII `/[locale]/u/[username]` profiles, `/[locale]/profile`.
- **Phase 2 — Complaints Core (100% done, `T-011`–`T-016`, `Phase 2 Review`)**:
  - Complaints schema (`complaints` PostGIS GiST + pgvector HNSW + idempotency, `complaint_media`, `complaint_events`, `complaint_links`, `complaint_supports`), `NS-<CITY>-<YYMM>-<6 chars>` tickets, `ST_Contains` ward & SLA routing, anonymous redaction & staff internal notes.
  - Two-bucket `StorageProvider` (`nagarseva-media` public EXIF-stripped, `nagarseva-private` HMAC signed URLs), max 5 images, Canvas compression, 2-min `VoiceRecorder`.
  - 5-step wizard at `/[locale]/file` with Leaflet/OSM picker + IndexedDB/`localStorage` offline drafts; `/[locale]/complaints` feed with config-driven priority engine, PostGIS `ST_DWithin` "Near me", sorting, `+1` support toggle, 100 m + 384-d `EmbeddingProvider` duplicate prompt & merge modal; `/[locale]/complaints/[id]` live tracking + `/ws/ticket/{id}` WebSockets.
- **Phase 3 — Operations & SLA (100% done, `T-017`–`T-020`, `Phase 3 Review`)**:
  - `worker_profiles`, `teams`, `team_members`, `assignments`, `escalations`, `proofs` (PostGIS GIST), `verifications`, `ratings` (migrations `76d82b003782`, `bfa66ea325dd`, `26d6a17e3ba6`, `110e58fd415a`).
  - Smart worker routing & scoring (`services/routing.py`), Officer Dispatch Console (`/[locale]/operations`), Worker field console (`/[locale]/worker`) with shift toggle & 1s live SLA countdowns.
  - Celery Beat SLA 50/100/150/200% escalation ladder (`services/sla.py`) + pause/resume with public approved reasons + 15-min `auto-resolve-unconfirmed` sweep (`72h` rule).
  - Camera-only `<= 75 m` / `<= 30 min` closure proof validation (`services/proofs.py` + `CameraProofSheet`), citizen `"Is it fixed?"` confirm/reopen (shortened SLA `max(4, min(12, sla//2))` + senior officer routing + worker strike), 1–5 star ratings + localized feedback tags, and admin `Unconfirmed Audit` filter (`?unconfirmed_only=true`).

### Remaining Work (`T-021` through `T-048`, including `T-034a`)
Recommended cadence: execute tasks sequentially, run a **Phase Review** after each phase (`Phase 4 Review`, `Phase 5 Review`, etc.).

1. **Phase 4 — Water USP (`T-021`–`T-026`)**:
   - **`T-021` Tanker data model, fleet and admin** *(NEXT TASK)*: `tankers`, `tanker_orders`, `tanker_trips`, `trip_stops`, `driver_locations`, `water_crisis_scores`, `agri_layers` + migrations + city-scoped tanker fleet CRUD/admin & seeded tankers (`IND`, `BPL`, `MUM`, `DEL`).
   - **`T-022` Order flow UI**: `/[locale]/water` citizen tanker ordering UI, profile prefill, saved addresses, Leaflet map pin & ward validation, confirm & track link.
   - **`T-023` Smart batching engine**: spatial-temporal clustering (`500 m`, `2h` window), vehicle capacity matching, nearest-neighbour stop order + OSRM/distance calculation, trip generation notifications, `litres_saved` & `trips_saved` metrics + synthetic batching unit tests.
   - **`T-024` Tracking**: driver trip view, live GPS updates over WebSocket (`/ws/tanker/{order_id}`), OTP delivery confirmation proof & rating.
   - **`T-025` Crisis index**: nightly Celery Beat Water Crisis Index (`WCI`) scoring job, ward heatmap/choropleth, ranked crisis list, historical trend charts, CSV/PDF government report export.
   - **`T-026` Agri layers**: soil moisture, rainfall deficit, and groundwater depth map layers with source attribution & verified dates.
2. **Phase 5 — AI & Voice (`T-027`–`T-031`)**:
   - **`T-027`** `LLM_PROVIDER` (`gemini`/`groq`/`mock`) tool-calling agent core in floating AI Help sheet with prompt-injection guardrails & quick-template chips.
   - **`T-028`** Describe & file via AI (structured draft card -> confirm before submit + copy/paste flow).
   - **`T-029`** `STT_PROVIDER` (`gemini`/`webspeech`/`sarvam`/`bhashini`/`mock`), `TTS_PROVIDER` (`webspeech`/`sarvam`/`bhashini`/`mock`), `TRANSLATE_PROVIDER` adapters with fallback chains + voice notes transcription & voice filing.
   - **`T-030`** RAG knowledge base (`kb_documents`, `kb_chunks` pgvector HNSW) with ingestion script, grounded citations, and `last_verified_at`.
   - **`T-031`** Conversational AI tanker ordering & live status tracking.
3. **Phase 6 — Telephony (`T-032`–`T-034`, `T-034a`)**:
   - **`T-032`** `TELEPHONY_PROVIDER` (`mock`/`twilio`/`exotel`) + IVR webhooks + pre-generated cached prompts in 8 languages + phone-number language memory (`1800-XXX-XXXX` placeholder).
   - **`T-033`** Interactive DTMF/voice IVR flows (file by voice, track ticket, book tanker, emergency directory, stats).
   - **`T-034`** Outbound verification call (`1` resolved / `2` reopen & escalate) + inbound SMS keyword commands (`STATUS`, `COMPLAINT`, `TANKER`) + `make ivr-sim`.
   - **`T-034a`** Browser-based IVR & SMS simulators (`/[locale]/demo/ivr`, `/[locale]/demo/sms`) + `docs/GO_LIVE_TELEPHONY.md`.
4. **Phase 7 — Civic Utilities (`T-035`–`T-038`)**:
   - **`T-035`** Overpass API "What's Near Me" map/list + 24h cache + SOS helpline management & offline cache.
   - **`T-036`** Open-Meteo localized 5-day weather & AQI home widget + threshold alerts (15 min cache).
   - **`T-037`** Glance tab (news, government schemes, city budget split, tax due dates, admin CMS, AI daily city briefing).
   - **`T-038`** Public transparency dashboard (`ALL` cities + per-city aggregated resolution & SLA analytics, zero PII).
5. **Phase 8 — Gamification (`T-039`–`T-043`)**:
   - **`T-039`** Append-only `points_ledger` & rule engine.
   - **`T-040`** Localized citizen titles (`Town Guard`, `Nayak`, `City Protector`, etc.) & badges (`Bronze/Silver/Gold/Diamond` progress).
   - **`T-041`** IST daily streaks (+ monthly streak freeze) & Redis monthly Top-20 leaderboards + Celery archival snapshot job.
   - **`T-042`** Fake-complaint moderation (`-100 pts`, `2`/`3`/`5` strike restrictions/suspensions/deactivation, appeals queue).
   - **`T-043`** Worker early-completion bonuses (`<= 50%` SLA), rating score modifiers, localized worker titles & team leaderboards.
6. **Phase 9 — Hardening & Launch (`T-044`–`T-048`)**:
   - **`T-044`** Section 11 security pass (`HttpOnly` cookies, CSRF, virus-scan hook, rate-limit hardening, security review).
   - **`T-045`** Full Playwright E2E golden paths & final all-screen 8-language × `360px`/`1440px` sweep.
   - **`T-046`** Lighthouse & axe accessibility/performance audit.
   - **`T-047`** Rich demo seed (`demo_complaints`, tankers, crisis zones, leaderboards), runbook, 5-min README script & cloud deployment guides.
   - **`T-048`** Final F1–F17 gap audit report (`context/logs/999-final-gap-report.md`).

---

## 3. What You (the Collaborator) Must Do Before Running the Agent

1. **Accept the GitHub collaborator invite** and clone the repository:
   ```bash
   git clone https://github.com/adidarkknight/nagarseva.git
   cd nagarseva
   ```
2. **Create your own `.env` (Docker is NOT required)**:
   - Copy `.env.example` to `.env` (`cp .env.example .env`). **Never commit `.env`**.
   - Provision **your own** dev database & Redis (so you don't collide with anyone else's dev DB — or coordinate safely if intentionally sharing):
     - **PostgreSQL 16+ with `postgis` and `vector` extensions enabled** (e.g. a free Supabase or Neon project) -> put `postgresql+asyncpg://...` in `DATABASE_URL` (and if Supabase requires SSL verification fallback locally, check `DATABASE_SSL_VERIFY` / `DATABASE_SSL_CA_FILE` in `.env.example`).
     - **Redis** (e.g. Upstash `rediss://...` or local Redis `redis://localhost:6379/0`) -> put in `REDIS_URL`.
     - Keep `DEMO_MODE=true`, `STORAGE_PROVIDER=mock`, `LLM_PROVIDER=mock`, `SMS_PROVIDER=console`, `TELEPHONY_PROVIDER=mock` unless you want to plug in your own free Gemini/Groq/Supabase Storage keys.
3. **Install backend & frontend dependencies**:
   ```bash
   python -m venv backend/.venv
   # Activate venv, then:
   pip install -r backend/requirements.txt
   cd frontend && npm install && cd ..
   ```
4. **Verify infra, migrate & seed your DB**:
   ```bash
   python backend/scripts/check_infra.py
   cd backend && alembic upgrade head && python -m seed.run_seed
   ```
   - Demo login OTP is `123456` (password `Demo@1234`), all 45 accounts listed in `docs/DEMO_ACCOUNTS.md`.
5. **Know how tests work locally vs CI**:
   - `backend/tests/conftest.py` **refuses to touch your `.env` hosted Supabase/Upstash** (`TEST_DATABASE_URL` defaults to `localhost:5432/nagarseva_test`, `TEST_REDIS_URL` to `localhost:6379/0`).
   - Run unit tests locally (`pytest -k ...`) or point `TEST_DATABASE_URL` / `TEST_REDIS_URL` at a local Postgres+PostGIS+pgvector & Redis if available; full DB integration tests always run automatically on push in `.github/workflows/ci.yml` (`i18n-parity`, `backend`, `frontend`).
   - Notice `frontend` uses `npm run build` (`NODE_OPTIONS="--max-old-space-size=1536"` on low-RAM Windows laptops); check `python scripts/check_i18n.py` before every commit.

---

## 4. Non-Negotiable Engineering Rules

1. **One task at a time**: Execute tasks strictly in order (`T-021` -> `T-022` -> ...), plus a **Phase Review** at the end of every phase (`Phase 4 Review`, etc.). Never mark a task `completed` until all acceptance criteria, automated checks, and browser verifications pass.
2. **Strict `100dvh` no-page-level-scroll UI**: Never let `html` or `body` scroll. Always verify in a live browser at **`360x740` mobile** and **`1440x900` desktop** with zero horizontal overflow (`scrollWidth <= innerWidth`) and zero text clipping.
3. **Full 8-language parity (zero English leaks)**: Every UI string goes into all 8 `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json` files, and every backend notification/SMS/IVR string goes into `backend/app/core/locales/*.json` (nested cleanly under section objects like `"tanker": {...}`, NOT flat dotted keys at root). Keep `"_reviewed": false` on non-English files and verify with `python scripts/check_i18n.py`.
4. **Adapter pattern + mock fallbacks**: Keep every external service behind an adapter with `lang` support and mock fallback so `make dev` runs without paid API keys.
5. **Security & DPDP compliance**: Enforce RBAC and `city_id`/row-level ownership in FastAPI dependencies/services (never UI-only). Never store full 12-digit Aadhaar numbers, expose PII on public endpoints, or commit `.env`/secrets.
6. **Mandatory log, progress update, CI verification**:
   - Write `context/logs/NNN-<task-slug>.md` (exact Section 15 template).
   - Update `context/PROGRESS.md`.
   - Check `git status`, commit (`"T-0XX: <task title>"`), push, and confirm all 3 GitHub Actions jobs (`i18n-parity`, `backend`, `frontend`) are green.

---

## 5. Ready-to-Paste Prompt for the Collaborator's Coding Agent

Copy and paste everything inside the block below directly to your AI coding agent when you start:

```text
You are a senior full-stack engineer and technical lead continuing development of NagarSeva in this repository.

STEP A — READ CONTEXT FIRST (mandatory before writing any code):
1. Read `context/COLLABORATOR_CONTEXT.md`, `context/PROGRESS.md`, `context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`, and `context/PROJECT_CONTEXT.md` (especially Sections 6, 7, 8, 9, 11, 14, and 15).
2. Read the most recent logs (`context/logs/020-citizen-verification-and-reopen.md` and `context/logs/review-phase-3.md`) so you match the exact codebase patterns and quality bar.
3. Resume from the first incomplete task in `context/PROGRESS.md`: **T-021: Tanker data model, fleet and admin** (beginning Phase 4: Water USP).

STEP B — STRICT EXECUTION RULES:
- Work on ONE task at a time following Section 14 of `PROJECT_CONTEXT.md` and `ADDENDUM_01_CITIES_AND_TELEPHONY.md` (Addendum overrides `PROJECT_CONTEXT.md` wherever they conflict). After finishing all tasks of a phase (e.g., after T-026), wait for or execute a Phase Review (`context/logs/review-phase-N.md`).
- Preserve the strict `100dvh` no-page-level-scroll `AppShell` rule (`html`/`body` never scroll). Verify every UI change in a live browser at BOTH `360x740` mobile width and `1440x900` desktop width across English and Indic scripts (e.g. `hi`, `ta`) with zero horizontal overflow, zero clipping, clean button contrast, and screenshot evidence.
- Never hardcode user-facing strings. Put genuine native translations (not English placeholders) into ALL 8 locales (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`) in both `frontend/messages/*.json` and nested section objects in `backend/app/core/locales/*.json` (keep `"_reviewed": false` on non-English files). Run `python scripts/check_i18n.py` to verify parity.
- Keep all external APIs behind adapter interfaces with mock/console fallbacks and `lang` propagation. Never hardcode or commit `.env` or secrets.
- Enforce backend RBAC, city scoping (`X-City` / `city_id` / `super_admin`), PII masking, and DPDP/Aadhaar last-4 protections server-side.
- Keep `backend/tests/` strictly isolated from `.env` hosted databases (`TEST_DATABASE_URL` / `TEST_REDIS_URL` or CI service containers only). Never delete or weaken tests.
- Run all checks after your final edit (`python scripts/check_i18n.py`, backend `ruff check app tests seed` & `pytest`, frontend `npx tsc --noEmit`, `npm run lint`, `npm test -- --run`, `npm run build`, plus live browser E2E, cleaning up temporary DB test records afterward).

STEP C — MANDATORY LOGGING, GIT & REPORTING AFTER EACH TASK:
1. Create `context/logs/NNN-<task-slug>.md` using the exact Section 15 template in `context/PROJECT_CONTEXT.md` with verbatim prompt, files changed, migrations, commands run, exact test counts, and browser verification evidence.
2. Update `context/PROGRESS.md`.
3. Run `git status --short` to verify `.env` and secrets are NOT staged, commit with `"T-0XX: <task title>"`, push to `origin main` (or your assigned branch), and confirm all 3 GitHub Actions checks (`i18n-parity`, `backend`, `frontend`) turn green.
4. Give me a concise summary (what was done, test/CI results, how to test, what the next task is) and stop to wait for `"continue"`.

Start now by reading the context files and planning/implementing **T-021: Tanker data model, fleet and admin**.
```
