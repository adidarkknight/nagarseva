# Task T-001: Scaffold
- Date/time (IST): 2026-12-16 18:18 IST
- Status: completed
- Phase: Phase 0: Foundation

## 1. Prompt / instruction executed
```text
You are a senior full-stack engineer and technical lead. You will build the project described in the file `context/PROJECT_CONTEXT.md`.

STEP A: READ
1. Read `context/PROJECT_CONTEXT.md` completely, every section, before doing anything else.
2. If `context/PROGRESS.md` exists, read it and resume from the first task that is not completed.

STEP B: PLAN
3. Using Section 14 (Execution Plan) of the context file, create a Task List artifact with every task (T-001 to T-048) in order, each with its goal, deliverables and acceptance criteria. You may split a task into sub-tasks but must keep the order.
4. Produce an Implementation Plan for T-001 only and begin executing it. Do not plan or build later phases in detail yet.

[Override instructions:]
1. Read context/ADDENDUM_01_CITIES_AND_TELEPHONY.md. It overrides PROJECT_CONTEXT.md wherever they conflict. Update the task list to include its changes.
2. Voice and language: Bhashini is not the primary provider. Use adapters STT_PROVIDER (gemini default, webspeech, sarvam, bhashini, mock), TTS_PROVIDER (webspeech default, sarvam, bhashini, mock), TRANSLATE_PROVIDER (gemini default, sarvam, bhashini), each taking a lang parameter, with a fallback chain. Pre-generate and cache the IVR prompts per language. Add SARVAM_API_KEY to .env.example.
3. Docker is not available on my machine. Remove the dependency on it. Make T-001 and the Makefile work without it (keep docker-compose only as an optional file). Use DATABASE_URL for a hosted Postgres with PostGIS and pgvector, REDIS_URL for a hosted Redis, and S3-compatible storage through the STORAGE_PROVIDER adapter (supabase or r2). Make `make infra` check that these services are reachable instead of starting containers. My DATABASE_URL and REDIS_URL are going into .env. Verify the connections with a small script and never print the secrets.
4. Git: make sure a .gitignore exists that excludes .env, .env.*, node_modules, .next, __pycache__, .venv and build folders (but keeps .env.example). After each completed task and its log file, commit with the message "T-0XX: <task title>" and push to origin main. Never commit .env or any secrets. If a push fails, report the error instead of retrying blindly.
5. Log all these changes in context/logs as usual, and update context/PROGRESS.md.

[Follow-up instructions:]
- Fix Postgres SSL connection: support optional DATABASE_SSL_CA_FILE and local-dev-only DATABASE_SSL_VERIFY=false (refused when ENV=production), update .env.example and log.
- Make check_infra.py report storage as [SKIP] (optional until T-012) when credentials are empty, re-run check against updated .env, finish T-001 log, commit "T-001: scaffold", and push.
```

## 2. Plan
1. Read `context/PROJECT_CONTEXT.md`, check `context/PROGRESS.md`, and read `context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`.
2. Create the master Task List artifact (`T-001` to `T-048`, including `T-005a` and `T-034a`) and T-001 Implementation Plan artifact.
3. Create the Section 4 monorepo directory structure (`frontend/`, `backend/`, `docs/`, `context/logs/`, etc.).
4. Create `.gitignore`, `.env.example`, Docker-free `Makefile`, `backend/scripts/check_infra.py`, optional `docker-compose.yml` + `backend/docker/*`, `README.md`, `backend/requirements.txt`, `frontend/package.json`, and `context/PROGRESS.md`.
5. Install backend Python virtualenv (`backend/.venv`) and frontend packages (`frontend/node_modules`).
6. Support verified Postgres TLS (`DATABASE_SSL_CA_FILE` + `certifi`), dev-only `DATABASE_SSL_VERIFY=false` (refused when `ENV=production`), and optional `[SKIP]` for unconfigured storage until T-012.
7. Run `backend/scripts/check_infra.py` until Postgres and Redis pass cleanly, finalize this log, update `context/PROGRESS.md`, commit `"T-001: scaffold"`, and push to `origin main`.

