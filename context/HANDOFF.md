# NagarSeva Collaborator Handoff & Resume Guide

> **Current status as of 2026-12-17**: `T-001` through `T-013` (including `T-005a` and `Phase 1 Review`) are **completed** and verified. All 3 GitHub Actions CI checks (`i18n-parity`, `backend`, `frontend`) are **green** on `main`.
> **Next task to execute**: **`T-014: Feed and priority`**.

---

## 1. Source-of-Truth Documents (Read First)

1. [`context/PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — full architecture, UI/UX rules, F1–F17 specs, execution plan (`T-001`..`T-048`), and Section 15 log template.
2. [`context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`](ADDENDUM_01_CITIES_AND_TELEPHONY.md) — overrides `PROJECT_CONTEXT.md` on multi-city (`IND`, `BPL`, `MUM`, `DEL`), synthetic ward boundaries/`Demo data` badges, placeholder telephony (`1800-XXX-XXXX` / `XXXXXX`), `T-005a`, and `T-034a`.
3. [`context/PROGRESS.md`](PROGRESS.md) — live task status table (`T-001`..`T-013` completed).
4. [`context/logs/`](logs/) — detailed per-task logs (`001-scaffold.md`..`013-file-complaint-wizard-ui.md`, `review-phase-1.md`, `ci-backend-services-fix.md`).

---

## 2. How Much Work Is Done vs Remaining

**Completed (`14` milestones: `T-001`–`T-013`, `T-005a`, `Phase 1 Review`)**:

- **Phase 0 — Foundation (100% done)**:
  - `T-001` Scaffold: monorepo, Docker-free `Makefile`, `.gitignore`, `.env.example`, `backend/scripts/check_infra.py`.
  - `T-002` Backend skeleton: FastAPI, Pydantic `Settings` + SSL helpers, `structlog` JSON logging, async SQLAlchemy 2 + Alembic, `/api/v1/health` & `/api/v1/ready`.
  - `T-003` Frontend skeleton: Next.js 14 App Router, Tailwind + civic palette, strict `100dvh` no-scroll `AppShell` (desktop sidebar + right panel, mobile 5-tab bar), floating SOS & AI sheets, offline banner, PWA setup.
  - `T-004` i18n framework: `next-intl` `/{locale}/...` routing, all **8 languages** (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`), Noto Sans Indic fonts, globe `LanguageSwitcher` persisted in profile + localStorage + cookie, backend `LanguageContext` + `Content-Language`, CI key-parity script (`scripts/check_i18n.py`).
- **Phase 1 — Identity & Governance (100% done)**:
  - `T-005` Data model v1: `cities`, `zones`, `wards` (PostGIS), `departments`, `categories`, `subcategories`, `roles`, `users`, `user_profiles`, `otp_codes`, `sessions`, `app_config` + idempotent 4-city seed (`IND`, `BPL`, `MUM`, `DEL`, 36 synthetic wards, 11 categories, 45 demo accounts in `docs/DEMO_ACCOUNTS.md`).
  - `T-005a` City selector UI & middleware: `X-City` middleware, `/api/v1/cities` (`/current`, `/resolve` 60 km GPS), top-bar `CitySelector`, `Demo data` badge.
  - `T-006` Auth: `SmsProvider` adapter (`console`/`mock` + `msg91`/`fast2sms` fallbacks), Argon2 + JWT access/refresh rotation, Redis OTP rate limit, sessions list/revocation, RBAC & approval guards.
  - `T-007` Signup/login UI: Citizen / Worker / Admin entry points, 4-step wizard, `@username` availability check, Zustand auth store + 401 refresh interceptor, `/[locale]/profile`.
  - `T-008` KYC: `kyc_records`, `KycProvider` (`mock`/`manual`/DigiLocker skeleton), Fernet encryption at rest + SHA-256 vault, strict Aadhaar last-4 enforcement (full 12-digit rejected), DPDP export/delete APIs & UI (`/kyc`, `/profile`).
  - `T-009` Admin verification dashboard: `audit_logs` & `notifications`, city-scoped/`super_admin` queue, decrypted KYC preview, localized approve/reject/suspend/restore + `app_config` editor at `/[locale]/admin`.
  - `T-010` Profiles: zero-PII public `/[locale]/u/[username]` profiles, localized titles, private profile editing.
  - `Phase 1 Review`: F1/F2 audit + 8-language `/[locale]/privacy` DPDP policy page + mobile layout fixes.
