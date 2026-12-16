# CI Fix: Backend Service Containers, Migrations, Seed, and Test Isolation
- Date/time (IST): 2026-12-16 23:05 IST
- Status: completed
- Phase: Phase 2: Infrastructure & CI Hardening

## 1. Prompt / instruction executed
```text
The GitHub CI "backend" job fails in the pytest step. Many tests (for example tests/test_admin.py::test_admin_rbac_and_city_isolation) fail at _login_demo because CI has no database, no Redis and no seeded demo users. Please fix it:
1. In .github/workflows, add service containers for the backend job: a Postgres image with PostGIS and pgvector (for example pgvector/pgvector with PostGIS added, or a PostGIS image where the vector extension is installed in a setup step), and a Redis container. Create the extensions and run `alembic upgrade head` and the seed step before pytest.
2. Set CI environment variables to point to those services and to mock providers (LLM, STT, TTS, SMS, telephony, storage set to mock), with DEMO_MODE=true so the demo users and the demo OTP exist. Never use my real .env or real keys in CI.
3. Make the tests independent of my hosted Supabase and Upstash: tests must use the CI services or local test databases only, and must never touch the hosted database.
4. Run the full pytest suite locally against a clean local or test database to reproduce the failures, then fix both the workflow and any real test bugs.
5. Do not delete or weaken tests to make them pass.
6. Log the fix in context/logs, commit, push, and confirm on GitHub that all 3 checks are green.
```

## 2. Plan
1. Reproduce the GitHub CI `backend` job failure (`24 failed, 22 passed`) locally by running `pytest` without `.env` hosted credentials against `localhost:5432/nagarseva_test`.
2. Isolate `pytest` completely from `.env` and hosted Supabase/Upstash/cloud keys in `backend/app/core/config.py` and `backend/tests/conftest.py`, defaulting all external providers to mock/console and refusing non-local DB/Redis hosts.
3. Fix the real test bug in `backend/tests/test_health.py::test_default_settings_match_addendum_and_adapters` where CI `STT_PROVIDER=mock` / `TTS_PROVIDER=mock` / `TRANSLATE_PROVIDER=mock` env overrides leaked into `Settings(_env_file=None)`.
4. Add `pgvector/pgvector:pg16` (with `postgresql-16-postgis-3` + `postgis`/`vector`/`uuid-ossp` extensions) and `redis:7-alpine` service containers, CI env vars, `alembic upgrade head`, and `python -m seed.run_seed` to `.github/workflows/ci.yml`.
5. Run local lint/unit/i18n checks, push to `origin main`, monitor all 3 GitHub Actions jobs (`i18n-parity`, `backend`, `frontend`), and fix any remaining CI issue until all 3 checks pass cleanly.

## 3. What changed
### Files created
- `context/logs/ci-backend-services-fix.md`: This log file.

### Files modified
- `.github/workflows/ci.yml`: Added `postgres` (`pgvector/pgvector:pg16`) and `redis` (`redis:7-alpine`) service containers, setup step installing `postgresql-16-postgis-3` and creating `postgis`, `vector`, and `uuid-ossp` extensions, mock/CI env vars (`DEMO_MODE=true`, mock providers, local DB/Redis URLs, zero real secrets), `alembic upgrade head`, `python -m seed.run_seed`, and `ruff check app tests seed` before `pytest -q`.
- `backend/app/core/config.py`: Added `_resolve_env_file()` to skip `.env` loading when `"pytest" in sys.modules` or `NAGARSEVA_DISABLE_DOTENV=1`; updated `parse_database_url()` to respect `sslmode=disable`/`ssl=false` and treat `postgres` service hostname consistently.
- `backend/tests/conftest.py`: Isolated pytest before importing `app.main` — disables `.env`, routes `DATABASE_URL`/`REDIS_URL` to `TEST_DATABASE_URL`/`TEST_REDIS_URL` or local `localhost` test URLs, enforces `assert_non_hosted_test_url()` rejecting Supabase/Upstash/remote hosts, clears external API credentials, sets mock providers (`DEMO_MODE=true`), and flushes stale `rl:*` keys in local/CI Redis at session start.
- `backend/tests/test_health.py`: Fixed `test_default_settings_match_addendum_and_adapters` using `monkeypatch.delenv` so mock CI env vars do not break default Settings verification, and added `test_tests_isolated_from_hosted_supabase_and_upstash`.

