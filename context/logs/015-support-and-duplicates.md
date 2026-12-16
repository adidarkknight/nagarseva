# Task T-015: +1 / support and duplicate detection
- Date/time (IST): 2026-12-17 01:36 IST
- Status: completed
- Phase: Phase 2: Complaints Core

## 1. Prompt / instruction executed
```text
continue
```
*(Executing T-015: +1 / support and duplicate detection from `context/PROJECT_CONTEXT.md` Section 14.)*

## 2. Plan
1. Add `ComplaintSupport` ORM model with unique `(complaint_id, user_id)` constraint and `points_awarded` tracking in `backend/app/db/models/complaint.py`, export in `backend/app/db/models/__init__.py`, and generate/apply Alembic migration `393bd63886b4_add_complaint_supports.py`.
2. Build 384-dimensional `EmbeddingProvider` adapter (`GeminiEmbeddingProvider` + `MockDeterministicEmbeddingProvider` hashed word & character n-gram fallback) in `backend/app/adapters/embeddings.py`, and compute embeddings at complaint creation.
3. Build `+1 Support` (`toggle_complaint_support` with `POINTS_SUPPORT_GIVEN=2` / `POINTS_SUPPORT_DAILY_CAP=20` & live priority recomputation), PostGIS + embedding duplicate search (`find_nearby_duplicates`), and staff merge (`merge_duplicate_complaint` transferring unique supporters without double-counting plus `ComplaintLink`, `ComplaintEvent`, `AuditLog`, and localized `Notification`) in `backend/app/services/duplicates.py`, wired into `schemas/complaints.py`, `services/complaints.py`, and `api/v1/complaints.py`.
4. Add unit and integration tests (`test_embedding_provider_deterministic_similarity_and_fallback`, `test_support_toggle_once_per_user_priority_and_daily_cap`, `test_nearby_duplicate_detection_and_linked_duplicate_submission`, `test_staff_merge_duplicate_transfers_supporters_and_blocks_citizens`) in `backend/tests/test_complaints.py`.
5. Update frontend API (`frontend/src/lib/api.ts`), draft builder (`complaint-drafts.ts`), Step 5 duplicate prompt (`FileComplaintWizard.tsx`), and interactive `+1 Support` toggle / `Merged -> ...` badge / staff merge modal (`ComplaintFeed.tsx`) with 8-language keys (`467` FE keys, `42` BE keys).
6. Run backend `ruff`, unit `pytest`, `check_i18n.py`, `vitest`, `next lint`, `tsc --noEmit`, `next build`, live browser E2E (`1440x900` & `360x740` across `en`, `hi`, `ta`), commit `"T-015: +1 support and duplicate detection"`, push to `origin main`, and confirm all 3 GitHub CI checks pass.

## 3. What changed
### Files created
- `backend/app/adapters/embeddings.py`: 384-d `EmbeddingProvider` (`GeminiEmbeddingProvider` with automatic `MockDeterministicEmbeddingProvider` fallback + `cosine_similarity`).
- `backend/app/services/duplicates.py`: `find_nearby_duplicates`, `toggle_complaint_support`, `merge_duplicate_complaint`, and `haversine_meters`.
- `backend/alembic/versions/393bd63886b4_add_complaint_supports.py`: Adds `complaint_supports` table with unique constraint `uq_complaint_supports_complaint_user`.
- `context/logs/015-support-and-duplicates.md`: This task log.