- **Phase 2 — Complaints Core (`3 / 6` tasks done)**:
  - `T-011` Complaint model & APIs: `complaints`, `complaint_media`, `complaint_events`, `complaint_links` (PostGIS GiST + pgvector HNSW + idempotency), `NS-<CITY>-<YYMM>-<6 chars>` tickets, `ST_Contains` ward & department/SLA routing, anonymous reporter redaction.
  - `T-012` Media & voice: two-bucket `StorageProvider` (`nagarseva-media` public, `nagarseva-private` HMAC signed URLs; `supabase`/`r2`/`minio`/`mock`), pure-Python EXIF GPS extract & metadata strip, max 5 images/complaint, client Canvas compression, 2-min `VoiceRecorder`.
  - `T-013` File-complaint wizard UI: 5-step wizard at `/[locale]/file` (`Category` -> `Details/Voice/Anon` -> `Photos` -> `Leaflet Location/GPS/Nominatim/Ward` -> `Review/Submit`), IndexedDB + `localStorage` offline drafts & auto-sync.
- **CI Hardening**: `.github/workflows/ci.yml` runs `i18n-parity`, `backend` (`pgvector/pgvector:pg16` + PostGIS + `redis:7-alpine`, `alembic upgrade head`, `seed.run_seed`, `ruff`, `pytest` **47/47**), and `frontend` (`npm ci`, `npm run lint`, `npm test`, `npm run build`). `pytest` is strictly isolated from `.env` hosted DB/Redis.

**Remaining Work (`T-014` through `T-048`, including `T-034a`)**:

1. **Phase 2 (finish)**:
   - **`T-014` Feed and priority**: `/[locale]/complaints` list view, filters (category, ward, status, priority band, search, mine), priority score engine, sorting (`priority`, `most_supported`, `newest`, `oldest_pending`). *(NEXT TASK)*
   - **`T-015` +1 / support & duplicate detection**: +1 upvote/support (`complaints_supporters` / daily point cap), geo (100m / 14d) + pgvector cosine similarity (`>= 0.82`) duplicate prompt & admin/officer merge tool.
   - **`T-016` Tracking**: ticket timeline page (`/[locale]/complaints/[id]`), public `/track` lookup, WebSocket live status updates.
   - *(Recommended: Phase 2 review after `T-016`)*
2. **Phase 3 — Operations (`T-017`–`T-020`)**: Routing/assignment & officer console; Celery Beat SLA & escalation ladder; Worker app with geotagged `after` proof (<=75m, <=30min); Citizen confirm/reopen (72h auto-resolve) & ratings.
3. **Phase 4 — Water USP (`T-021`–`T-026`)**: Tanker fleet models/admin; `/[locale]/water` order UI; smart spatial-temporal batching (500m, 2h) + litres saved; driver live WebSocket tracking + OTP delivery proof; Water Crisis Index (WCI) nightly job + ward heatmap + CSV/PDF gov export; Agri layers (soil, rainfall, groundwater).
4. **Phase 5 — AI & Voice (`T-027`–`T-031`)**: LLM adapter (`gemini`/`groq`/`openrouter`/`mock`) + tool-calling agent in global AI sheet; Describe & AI-assisted filing (confirm card before submit); `STT_PROVIDER`/`TTS_PROVIDER`/`TRANSLATE_PROVIDER` adapters with fallback chains; RAG knowledge base (pgvector schemes/rules + citations + `last_verified_at`); AI tanker ordering & tracking.
5. **Phase 6 — Telephony (`T-032`–`T-034`, `T-034a`)**: `TelephonyProvider` (`mock`/`twilio`/`exotel`) + IVR webhooks + 8-language cached prompts + phone-number language memory; IVR call flows; outbound verification call & SMS commands; web IVR & SMS simulators (`/[locale]/demo/ivr`, `/[locale]/demo/sms`), `make ivr-sim`, and `docs/GO_LIVE_TELEPHONY.md`.
6. **Phase 7 — Civic Utilities (`T-035`–`T-038`)**: Overpass "Near me" + SOS helplines + offline cache; Open-Meteo weather & AQI; Glance tab (news, schemes, budgets, taxes, CMS, AI daily briefing); Public transparency dashboard (`ALL` cities + per-city analytics).
7. **Phase 8 — Gamification (`T-039`–`T-043`)**: Points ledger & rules; localized titles/badges/profile stats; streaks + Redis monthly leaderboards; fake-complaint strike flow (`-100` pts, warning/suspension/deactivation, appeals); worker points & leaderboard.
8. **Phase 9 — Hardening (`T-044`–`T-048`)**: Section 11 security pass; full Playwright E2E + 8-language x `360px`/`1440px` sweep; Lighthouse & axe accessibility pass; full `make seed` demo data (`demo_complaints`, tankers, leaderboards) + 5-min README demo script + deployment docs; final F1–F17 gap report (`context/logs/999-final-gap-report.md`).

