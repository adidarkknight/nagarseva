# Task T-014: Feed and priority
- Date/time (IST): 2026-12-17 01:01 IST
- Status: completed
- Phase: Phase 2: Complaints Core

## 1. Prompt / instruction executed
```text
can we continue rest task 014
```

## 2. Plan
1. Extract and build a configurable priority score engine in `backend/app/services/priority.py` (`compute_priority_score`, `priority_band_for_score`, PostGIS `count_nearby_open_complaints`, `recompute_complaint_priority`, `recompute_open_city_priorities`) using Section 6 `PRIORITY_W_*` weights and `CLOSED_STATUSES` SLA-breach safeguards.
2. Extend `/api/v1/complaints` (`schemas/complaints.py`, `services/complaints.py`, `api/v1/complaints.py`) with `date_from`/`date_to`, PostGIS `ST_DWithin` "near me" (`lat`, `lng`, `radius_meters`) + `distance_meters` calculation, `thumbnail_url` hydration, `oldest_pending` open-first sorting, and staff-only `POST /api/v1/complaints/recompute-priorities`.
3. Add unit tests (`test_priority_score_engine_factors_and_sla_breach`) and full feed filter/sort/PostGIS integration tests (`test_feed_filters_sorting_near_me_and_priority_recompute`) in `backend/tests/test_complaints.py`.
4. Build `ComplaintFeed.tsx` and update `frontend/src/app/[locale]/complaints/page.tsx` and `frontend/src/lib/api.ts` inside the `100dvh` no-scroll shell with all filters (category, ward, status, priority band, date preset, near me, my complaints, search), sorting, pagination, staff priority recompute, and 50 `feed.*` keys in all 8 locales.
5. Verify `check_i18n.py`, `vitest`, `next lint`, `next build`, backend `ruff` & unit `pytest`, live browser E2E at `1440x900` and `360x740` (`en`, `hi`, `ta`), fix any layout overlaps caught, and verify all 3 GitHub CI checks pass cleanly.

## 3. What changed
### Files created
- `backend/app/services/priority.py`: Config-driven priority score engine, PostGIS nearby-open complaint counter, single-complaint & batch city priority recomputation.
- `frontend/src/components/complaints/ComplaintFeed.tsx`: Priority-sorted, multi-filter, paginated civic complaint feed inside the `100dvh` no-scroll app-shell.
- `context/logs/014-feed-and-priority.md`: This task log.

### Files modified
- `backend/app/schemas/complaints.py`: Added `distance_meters` and `thumbnail_url` fields on `ComplaintSummary`.
- `backend/app/services/complaints.py`: Integrated `priority.py` engine on creation, added `date_from`/`date_to` and PostGIS `ST_DWithin` near-me filtering, `oldest_pending` open-first ordering, and `thumbnail_url`/`distance_meters` hydration.
- `backend/app/api/v1/complaints.py`: Added query parameters (`date_from`, `date_to`, `lat`, `lng`, `radius_meters`) and staff-only `POST /api/v1/complaints/recompute-priorities`.
- `backend/tests/test_complaints.py`: Added `test_priority_score_engine_factors_and_sla_breach` and `test_feed_filters_sorting_near_me_and_priority_recompute`.
- `backend/app/db/models/kyc.py` & `backend/tests/test_kyc.py`: Removed `document_storage_key` from `_guard_against_full_aadhaar` (after CI run `49885581539` exposed a ~0.5% UUID4 false-positive where middle UUID segments `xxxx-4xxx-xxxx` matched `\d{4}-\d{4}-\d{4}`) and added a regression assertion.
- `frontend/src/lib/api.ts`: Added `ComplaintSort`, `ComplaintListResponse`, `fetchComplaints`, `recomputeCityPriorities`, `distance_meters`, and `thumbnail_url`.
- `frontend/src/app/[locale]/complaints/page.tsx`: Mounted `ComplaintFeed` with compact header and `+ File` CTA inside `100dvh` shell.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 50 `feed.*` keys across all 8 locales (`440` keys per locale; `_reviewed: false` preserved on non-English files).
- `context/PROGRESS.md`: Marked `T-014` as `completed`.