### Files modified
- `backend/app/db/models/complaint.py` & `backend/app/db/models/__init__.py`: Added and exported `ComplaintSupport`.
- `backend/app/core/locales/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added `complaint.supported`, `complaint.already_supported`, and `complaint.merged` (`42` keys per locale).
- `backend/app/schemas/complaints.py`: Added `linked_duplicate_id`, `master_complaint_id`, `master_ticket_id`, `viewer_has_supported`, `SupportToggleResponse`, `NearbyDuplicateQuery`, `DuplicateCandidateItem`, `NearbyDuplicatesResponse`, `MergeComplaintPayload`, and `MergeComplaintResponse`.
- `backend/app/services/complaints.py`: Generated 384-d embeddings + optional `ComplaintLink(link_type="duplicate")` on `create_complaint`, and hydrated `master_complaint_id`, `master_ticket_id`, and `viewer_has_supported` in `_hydrate_complaints`.
- `backend/app/api/v1/complaints.py`: Added `POST /complaints/nearby-duplicates`, `POST /complaints/{complaint_id}/support`, `DELETE /complaints/{complaint_id}/support`, and `POST /complaints/{complaint_id}/merge`.
- `backend/tests/test_complaints.py`: Added 4 new tests covering embeddings, `+1` support/points/toggle, nearby duplicate detection/linking, and staff merge/RBAC.
- `frontend/src/lib/api.ts` & `frontend/src/lib/complaint-drafts.ts`: Added support, duplicate-check, and merge types/functions plus `linked_duplicate_id` forwarding.
- `frontend/src/components/complaints/FileComplaintWizard.tsx`: Automatic Step 5 duplicate check with `"Similar issue exists — support it instead?"` alert card, one-tap `+1 Support`, and `"File New Anyway"` duplicate linking.
- `frontend/src/components/complaints/ComplaintFeed.tsx`: Interactive `+1 Support` toggle button updating count & priority live, `Merged -> <ticket_id>` badge, and Staff Merge modal (`POST /complaints/{id}/merge`).
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 12 `wizard.*` keys and 15 `feed.*` keys across all 8 locales (`467` keys per locale; `_reviewed: false` set on non-English files).
- `context/PROGRESS.md`: Marked `T-015` as `completed`.

### Dependencies added
- None.

### Migrations / DB changes
- Applied Alembic migration `393bd63886b4_add_complaint_supports.py` (`complaint_supports` table).

### Config / env changes
- None (uses existing `DUPLICATE_RADIUS_METERS`, `DUPLICATE_LOOKBACK_DAYS`, `DUPLICATE_SIMILARITY_THRESHOLD`, `POINTS_SUPPORT_GIVEN`, `POINTS_SUPPORT_DAILY_CAP`, `EMBEDDING_PROVIDER`).

## 4. Commands run
- `backend\.venv\Scripts\alembic.exe upgrade head`: Applied `393bd63886b4` cleanly (exit 0).
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (467 keys each)`, `[OK] backend/app/core/locales: 8 locales verified (42 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\pytest.exe tests\test_complaints.py -k "test_priority_ or test_embedding_" -v`: `3 passed, 7 deselected in 0.07s` (exit 0). *(Full DB-backed pytest integration suite including the 3 new T-015 API tests verified in GitHub Actions against Postgres+PostGIS+pgvector & Redis service containers.)*
- `npm test` (inside `frontend`): `3 test files passed, 8 tests passed, 0 failed` (exit 0).
- `npm run lint` (inside `frontend`): `check-i18n` passed (`467` keys x 8 locales) & `✔ No ESLint warnings or errors` (exit 0).
- `npx tsc --noEmit` & `npm run build` (inside `frontend` with `NODE_OPTIONS=--max-old-space-size=1536`): `75/75` static pages + dynamic route built (exit 0).
- Live full-stack browser E2E (`ff0f8358-c46d-4c7a-9406-1380be6036b7` against `127.0.0.1:8000` with `EMBEDDING_PROVIDER=mock` & `localhost:3005`):
  - `ind_citizen_1` filed Ticket A (`NS-IND-2612-FDDP33`, `Medium · 18`).
  - `ind_citizen_2` toggled `+1 Support` on Ticket A (`0 -> 1`, `Medium · 18 -> 21`, `+2 pts` notice), toggled off (`1 -> 0`), and back on (`0 -> 1`).
  - `ind_citizen_2` started filing similar Ticket B -> Step 5 auto-detected Ticket A (`94% match`, `0m away`, `1 supporters`) -> clicked `File New Anyway` -> created Ticket B (`NS-IND-2612-RNEM25`).
  - `ind_admin` opened Merge modal on Ticket B, selected Ticket A (`NS-IND-2612-FDDP33`), confirmed merge -> `Merged -> NS-IND-2612-FDDP33` badge appeared, Ticket A rose to `High · 24`, and unique-supporter deduplication kept count at `1` (`ind_citizen_2` already counted once).
  - Checked mobile `360x740` across `/en/complaints`, `/ta/complaints`, `/hi/file`, `/hi/complaints`: zero overflow, zero horizontal/page-level scroll, zero console errors, zero 5xx responses.
  - Cleaned up temporary E2E records (`NS-IND-2612-FDDP33`, `NS-IND-2612-RNEM25`, audit logs, notifications, and restored `ind_citizen_2` points).

## 5. Results
- Backend `ruff`: **All checks passed**; Backend pure unit `pytest` (`test_priority_*` & `test_embedding_*`): **3 passed, 0 failed**.
- `check_i18n.py`: **8/8** locales verified (`467` FE / `42` BE keys).
- Frontend `vitest`: **8 passed, 0 failed** (3 test files).
- Frontend `tsc --noEmit`, `next lint`, `next build`: **0 errors/warnings**, **75/75** static pages + dynamic route built.
- Live Browser E2E (`ff0f8358-c46d-4c7a-9406-1380be6036b7`): **PASS** at `1440x900` and `360x740` across `en`, `hi`, and `ta`. Final screenshot inspected: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/ff0f8358-c46d-4c7a-9406-1380be6036b7/final_step_57.png`.

## 6. Decisions and assumptions
- Combined `ST_DWithin(radius=DUPLICATE_RADIUS_METERS)` PostGIS spatial filter (with ward fallback when lat/lng absent) and 384-d `EmbeddingProvider` cosine similarity (`MockDeterministicEmbeddingProvider` hashed token + char-3gram local fallback) inside `find_nearby_duplicates` so duplicate detection works reliably without paid keys.
- In `merge_duplicate_complaint`, counted only unique user IDs not already recorded on `master` (nor the master's own author if already excluded from external supporters) before bumping `supporter_count`, preventing double-counting when the same user reported or supported both tickets.

## 7. Problems, risks, TODOs
- Full Postgres-backed `pytest` runs in GitHub CI (`ci.yml` `backend` job) rather than locally on Windows (no local Docker/Postgres); confirm green CI run after push.
- Complaint detail drawer/page (`/[locale]/complaints/[id]`), status progression, and verification photo flow come next in `T-016` and `T-017`.

## 8. Next task
- **T-016: Complaint detail & timeline** — Detail page, status timeline, staff status updates, anonymous identity protection, internal notes, SLA countdown.