---

## 3. Collaborator Local Setup

### Prerequisites
- Python **3.12** (`backend/.venv`), Node.js **20+**, `npm`
- **Dev database & Redis** (for running `uvicorn`, `alembic`, `seed`): a PostgreSQL 16+ database with `postgis` & `vector` extensions enabled (e.g., your own Supabase/Neon project) and a Redis instance (e.g., Upstash or local Redis).
- **Test database & Redis** (for running `pytest`): **Tests never touch `.env` or hosted Supabase/Upstash.** `backend/tests/conftest.py` enforces local/CI hosts (`localhost`, `127.0.0.1`, `postgres`, `redis`) and defaults to:
  - `TEST_DATABASE_URL` -> `postgresql+asyncpg://nagarseva:nagarseva_dev@localhost:5432/nagarseva_test`
  - `TEST_REDIS_URL` -> `redis://localhost:6379/0`
  *(If you have Docker Desktop or local Postgres+PostGIS+pgvector + Redis, start local test services on `5432`/`6379`, run `alembic upgrade head` & `python -m seed.run_seed` against the local DB, then run `pytest`. Otherwise CI runs the full DB-backed suite on every push.)*

### Quickstart Commands
```bash
# 1. Clone and bootstrap
git clone https://github.com/adidarkknight/nagarseva.git
cd nagarseva
cp .env.example .env   # Fill in YOUR own dev DATABASE_URL, REDIS_URL, etc. Never commit .env!
make setup             # Or create backend/.venv, pip install -r backend/requirements.txt, cd frontend && npm install

# 2. Verify your dev DB/Redis and migrate + seed
make infra
make migrate
make seed              # Prints demo accounts + writes docs/DEMO_ACCOUNTS.md (Demo OTP: 123456, Password: Demo@1234)

# 3. Run dev servers
make backend           # FastAPI on http://localhost:8000 (/docs)
make frontend          # Next.js on http://localhost:3000

# 4. Standard quality checks
python scripts/check_i18n.py
cd backend && ruff check app tests seed
cd frontend && npm test && npm run lint && NODE_OPTIONS="--max-old-space-size=4096" npm run build
```

---

## 4. Non-Negotiable Engineering Rules