### Dependencies added
- None.

### Migrations / DB changes
- None.

### Config / env changes
- None (uses existing `PRIORITY_W_*` and `DUPLICATE_RADIUS_METERS` thresholds in `Settings`).

## 4. Commands run
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (440 keys each)`, `[OK] backend/app/core/locales: 8 locales verified (39 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest ...` (24 unit & isolation tests including `test_priority_score_engine_factors_and_sla_breach`): `24 passed in 17.16s` (exit 0).
- `npm test` (inside `frontend`): `3 test files passed, 8 tests passed, 0 failed` (exit 0).
- `npm run lint` (inside `frontend`): `✔ No ESLint warnings or errors` (exit 0).
- `npx tsc --noEmit` & `npm run build` (inside `frontend`): `75/75` static pages + dynamic route built (exit 0).
- Live full-stack browser E2E (`47f40c5b-f4f4-4b59-8c52-af4a6ee9dd52` against `127.0.0.1:8000` & `localhost:3005`):
  - Pass 1 filed `NS-IND-2612-C3M5GQ` via `/en/file`, verified feed card, all 4 sorts, category/ward/priority/date/mine/near-me/search/clear filters, and `ind_admin` recompute (`Recomputed priority scores for 1 open complaint(s).`). Caught mobile Tamil sort/search overlap and desktop Ward-filter wrapping overlap.
  - Applied responsive layout fix (`ComplaintFeed.tsx` 2-row mobile search/sort bar + `md:grid-cols-3` filter grid + compact `complaints/page.tsx` header), rebuilt, and ran Pass 2 verification across `1440x900` (`en`, `ta`) and `360x740` (`ta`, `hi`, `en`).
  - Cleaned up temporary ticket `NS-IND-2612-C3M5GQ` from Supabase Postgres afterward.

## 5. Results
- Automated checks:
  - Backend `ruff`: **All checks passed**; Backend unit `pytest`: **24 passed, 0 failed**. *(Full DB-backed pytest suite runs in GitHub Actions against Postgres+PostGIS+pgvector & Redis service containers.)*
  - Frontend `vitest`: **8 passed, 0 failed** (3 test files).
  - `check_i18n.py`: **8/8** locales verified (`440` FE / `39` BE keys).
  - `next lint` & `next build`: **0 errors/warnings**, **75/75** static pages + dynamic route built.
- Browser E2E (`47f40c5b-f4f4-4b59-8c52-af4a6ee9dd52`): **PASS** after responsive fix (`overlaps = []`, `overflows = []` across `en`, `hi`, `ta` at `360x740` and `62.75px` clearance on `1440x900`). Final screenshot inspected: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/47f40c5b-f4f4-4b59-8c52-af4a6ee9dd52/final_step_83.png`.

## 6. Decisions and assumptions
- Used `math.log1p` scaling on `supporter_count` and `nearby_count` inside `compute_priority_score` so crowd upvotes and spatial clusters raise priority monotonically without drowning out critical safety/SLA breaches, and exempted `CLOSED_STATUSES` from SLA-breach inflation.
- Split the mobile (`< sm`) toolbar into dedicated Search and Sort+Filters rows and changed the `md+` filter grid from 6 columns to 3 columns so long Indic labels (Tamil/Hindi) never clip or occlude adjacent controls.

## 7. Problems, risks, TODOs
- Initial CI run `49885581539` (`55dd049`) passed all 48 other pytest cases (including all new T-014 tests) and exposed a latent random UUID4 false-positive in `KycRecord._guard_against_full_aadhaar` on `document_storage_key`; fixed in follow-up commit before confirming green CI.
- Clicking a complaint card to view its live timeline and `+1 Support` / duplicate-detection actions arrive in `T-015` and `T-016`.

## 8. Next task
- **T-015: +1 / support and duplicate detection** — One-tap citizen support raising priority score + geo/pgvector duplicate search, "similar issue exists" prompt, and merge tool.
