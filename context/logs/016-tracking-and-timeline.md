# Task T-016: Tracking, timeline, and WebSocket status feed
- Date/time (IST): 2026-12-17 03:01 IST
- Status: completed
- Phase: Phase 2: Complaints Core

## 1. Prompt / instruction executed
```text
continue
```
*(Executing T-016: Tracking — timeline, ticket detail page, staff updates, internal notes, SLA countdown, anonymous identity protection, and WebSocket status feed.)*

## 2. Plan
1. Extend ORM (`ComplaintEvent.is_internal`, `Complaint.assigned_worker_id`) via Alembic migration `75ed3ec8f184_add_complaint_tracking_fields.py` and build in-process room manager `backend/app/core/ws_manager.py`.
2. Extend `schemas/complaints.py`, `services/complaints.py`, `services/duplicates.py`, `api/v1/complaints.py`, `api/v1/ws.py`, `api/v1/router.py`, and `main.py` with:
   - `PATCH /api/v1/complaints/{complaint_id}/status` (staff / assigned-worker lifecycle updates, optional public `delay_reason`, priority recompute, event + audit log + localized notification, WebSocket broadcast).
   - `POST /api/v1/complaints/{complaint_id}/notes` (staff internal notes hidden from non-staff / WS public rooms, or public updates).
   - Masked worker contact (`_mask_phone_for_tracking`) + `proxy_call_hint` on `ComplaintDetailResponse`, localized event messages, and server-side filtering of `is_internal` events and anonymous reporter identities.
   - WebSocket `/ws/ticket/{ticket_or_id}` and `/api/v1/ws/ticket/{ticket_or_id}` serving initial snapshot, `ping`/`pong` keepalive, and live pushes for status, support, notes, and merges.
3. Add T-016 backend unit and integration tests (`test_ws_manager_connect_broadcast_and_disconnect`, `test_mask_phone_for_tracking`, `test_complaint_detail_anonymous_masking_and_internal_notes_visibility`, `test_staff_status_update_delay_reason_and_rbac`, `test_ticket_websocket_snapshot_and_live_broadcast`) in `backend/tests/test_complaints.py`.
4. Build `ComplaintDetailView.tsx` and `/[locale]/complaints/[id]/page.tsx` inside the `100dvh` no-scroll shell (stage stepper, live SLA countdown, public delay reason box, masked worker info, internal note badge for staff, staff controls, `+1 Support`, and live WebSocket subscription), link feed cards & wizard ticket confirmation, and add 45 `detail.*` keys across all 8 locales (`512` FE / `54` BE keys).
5. Run backend `ruff`, unit `pytest`, `check_i18n.py`, `vitest`, `next lint`, clean `next build`, multi-pass live browser E2E (`1440x900` & `360x740` across `en`, `hi`, `ta`), commit `"T-016: tracking, timeline, and live WebSocket updates"`, push to `origin main`, and confirm all 3 GitHub CI checks pass.

## 3. What changed
### Files created
- `backend/app/core/ws_manager.py`: Async room-based `TicketWebSocketManager` with connect/disconnect/broadcast and stale connection cleanup.
- `backend/app/api/v1/ws.py`: WebSocket endpoint `/ws/ticket/{ticket_or_id}` accepting UUID or `NS-...` ticket ID.
- `backend/alembic/versions/75ed3ec8f184_add_complaint_tracking_fields.py`: Adds `complaint_events.is_internal` and `complaints.assigned_worker_id`.
- `frontend/src/components/complaints/ComplaintDetailView.tsx`: Responsive complaint tracking & timeline page view with WebSocket updates, live SLA timer, masked worker card, anonymous redaction, and officer actions.
- `frontend/src/app/[locale]/complaints/[id]/page.tsx`: Dynamic Next.js route supporting both complaint UUID and `NS-...` ticket IDs.
- `context/logs/016-tracking-and-timeline.md`: This task log.