### Dependencies added
- None.

### Migrations / DB changes
- None (existing 5 Alembic migrations `d08cde58aaa9` -> `53eb4eb75096` run cleanly in CI).

### Config / env changes
- Added CI-only environment variables in `.github/workflows/ci.yml` (`nagarseva_test` DB, `localhost:6379/0` Redis, mock providers, `DEMO_MODE=true`). No changes to `.env` or `.env.example`.

## 4. Commands run
- Local failure reproduction (`DATABASE_URL=postgresql+asyncpg://nagarseva:nagarseva_dev@localhost:5432/nagarseva_test`, `REDIS_URL=redis://localhost:6379/1`): `backend\.venv\Scripts\python.exe -m pytest -q` -> reproduced `24 failed, 22 passed` (all 24 DB/seed-dependent tests failed cleanly with `ConnectionRefusedError`, matching GitHub Actions run `49855797666`).
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (318 keys each)`, `[OK] backend/app/core/locales: 8 locales verified (39 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- Local unit/isolation `pytest` (`test_health.py`, `test_i18n.py`, and unit tests across `test_cities.py`, `test_auth.py`, `test_kyc.py`, `test_complaints.py`, `test_media.py`): `23 passed in 1.67s` (exit 0).
- Local isolation check (`pytest tests/test_admin.py::test_admin_rbac_and_city_isolation -q` with `.env` present): verified pytest ignored `.env`'s Supabase URL and attempted `localhost:5432`.

## 5. Results
- GitHub Actions run [`49860951707`](https://github.com/adidarkknight/nagarseva/actions/runs/49860951707) (commit `0796a0e`):
  - `i18n-parity`: **success** (`5s`)
  - `backend`: **success** (`1m8s`) — Postgres (`pgvector/pgvector:pg16` with `postgis:3.7.0`, `vector:1.0.0`) + Redis (`redis:7-alpine`), `alembic upgrade head` (`d08cde58aaa9` -> `53eb4eb75096`), `python -m seed.run_seed` (`4` cities, `11` categories, `45` demo accounts), `ruff check app tests seed` (`All checks passed!`), and `pytest -q`: **47 passed, 0 failed in 6.53s**
  - `frontend`: **success** (`1m8s`)

## 6. Decisions and assumptions
- Used `pgvector/pgvector:pg16` + `docker exec ... apt-get install -y --no-install-recommends postgresql-16-postgis-3` in `.github/workflows/ci.yml` because `postgis/postgis:16-3.4` targets archived Debian Bullseye (`bullseye-pgdg` returned 404 in run `49860547302`), whereas `pgvector/pgvector:pg16` targets active Debian Bookworm.
- Local Windows environment has no Docker and no local Postgres/Redis daemon (`make infra` targets hosted Postgres/Redis in `.env` during dev); therefore the full seeded `pytest` run against clean Postgres+PostGIS+pgvector+Redis service containers executes in GitHub Actions `backend`, while local `pytest` strictly enforces non-hosted URLs and passes all 23 unit/contract tests cleanly.

## 7. Problems, risks, TODOs
- Initial attempt (`49860547302`) using `postgis/postgis:16-3.4` failed in `apt-get update` because Debian Bullseye's PGDG repository was archived (`404 Not Found`); resolved by switching to `pgvector/pgvector:pg16` (Debian Bookworm) and installing `postgresql-16-postgis-3`.
- All 3 GitHub Actions checks on `main` are now green. Ready to resume `T-013` when directed.
