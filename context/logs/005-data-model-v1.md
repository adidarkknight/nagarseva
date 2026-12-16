# Task T-005: Data model v1
- Date/time (IST): 2026-12-16 19:26 IST
- Status: completed
- Phase: Phase 1: Identity

## 1. Prompt / instruction executed
```text
continue
(Executing T-005 Data model v1 modified by context/ADDENDUM_01_CITIES_AND_TELEPHONY.md.)
```

## 2. Plan
1. Define SQLAlchemy 2 ORM models (`cities`, `zones`, `wards` with PostGIS `MULTIPOLYGON`, `departments`, `categories`, `subcategories`, `app_config`, `roles`, `users`, `user_profiles`, `otp_codes`, `sessions`) with `city_id` scoping on all city-scoped tables.
2. Update `backend/alembic/env.py` to exclude PostGIS system tables (`spatial_ref_sys`, etc.) and `backend/alembic/script.py.mako` to import `geoalchemy2`, then generate and apply migration `d08cde58aaa9_data_model_v1.py`.
3. Create `backend/seed/categories.json` (11 categories with 8-language `name_i18n` + subcategories) and 4-city seed directories `backend/seed/cities/{IND,BPL,MUM,DEL}/` (`city.json`, `departments.json`, `wards.geojson` marked `data_quality: "synthetic"`, `SOURCES.md`, `helplines.json`, `water_context.json`, `tankers.json`).
4. Implement idempotent `backend/seed/run_seed.py` loading roles, global config, categories, all 4 cities/zones/wards/departments, and 45 demo accounts (`1 super_admin` + `1 admin`, `1 dept_officer`, `3 workers`, `1 tanker driver`, `5 citizens` per city), outputting the table and `docs/DEMO_ACCOUNTS.md`.
5. Run the seeder twice to confirm idempotency, run `ruff` + `pytest` integration tests against hosted Postgres/PostGIS, log results, commit `"T-005: Data model v1"`, and push to `origin main`.

## 3. What changed
### Files created
- `backend/app/db/models/city.py`: `City`, `Zone`, `Ward` (PostGIS `Geometry("MULTIPOLYGON", srid=4326)` + GiST index), and `Department` models.
- `backend/app/db/models/taxonomy.py`: `Category`, `Subcategory`, and `AppConfig` (with global partial unique index when `city_id IS NULL`).
- `backend/app/db/models/user.py`: `Role`, `User`, `UserProfile`, `OtpCode`, and `Session` models.
- `backend/alembic/versions/d08cde58aaa9_data_model_v1.py`: Reversible initial migration enabling `postgis` & `vector` extensions and creating all 12 tables + indexes.
- `backend/seed/categories.json`: All 11 F3 categories + subcategories with 8-language `name_i18n`, SLA hours, priority weights, and base points.
- `backend/seed/cities/{IND,BPL,MUM,DEL}/{city.json,departments.json,wards.geojson,SOURCES.md,helplines.json,water_context.json,tankers.json}`: Per-city seed bundles (36 synthetic demo grid wards total, city-specific water departments like `Delhi Jal Board (DJB)` and `BMC Hydraulic Engineer Department`).
- `backend/seed/run_seed.py`: Idempotent seeder (`python -m seed.run_seed`) creating all roles, config, categories, 4 cities, 12 zones, 36 wards, 44 departments, and 45 demo accounts.
- `docs/DEMO_ACCOUNTS.md`: Generated table of all 45 demo credentials (`DEMO_MODE=true`, OTP `123456`).
- `backend/tests/test_models_and_seed.py`: 4 integration tests verifying 4 seeded cities, PostGIS `ST_Contains` ward lookup + `city_id` isolation, category-department mappings across cities, roles, 45 users/profiles, and `app_config`.

### Files modified
- `backend/app/db/models/__init__.py`: Exported all 12 ORM models for Alembic metadata discovery.
- `backend/alembic/env.py`: Added `EXCLUDED_TABLES` (`spatial_ref_sys`, etc.) `include_object` filter.
- `backend/alembic/script.py.mako`: Added `import geoalchemy2` to migration template.

### Dependencies added
- None (`geoalchemy2`, `pgvector`, `argon2-cffi` installed in T-001).

### Migrations / DB changes
- Applied `d08cde58aaa9` (`data_model_v1`) to hosted Supabase PostgreSQL 17.12 (`alembic upgrade head`).

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "data_model_v1"`: Generated `d08cde58aaa9_data_model_v1.py` cleanly (exit 0).
- `backend\.venv\Scripts\python.exe -m alembic upgrade head`: Applied migration `d08cde58aaa9` cleanly (exit 0).
- `backend\.venv\Scripts\python.exe -m seed.run_seed` (run twice back-to-back): Seeded 4 cities (`IND`, `BPL`, `MUM`, `DEL`), 11 categories, and 45 demo accounts idempotently on both runs and wrote `docs/DEMO_ACCOUNTS.md` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `18 passed in 18.94s` (exit 0).

## 5. Results
- Acceptance criteria:
  - Multi-city `cities` & `city_id` scoping across tables: **PASS**.
  - `make migrate` (`alembic upgrade head`) and `make seed` (`python -m seed.run_seed`) succeed cleanly and idempotently for all 4 cities: **PASS**.
  - PostGIS ward `ST_Contains` geometry queries and category-department mappings verified via integration tests: **PASS**.
- Tests: `18 passed, 0 failed` (`backend/tests/`), `ruff` clean.
- Screenshots / recordings: None (backend/DB task).

## 6. Decisions and assumptions
- Represented ward boundaries as PostGIS `MULTIPOLYGON` (`SRID 4326`) with `ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(...), 4326))` so future real municipal boundaries with multi-part wards import cleanly without schema changes.
- Because real ward GeoJSON files for all 4 cities were not bundled locally, generated contiguous 3x3 synthetic grid wards (`Demo Ward 1..9`) around each city's centre and marked every city and ward `data_quality: "synthetic"` with `SOURCES.md` documentation per Addendum 01 Section 1.4.
- Demo tanker drivers use role `worker` inside the `WATER` department (`*_driver_1`, employee ID `DRV-<CITY>-01`).

## 7. Problems, risks, TODOs
- `demo_complaints.json` (Addendum 01 Section 1.3) will be seeded when the `complaints` table is created in T-011 / expanded in T-047.
- Note for future CI: `test_models_and_seed.py` queries the configured `DATABASE_URL` directly; when Phase 9 finalizes CI (T-045), add a Postgres+PostGIS test container or mark DB integration tests appropriately in `.github/workflows/ci.yml`.

## 8. Next task
- **T-005a: City selector UI & city-aware API middleware (Addendum 01)** — `CityContext` backend middleware (`X-City` header / user city / `DEFAULT_CITY`), top-bar & onboarding city selector (`IND`, `BPL`, `MUM`, `DEL`), GPS nearest-city within 60 km, and "Demo data" badge for synthetic wards.