1. **One task at a time**: Read `context/PROGRESS.md` and `context/PROJECT_CONTEXT.md` (+ `ADDENDUM_01_CITIES_AND_TELEPHONY.md`). Do not mark a task `completed` until all acceptance criteria, automated tests, and browser checks (`360x740` mobile & `1440x900` desktop) pass.
2. **Strict `100dvh` no-page-scroll UI**: Never let `html` or `body` scroll. Use tabs, internal `overflow-y-auto` panels, multi-step wizards, pagination, and sheets inside `AppShell`. Zero text clipping at `360px` width.
3. **8-language i18n parity**: Every UI string (`frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`) and server-generated notification/SMS/IVR message (`backend/app/core/locales/*.json`) must exist in all 8 locales with `_reviewed: false` on non-English files. Never hardcode user-facing text. Verify with `python scripts/check_i18n.py`.
4. **Adapter pattern + mock fallbacks**: Every external provider (`LLM`, `STT`, `TTS`, `TRANSLATE`, `STORAGE`, `KYC`, `SMS`, `TELEPHONY`, `WEATHER`, `NEWS`) goes behind an adapter taking `lang` where applicable and falling back cleanly to mock/console so the app works without paid API keys.
5. **Security & DPDP compliance**: Never store full 12-digit Aadhaar numbers (last 4 digits only, rejected with `422` + ORM guard). Never expose contact PII on public endpoints/profiles. Never commit `.env` or secrets.
6. **Tests must stay isolated**: Keep `backend/tests/` strictly independent of hosted `.env` databases/Redis (`TEST_DATABASE_URL` / `TEST_REDIS_URL` or CI service containers only). Do not delete or weaken tests.
7. **Mandatory logging & git workflow after each task**:
   - Write `context/logs/NNN-<task-slug>.md` following Section 15 of `context/PROJECT_CONTEXT.md`.
   - Update `context/PROGRESS.md`.
   - Check `git status` (verify `.env` is excluded), commit with `"T-0XX: <task title>"`, push to `main` (or feature branch/PR), and confirm GitHub Actions CI passes all 3 jobs (`i18n-parity`, `backend`, `frontend`).

---

## 5. Ready-to-Use Prompt for the Collaborator's Coding Agent

Copy and paste the prompt below directly to your AI coding agent when taking over the repository:

```text
You are a senior full-stack engineer and technical lead continuing development of NagarSeva in this repository.

STEP A — READ CONTEXT FIRST (mandatory before writing any code):
1. Read `context/HANDOFF.md`, `context/PROGRESS.md`, `context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`, and `context/PROJECT_CONTEXT.md` (especially Sections 5, 6, 9, 11, 14, and 15).
2. Resume from the first incomplete task in `context/PROGRESS.md` (currently **T-014: Feed and priority**).

STEP B — STRICT EXECUTION RULES:
- Work on ONE task at a time following Section 14 of `PROJECT_CONTEXT.md` and `ADDENDUM_01_CITIES_AND_TELEPHONY.md` (Addendum overrides `PROJECT_CONTEXT.md` wherever they conflict).
- Preserve the strict `100dvh` no-page-level-scroll `AppShell` rule (`html`/`body` never scroll). Test UI changes in the browser at both `360px` mobile width and `1440px` desktop width across multiple locales (including Indic scripts like `hi` and `ta`) with zero horizontal overflow or text clipping, and capture screenshot evidence.
- Never hardcode user-facing strings. Add every frontend string to all 8 locale files in `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json` (keep `"_reviewed": false` on non-English files) and every backend SMS/notification/IVR string to `backend/app/core/locales/*.json`. Run `python scripts/check_i18n.py` to verify parity.
- Keep all external providers (LLM, STT, TTS, Translate, Storage, KYC, SMS, Telephony, Weather, News) behind adapter interfaces with mock/console fallbacks and a `lang` parameter. Never hardcode or commit `.env` or secrets.
- Never store full 12-digit Aadhaar numbers or leak private PII on public routes/profiles.
- Keep `backend/tests/` strictly isolated from hosted Supabase/Upstash (tests use `TEST_DATABASE_URL` / `TEST_REDIS_URL` or CI service containers only). Never delete or weaken tests.
- Run all relevant checks after your final edit (`python scripts/check_i18n.py`, backend `ruff check app tests seed` & `pytest`, frontend `npm test`, `npm run lint`, `npm run build`, and browser verification).

STEP C — MANDATORY LOGGING, GIT & REPORTING AFTER EACH TASK:
1. Write `context/logs/NNN-<task-slug>.md` using the exact Section 15 template in `context/PROJECT_CONTEXT.md` with verbatim prompt, files changed, commands run, exact test counts, and browser verification evidence.
2. Update `context/PROGRESS.md`.
3. Run `git status` to verify `.env` and secrets are NOT included, commit with `"T-0XX: <task title>"`, push, and confirm all 3 GitHub Actions checks (`i18n-parity`, `backend`, `frontend`) pass.
4. Give a concise summary of what was built, verification counts/results, and the next task, then stop and wait for "continue".

Start now by reading the context files and implementing **T-014: Feed and priority**.
```