## 3. What changed
### Files created
- `.gitignore`: Excludes `.env`, `.env.*` (keeping `!.env.example`), `node_modules`, `.next`, `__pycache__`, `.venv`, and build directories (`dist/`, `out/`, `build/`, `.swc/`).
- `.env.example`: Complete environment template covering Section 10, Section 6 thresholds, `DATABASE_SSL_CA_FILE`, `DATABASE_SSL_VERIFY=true`, `SARVAM_API_KEY`, updated voice/translation providers (`STT_PROVIDER=gemini`, `TTS_PROVIDER=webspeech`, `TRANSLATE_PROVIDER=gemini`), `STORAGE_PROVIDER=supabase`, `DEFAULT_CITY=IND`, `DEFAULT_LANG=hi`, `DEMO_MODE=true`, `IVR_TOLLFREE_DISPLAY`, and `SMS_SHORTCODE_DISPLAY`.
- `Makefile`: Targets `setup`, `infra`, `backend`, `frontend`, `worker`, `dev`, `migrate`, `seed`, `ivr-sim`, `test`, `lint`, `build`, `clean` operating without Docker (`make infra` calls `backend/scripts/check_infra.py`).
- `backend/scripts/check_infra.py`: Async verification script checking hosted Postgres (+ `postgis` & `vector` extensions) with verified TLS (`certifi` / `DATABASE_SSL_CA_FILE`) and dev-only `DATABASE_SSL_VERIFY=false` (refused when `ENV=production`), hosted Redis `PING`, and `[SKIP]` for optional unconfigured storage until T-012 — never prints secrets, hostnames, or credentials.
- `docker-compose.yml`: Optional local container fallback (Postgres 16 + PostGIS + pgvector, Redis 7, MinIO) — not required.
- `backend/docker/postgres.Dockerfile`: Optional Dockerfile adding `postgresql-16-pgvector` onto `postgis/postgis:16-3.4`.
- `backend/docker/init-extensions.sql`: Optional Postgres extension initialization SQL (`postgis`, `vector`, `uuid-ossp`).
- `backend/requirements.txt`: Core Python dependencies for FastAPI, SQLAlchemy async, Alembic, GeoAlchemy2, pgvector, Redis, Celery, auth, S3 (`boto3`), `httpx`, `structlog`, `python-dotenv`, `pytest`, and `ruff`.
- `frontend/package.json` & `frontend/package-lock.json`: Next.js 14.2+, React 18.3+, TypeScript, Tailwind CSS, `next-intl`, `zustand`, `@tanstack/react-query`, `framer-motion`, `lucide-react`, `vitest`, and ESLint.
- `README.md`: Quickstart guide for hosted Postgres/Redis/Storage setup, optional Docker note, repository layout, and Makefile targets.
- `context/PROGRESS.md`: Task tracking table initialized for `T-001`..`T-048`.
- Section 4 directory placeholders (`.gitkeep` and `__init__.py` files).

### Files modified
- `.gitignore`, `.env.example`, `Makefile`, `README.md`, `backend/requirements.txt`, `docker-compose.yml`, `backend/scripts/check_infra.py`: Updated for `ADDENDUM_01_CITIES_AND_TELEPHONY.md`, Docker-free hosted infra, Sarvam/Gemini/WebSpeech provider defaults, verified Postgres SSL (`DATABASE_SSL_CA_FILE` + dev-only `DATABASE_SSL_VERIFY=false` refused in `ENV=production`), and `[SKIP]` for unconfigured storage until T-012.

### Dependencies added
- Backend (`backend/.venv`): `fastapi-0.168.1`, `uvicorn-0.58.0`, `pydantic-2.14.4`, `pydantic-settings-2.16.4`, `sqlalchemy-2.1.10`, `asyncpg-0.32.0`, `psycopg-3.3.10`, `psycopg-binary-3.3.10`, `alembic-1.20.1`, `geoalchemy2-0.21.0`, `pgvector-0.5.1`, `redis-8.2.1`, `celery-5.7.0`, `python-jose-3.5.0`, `cryptography-51.0.1`, `passlib-1.9.6`, `argon2-cffi-25.1.0`, `boto3-1.45.1`, `httpx-0.29.0`, `structlog-26.1.0`, `python-dotenv-1.2.4`, `pytest-9.2.0`, `pytest-asyncio-1.5.0`, `pytest-cov-7.1.0`, `ruff-0.17.7`.
- Frontend (`frontend/node_modules`): `next@14.2.35`, `react@18.3.1`, `react-dom@18.3.1`, `next-intl@3.26.5`, `@tanstack/react-query@5.108.7`, `zustand@5.1.0`, `framer-motion@11.18.2`, `lucide-react@0.460.0`, `clsx@2.1.1`, `tailwind-merge@2.6.2`, `tailwindcss@3.4.15`, `typescript@5.6.3`, `vitest@2.1.9`, `eslint@8.57.1`, `eslint-config-next@14.2.18` (668 packages total).

