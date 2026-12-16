# Task T-002: Backend skeleton
- Date/time (IST): 2026-12-16 18:27 IST
- Status: completed
- Phase: Phase 0: Foundation

## 1. Prompt / instruction executed
```text
continue
(Executing T-002 Backend skeleton from context/PROJECT_CONTEXT.md Section 14, following rules in context/ADDENDUM_01_CITIES_AND_TELEPHONY.md and user overrides.)
```

## 2. Plan
1. Create `backend/app/core/config.py` with Pydantic Settings, URL normalization, verified Postgres SSL (`DATABASE_SSL_CA_FILE` + `certifi`, dev-only `DATABASE_SSL_VERIFY=false` refused in `ENV=production`), and `Addendum 01` / voice adapter defaults.
2. Create `backend/app/core/logging.py` configuring `structlog` JSON logging with `request_id` contextvars.
3. Create `backend/app/db/base.py` and `backend/app/db/session.py` for SQLAlchemy 2 async engine/sessions and Postgres/Redis readiness helpers.
4. Initialize async Alembic (`backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/script.py.mako`).
5. Create `backend/app/main.py`, `backend/app/api/v1/router.py`, `backend/app/api/v1/health.py`, and `backend/app/schemas/health.py` serving `/api/v1/health`, `/api/v1/ready`, `/health`, `/ready`, `/docs`, and `/openapi.json`.
6. Add `backend/pyproject.toml`, `backend/tests/conftest.py`, and `backend/tests/test_health.py`, and verify `ruff`, `pytest`, `alembic current`, `vitest`, and live `uvicorn`.
7. Write this log, update `context/PROGRESS.md`, commit `"T-002: Backend skeleton"`, and push to `origin main`.

## 3. What changed
### Files created
- `backend/app/core/config.py`: Pydantic `Settings` class with `.env` loading, `APP_NAME`, `DEFAULT_CITY=IND`, `DEFAULT_LANG=hi`, adapter provider defaults, Section 6 thresholds, DB/Redis URL normalizers, and `build_pg_ssl_context()` (with `ENV=production` refusal of `DATABASE_SSL_VERIFY=false`).
- `backend/app/core/logging.py`: `structlog` JSON logging configuration and `get_logger()` helper aligned with Uvicorn loggers.
- `backend/app/db/base.py`: SQLAlchemy 2 `DeclarativeBase` with naming conventions, `UUIDPrimaryKeyMixin`, and `TimestampMixin`.
- `backend/app/db/session.py`: Lazy async SQLAlchemy engine (`pool_pre_ping=True`, SSL `connect_args`), `get_db` dependency, `dispose_engine()`, `check_db_ready()`, and `check_redis_ready()`.
- `backend/app/schemas/health.py`: Pydantic response schemas `HealthResponse`, `ReadinessChecks`, and `ReadinessResponse`.
- `backend/app/api/v1/health.py`: `/health` liveness and `/ready` Postgres+Redis readiness endpoints.
- `backend/app/api/v1/router.py`: Root API v1 router.
- `backend/app/main.py`: FastAPI `create_app()` with lifespan cleanup, CORS middleware, `X-Request-ID` + `structlog` request logging middleware, `/api/v1` mount, and `/health` + `/ready` root aliases.
- `backend/alembic.ini`: Alembic configuration pointing to `alembic/`.
- `backend/alembic/env.py`: Async Alembic migration runner wired to `settings.async_database_url` and `settings.build_pg_ssl_context()`.
- `backend/alembic/script.py.mako`: Standard Alembic migration template.
- `backend/alembic/versions/.gitkeep`: Placeholder for T-005+ migration files.
- `backend/pyproject.toml`: `pytest` (`asyncio_mode = "auto"`) and `ruff` configuration.
- `backend/tests/conftest.py`: Shared async `httpx.AsyncClient` ASGI test fixture.
- `backend/tests/test_health.py`: 9 tests covering `/api/v1/health`, `/health`, `X-Request-ID`, `/docs`, `/openapi.json`, `/api/v1/ready` (200 & 503), default settings, and SSL production/dev/CA rules.

### Files modified
- `frontend/package.json`: Added `--passWithNoTests` to `npm test` (`vitest run --passWithNoTests`) so `make test` succeeds cleanly prior to T-003 frontend test files.

### Dependencies added
- None (all installed in T-001).

### Migrations / DB changes
- Alembic initialized (`alembic current` verified against hosted PostgreSQL; no schema tables/migrations created yet — starts in T-005).

### Config / env changes
- None (`.env` untouched).

## 4. Commands run
- `backend\.venv\Scripts\ruff.exe check app tests` (in `backend/`): `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v` (in `backend/`): `9 passed in 0.66s` (exit 0).
- `backend\.venv\Scripts\python.exe -m alembic current` (in `backend/`): Connected to `PostgresqlImpl` cleanly (exit 0).
- `npm test` (in `frontend/`): `vitest run --passWithNoTests` exited 0.
- Live `uvicorn app.main:app --host 127.0.0.1 --port 8000` smoke test:
  - `GET /api/v1/health` -> `200 {"status":"ok","app_name":"NagarSeva","version":"0.1.0","env":"development","demo_mode":true,"default_city":"Pune","default_lang":"en"}`
  - `GET /api/v1/ready` -> `200 {"status":"ready","checks":{"postgres":"ok","redis":"ok"}}`
  - `GET /docs` -> `200` (`Swagger UI` rendered).

## 5. Results
- Acceptance criteria:
  - FastAPI app, config, structured logging, `/health` & `/ready`, Alembic init, test setup: **PASS**.
  - `make backend` equivalent (`uvicorn app.main:app`) serves `/docs` and `/api/v1/ready` returns `200` against live Postgres & Redis: **PASS**.
  - `make test` equivalent (`pytest` + `vitest`): **PASS** (`9 passed, 0 failed`).
- Tests: `9 passed, 0 failed` (backend pytest), `0` frontend tests (`vitest --passWithNoTests` exited 0).
- Screenshots / recordings: None (backend-only task).

## 6. Decisions and assumptions
- Mounted `/api/v1/health` and `/api/v1/ready` under `/api/v1`, plus root aliases `/health` and `/ready` so both Section 8 and Section 13 endpoint conventions work seamlessly.
- Added `Settings.parse_database_url()` treating non-localhost hosts as SSL-required automatically when `sslmode`/`ssl` is omitted from `DATABASE_URL`.
- Note: Local `.env` still holds `DEFAULT_CITY=Pune` and `DEFAULT_LANG=en` from initial pre-Addendum copy; `Settings` defaults to `IND` / `hi` when unset.

## 7. Problems, risks, TODOs
- Remember to update local `.env` `DEFAULT_CITY=IND` and `DEFAULT_LANG=hi` (or override via city selector) before T-005/T-005a demo seeding.

## 8. Next task
- **T-003: Frontend skeleton** — Next.js App Router, Tailwind CSS, shadcn/ui primitives, strict `100dvh` no-page-level-scroll app-shell (mobile tabs + desktop sidebar), floating SOS & AI triggers, light/dark themes, and PWA manifest.