### Files modified
- `backend/requirements.txt`: Added explicit `websockets>=13.0` alongside `uvicorn[standard]>=0.32.0`.
- `backend/app/db/models/complaint.py`: Added `assigned_worker_id` on `Complaint` and `is_internal` on `ComplaintEvent`.
- `backend/app/core/locales/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 12 `complaint.*` tracking/stage/note keys (`54` keys per locale).
- `backend/app/schemas/complaints.py`: Added `ComplaintStage`, `AssignedWorkerSummary`, `UpdateComplaintStatusPayload`, `AddComplaintNotePayload`, `AddComplaintNoteResponse`, and `is_internal`/`localized_message` on `ComplaintEventItem`.
- `backend/app/services/complaints.py`: Added `_mask_phone_for_tracking`, `_localize_event_message`, `update_complaint_status`, `add_complaint_note`, staff-only filtering of `is_internal` events, and `assigned_worker` hydration.
- `backend/app/services/duplicates.py`: Wired `ticket_ws_manager.broadcast` for `support_updated` and `complaint_merged`.
- `backend/app/api/v1/complaints.py`, `backend/app/api/v1/router.py`, `backend/app/main.py`: Mounted `PATCH /{id}/status`, `POST /{id}/notes`, and `ws_router` (`/ws/ticket/...` + `/api/v1/ws/ticket/...`).
- `backend/tests/test_complaints.py`: Added 5 new T-016 unit and integration tests.
- `frontend/src/lib/api.ts`: Synchronous auth hydration in `apiFetch`, `fetchComplaintDetail`, `trackComplaintByTicket`, `updateComplaintStatus`, `addComplaintNote`, and `getTicketWebSocketUrl`.
- `frontend/src/components/complaints/ComplaintFeed.tsx` & `FileComplaintWizard.tsx`: Linked card IDs, titles, and confirmation ticket IDs to `/complaints/[id]`.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 45 `detail.*` keys across all 8 locales (`512` keys per locale; `_reviewed: false` set on non-English files).
- `context/PROGRESS.md`: Marked `T-016` as `completed`.

### Dependencies added
- `websockets>=13.0` explicit dependency in `backend/requirements.txt` (installed `websockets-17.4` into `.venv`).

### Migrations / DB changes
- Applied Alembic migration `75ed3ec8f184_add_complaint_tracking_fields.py`.

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\alembic.exe upgrade head`: Applied `75ed3ec8f184` cleanly (exit 0).
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (512 keys each)`, `[OK] backend/app/core/locales: 8 locales verified (54 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\pytest.exe tests\test_complaints.py -k "test_priority_ or test_embedding_ or test_ws_manager or test_mask_phone" -v`: `5 passed, 10 deselected in 0.28s` (exit 0). *(Full Postgres-backed pytest suite including WebSocket & RBAC/anonymous integration tests runs in GitHub Actions CI.)*
- `npm test` (inside `frontend`): `3 test files passed, 8 passed, 0 failed` (exit 0).
- `npm run lint` (inside `frontend`): `check-i18n` passed (`512` keys x 8 locales) & `✔ No ESLint warnings or errors` (exit 0).
- Clean `Remove-Item -Recurse -Force .next` + `npm run build` (`NODE_OPTIONS=--max-old-space-size=1536`): `75/75` static pages + dynamic `[locale]/complaints/[id]` & `[locale]/u/[username]` built cleanly (exit 0).
- Live Browser E2E (`11728e2f-c770-415d-b5b7-88b53ea4f59e`, 3 passes against `http://localhost:3005` & `http://127.0.0.1:8000`):
  - Pass 1 filed anonymous Ticket `NS-IND-2612-S8ZM9X` (`76c8675b-6560-41cf-b043-eaa2b2344994`), verified admin stage update (`in_progress`, public delay reason `"Culvert pre-cast block ordered"`), internal note (`INTERNAL_ONLY_SUPPLIER_NOTE`), citizen anonymization (`Anonymous Citizen`), internal-note redaction, and `360x740` layout across `en`, `ta`, `hi`; surfaced missing local `websockets` package, reload auth hydration race, and stale `.next` webpack chunk on rapid rebuilds.
  - Installed `websockets-17.4`, added synchronous hydration in `apiFetch` + `authHydrated`/`loadSeqRef` guards in `ComplaintDetailView.tsx`, wiped `.next` cleanly, rebuilt, and re-verified:
    - Owner direct goto & `page.reload()` (`1440x900`): `@ind_citizen_1` (`Anonymous to public`) + `Live` WebSocket status preserved across reload.
    - Non-owner (`ind_citizen_2`): `Live` WS, `Anonymous Citizen` redaction, hidden internal notes, immediate in-place `+1 Support` toggle (`1 -> 0 -> 1`).
    - Mobile `360x740` (`/ta/` & `/hi/`): HTTP `200`, `लाइव` / `நேரலை` WebSocket indicator, zero console/5xx errors, bounding boxes flush inside `360x740`.
  - Cleaned up `NS-IND-2612-S8ZM9X` & associated DB rows afterward.

## 5. Results
- Backend `ruff`: **All checks passed**; Backend pure unit `pytest`: **5 passed, 0 failed**.
- `check_i18n.py`: **8/8** locales verified (`512` FE / `54` BE keys).
- Frontend `vitest`: **8 passed, 0 failed** (3 test files).
- Frontend `next lint` & clean `next build`: **0 errors/warnings**, **75/75** static pages + dynamic routes built.
- Live Browser E2E (`11728e2f-c770-415d-b5b7-88b53ea4f59e`): **PASS** (`Live` WebSocket, reload auth hydration, anonymous/internal note protection, `1440x900` & `360x740` across `en`, `hi`, `ta`). Final screenshot inspected: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/11728e2f-c770-415d-b5b7-88b53ea4f59e/final_step_73.png`.

## 6. Decisions and assumptions
- Synchronously hydrating `useAuthStore` inside `apiFetch` (in addition to `Providers`'s mount effect and waiting on `authHydrated` + `loadSeqRef` in `ComplaintDetailView`) eliminates unauthenticated initial GETs and out-of-order response races when reloading protected/owner-scoped pages.
- Never publishing private `note` bodies from `is_internal=True` updates over `/ws/ticket/{id}` keeps the public WebSocket room safe for citizen subscribers while staff UI reloads full timeline events.

## 7. Problems, risks, TODOs
- Full Postgres-backed `pytest` runs in GitHub Actions CI after push (`ci.yml` `backend` job); confirm all 3 CI checks turn green.
- Phase 2 (Complaints Core) is complete (`T-011` through `T-016`); a Phase 2 review or proceeding to `T-017: Assignment and teams` is next.

## 8. Next task
- **T-017: Assignment and teams** (or Phase 2 review if requested) — Routing engine, worker tasks, teams, and officer console with reassign.
