# Task T-011: Complaint model and APIs
- Date/time (IST): 2026-12-16 21:40 IST
- Status: completed
- Phase: Phase 2: Complaints Core

## 1. Prompt / instruction executed
```text
Continue. Re-read context/PROGRESS.md and the relevant section of context/PROJECT_CONTEXT.md.
Execute the next incomplete task following all the rules, run the tests, write its log in context/logs/, update context/PROGRESS.md, and give me a short summary.
(Executing T-011 Complaint model and APIs from context/PROJECT_CONTEXT.md F3, F11, Section 7/8, and Section 14.)
```

## 2. Plan
1. Create ORM models (`Complaint`, `ComplaintMedia`, `ComplaintEvent`, `ComplaintLink`) in `backend/app/db/models/complaint.py` with `city_id`, PostGIS `POINT` geometry + GiST index, `pgvector` `VECTOR(384)` + HNSW cosine index, and partial unique `(user_id, idempotency_key)` index.
2. Export models in `backend/app/db/models/__init__.py` and generate + apply Alembic migration `09ce2b1e8160_add_complaint_tables.py` (with explicit `import pgvector.sqlalchemy`).
3. Build Pydantic schemas (`backend/app/schemas/complaints.py`) and service logic (`backend/app/services/complaints.py`) covering `NS-<CITYCODE>-<YYMM>-<6 chars>` unique ticket IDs, PostGIS `ST_Contains` ward resolution within `city_id`, category -> city department & SLA deadline computation, priority score/band initialization, idempotency deduplication, initial `submitted` timeline event, localized submission notification, and `is_anonymous` reporter redaction.
4. Build `/api/v1/complaints` endpoints (`categories`, `POST /`, `GET /`, `GET /track/{ticket_id}`, `GET /{complaint_id}`) in `backend/app/api/v1/complaints.py`, mount in `router.py`, and wire non-anonymous filed/resolved counts into `/users/profile/{username}` stats (`users.py`).
5. Add unit & integration tests (`backend/tests/test_complaints.py`) verifying `ruff`, `check_i18n.py`, and full 42-test backend `pytest` suite.

## 3. What changed
### Files created
- `backend/app/db/models/complaint.py`: `Complaint`, `ComplaintMedia`, `ComplaintEvent`, and `ComplaintLink` SQLAlchemy ORM models.
- `backend/alembic/versions/09ce2b1e8160_add_complaint_tables.py`: Alembic migration adding all 4 tables, PostGIS GiST index, pgvector HNSW index, and partial idempotency unique index.
- `backend/app/schemas/complaints.py`: Pydantic request/response schemas for categories, complaint creation, summary cards, filtered pagination, and detail timelines.
- `backend/app/services/complaints.py`: Ticket ID generator, PostGIS ward resolution (`ST_Contains`), category -> department & SLA engine, priority band helpers, idempotent create, filtered list/sort, and detail hydration with anonymous reporter redaction.
- `backend/app/api/v1/complaints.py`: `/api/v1/complaints` FastAPI routes (`categories`, `create`, `list`, `track/{ticket_id}`, `{complaint_id}`).
- `backend/tests/test_complaints.py`: 4 tests verifying priority bands, 8-language category catalog, PostGIS point-in-polygon ward matching across cities (`IND` vs `MUM`), `NS-<CITY>-<YYMM>-<6 chars>` ticket IDs, SLA override calculation, idempotency keys, pending-account `403` guard, and `is_anonymous` redaction for public vs admin viewers.
- `context/logs/011-complaint-model-and-apis.md`: This task log.

### Files modified
- `backend/app/db/models/__init__.py`: Exported `Complaint`, `ComplaintEvent`, `ComplaintLink`, and `ComplaintMedia`.
- `backend/app/api/v1/router.py`: Mounted `complaints_router`.
- `backend/app/api/v1/users.py`: Updated `get_public_profile` to compute real `complaints_filed` (excluding `is_anonymous=True`) and `complaints_resolved` counts.
- `context/PROGRESS.md`: Marked `T-011` as `completed`.

### Dependencies added
- None (`geoalchemy2` and `pgvector` already installed in `backend/.venv`).

### Migrations / DB changes
- Generated & applied `09ce2b1e8160_add_complaint_tables.py` (`9ea39664dc7f -> 09ce2b1e8160`) on Supabase Postgres (`complaints`, `complaint_events`, `complaint_links`, `complaint_media`).

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\alembic.exe revision --autogenerate -m "add complaint tables"` & `alembic.exe upgrade head`: applied `09ce2b1e8160` cleanly (exit 0).
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (295 keys each)` and `[OK] backend/app/core/locales: 8 locales verified (39 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `42 passed in 393.59s` (exit 0).

## 5. Results
- Acceptance criteria:
  - Creating a complaint resolves the ward via PostGIS `ST_Contains`, assigns city department and SLA (`sla_hours_override` or category default), records initial `submitted` event + localized notification, and formats unique `NS-<CITYCODE>-<YYMM>-<6 chars>` ticket ID: **PASS**.
  - Idempotency key prevents duplicate complaint creation on retry, city scoping isolates `IND` vs `MUM`, pending gate enforces `403`, and `is_anonymous` hides reporter identity from public while exposing it to admins: **PASS**.
- Tests: `42/42` backend `pytest` passing, `ruff` clean, `check_i18n.py` clean.
- Screenshots / recordings: None (backend API & migration task).

## 6. Decisions and assumptions
- Used `pgvector` dimension `384` with `vector_cosine_ops` HNSW index on `complaints.embedding` (ready for Gemini/local/mock embeddings in `T-015`).
- Excluded `is_anonymous=True` complaints from `complaints_filed` / `complaints_resolved` public counters on `/users/profile/{username}` so anonymous reporting never reveals count correlation publicly.
- Kept private EXIF coordinates (`exif_lat`, `exif_lng`) solely at the ORM layer (`ComplaintSummary` never returns them), prepared for `T-012` media EXIF stripping.

## 7. Problems, risks, TODOs
- Alembic autogenerate omitted `import pgvector.sqlalchemy` for `VECTOR(dim=384)`; added manually to `09ce2b1e8160_add_complaint_tables.py` before applying.
- Category-seed test initially referenced guessed codes (`contamination`, `encroachments`); aligned with actual seeded `backend/seed/categories.json` codes (`water_contamination`, `encroachments_land`).

## 8. Next task
- **T-012: Media and voice** — `StorageProvider` adapter (`supabase` | `r2` | `minio` | `local`), `/api/v1/media` presigned/direct uploads (max 5 compressed images, MIME/size checks, EXIF strip on public copy with private EXIF GPS preservation, max 2 min voice note), and frontend image compressor + MediaRecorder voice note component.