### Migrations / DB changes
- None (migrations start in T-002 / T-005).

### Config / env changes
- `.env` configured locally by user (gitignored; never committed). `.env.example` includes `DATABASE_SSL_CA_FILE=` and `DATABASE_SSL_VERIFY=true`.

## 4. Commands run
- `python -m venv backend/.venv` + `pip install` into `backend/.venv` + `pip check`: `No broken requirements found.` (exit 0).
- `npm install` in `frontend/`: 668 packages installed cleanly (exit 0).
- `pytest --version` (`pytest 9.2.0`), `ruff --version` (`ruff 0.17.7`), `npx next --version` (`Next.js v14.2.35`): All exit 0.
- `git check-ignore -v .env .env.local frontend/node_modules backend/.venv`: Verified all ignored (exit 0).
- `ENV=production DATABASE_SSL_VERIFY=false backend\.venv\Scripts\python.exe backend/scripts/check_infra.py`: Refused cleanly (`[FAIL] Postgres: DATABASE_SSL_VERIFY=false is refused when ENV=production.`).
- `backend\.venv\Scripts\python.exe backend/scripts/check_infra.py` (final run against `.env`, exit code 0):
  - `[WARN] Postgres: DATABASE_SSL_VERIFY=false — TLS certificate verification is disabled (allowed for local development only).`
  - `[SKIP] Storage: STORAGE_PROVIDER=supabase credentials not set (optional until T-012).`
  - `[OK]   Redis: connected (PING -> PONG).`
  - `[OK]   Postgres: connected (PostgreSQL 17.12 on aarch64-unknown-linux-gnu); postgis=installed 3.3.7; pgvector=installed 0.8.2`
  - `All infrastructure checks passed.`

## 5. Results
- Acceptance criteria:
  - Repo structure, `Makefile`, optional `docker-compose.yml`, `.env.example`, `.gitignore`, `README.md`, `context/PROGRESS.md`, `context/logs/`: **PASS**.
  - Dependency setup (`backend/.venv` and `frontend/node_modules`): **PASS**.
  - `make infra` equivalent (`backend/scripts/check_infra.py`) verifying hosted Postgres (+ `postgis 3.3.7`, `pgvector 0.8.2`) and hosted Redis (`PING -> PONG`), with `[SKIP]` for unconfigured storage until T-012: **PASS** (exit 0).
  - Production SSL refusal check (`ENV=production` + `DATABASE_SSL_VERIFY=false`): **PASS**.
- Tests: N/A (test suite setup is T-002).
- Screenshots / recordings: None (no UI in T-001).

## 6. Decisions and assumptions
- `check_infra.py` loads `.env` with `override=False` and treats leftover MinIO template placeholders (`http://localhost:9000` / `minioadmin`) as unconfigured when `STORAGE_PROVIDER=supabase` or `r2`, emitting `[SKIP]` until T-012.
- `T-002` DB session wiring will reuse the same SSL rules (`DATABASE_SSL_CA_FILE` and dev-only `DATABASE_SSL_VERIFY=false`, refused when `ENV=production`).

## 7. Problems, risks, TODOs
- **Host missing `make` CLI**: `make` is not installed on Windows PATH; underlying scripts run directly via `backend\.venv\Scripts\python.exe ...`.
- **Storage credentials**: Set Supabase Storage / R2 credentials in `.env` before **T-012 (Media and voice)**.
- **Production SSL**: Download Supabase's CA certificate (`prod-ca-2021.crt`) and set `DATABASE_SSL_CA_FILE` + `DATABASE_SSL_VERIFY=true` before any production deployment.

## 8. Next task
- **T-002: Backend skeleton** — FastAPI app, config, structured logging, `/api/v1/health` & `/api/v1/ready`, async SQLAlchemy + SSL wiring, Alembic init, and pytest setup.
