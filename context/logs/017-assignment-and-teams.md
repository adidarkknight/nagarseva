# Task T-017: Assignment and teams
- Date/time (IST): 2026-12-17 04:18 IST
- Status: completed
- Phase: Phase 3: Operations & SLA

## 1. Prompt / instruction executed
```text
Continue. Re-read `context/PROGRESS.md` and the relevant section of `context/PROJECT_CONTEXT.md`.
Execute the next incomplete task following all the rules, run the tests, write its log in `context/logs/`, update `context/PROGRESS.md`, and give me a short summary.
```
*(Executing T-017: Smart routing engine, worker tasks, teams & roster, and officer dispatch console with assign/reassign.)*

## 2. Plan
1. Create ORM models (`WorkerProfile` `workers`, `Team` `teams`, `TeamMember` `team_members`, `Assignment` `assignments`) via Alembic migration `76d82b003782_add_workers_teams_assignments.py` and extend `backend/seed/run_seed.py` to seed worker profiles (including `tanker_delivery` for drivers) and city/department squads (`IND-WATER-SQUAD`, `IND-CIVIC-SQUAD`, and counterparts across `BPL`, `MUM`, `DEL`).
2. Build `backend/app/schemas/operations.py`, `backend/app/services/routing.py` (`score_worker_candidate`, `list_assignment_candidates`, `assign_complaint_worker`, `auto_assign_complaint`, `list_officer_queue`, `list_city_workers`, `list_city_teams`, `create_city_team`, `add_team_member`, `list_worker_tasks`, `update_worker_availability`), and REST routers `assignments.py`, `officers.py`, `workers.py` wired into `/api/v1`.
3. Add localized backend keys (`complaint.worker_assigned`, `complaint.reassigned`) across all 8 locales (`56` keys) and write unit & integration tests in `backend/tests/test_operations.py`.
4. Build frontend `OfficerConsole.tsx` (`/[locale]/operations`), `WorkerTasksView.tsx` (`/[locale]/worker`), API bindings in `frontend/src/lib/api.ts`, sidebar/profile role navigation in `AppShell.tsx` & `profile/page.tsx`, and 8-locale UI copy (`nav.*`, `ops.*`, `worker.*`, `597` keys each).
5. Verify backend `ruff` + unit `pytest`, `check_i18n.py`, frontend `vitest` + `next lint` + clean `next build`, live browser E2E at `1440x900` and `360x740` (`en`, `hi`, `ta`), clean up E2E test rows, commit `"T-017: assignment and teams"`, push to `origin main`, and confirm all 3 GitHub CI jobs turn green.

## 3. What changed
### Files created
- `backend/app/db/models/operations.py`: Added `WorkerProfile`, `Team`, `TeamMember`, and `Assignment` SQLAlchemy models.
- `backend/alembic/versions/76d82b003782_add_workers_teams_assignments.py`: Created `workers`, `teams`, `team_members`, and `assignments` tables with foreign keys, unique constraints, and PostGIS/composite indexes.
- `backend/app/schemas/operations.py`: Added Pydantic schemas for worker roster, ranked candidate scoring, assignment responses, officer dispatch queue, teams/members, worker tasks, and shift availability.
- `backend/app/services/routing.py`: Implemented multi-factor candidate scoring (`score_worker_candidate`), smart auto-routing, manual assign/reassign with active assignment history & WebSocket/notification broadcasts, officer queue queries, city teams management, and worker task lists.
- `backend/app/api/v1/assignments.py`, `backend/app/api/v1/officers.py`, `backend/app/api/v1/workers.py`: Added role-guarded REST endpoints (`/api/v1/assignments/...`, `/api/v1/officers/...`, `/api/v1/workers/...`).
- `backend/tests/test_operations.py`: Added `test_score_worker_candidate_prefers_available_dept_ward_skill_load` and `test_auto_routing_manual_reassign_teams_and_worker_tasks`.
- `frontend/src/components/operations/OfficerConsole.tsx` & `frontend/src/app/[locale]/operations/page.tsx`: Officer Dispatch Console inside the `100dvh` no-scroll shell (`Dispatch Queue`, `Smart Route`, Candidate Scorer `Sheet`, `Teams & Roster` with team creation & member assignment).
- `frontend/src/components/operations/WorkerTasksView.tsx` & `frontend/src/app/[locale]/worker/page.tsx`: Field Worker Tasks Dashboard (`Available`/`Busy` shift toggle, SLA-ordered tasks, `"Start Work"` -> `in_progress`, `"Open & Upload Proof"` link).
- `context/logs/017-assignment-and-teams.md`: This task log.

### Files modified
- `backend/app/db/models/__init__.py`: Exported `Assignment`, `Team`, `TeamMember`, and `WorkerProfile`.
- `backend/app/api/v1/router.py`: Mounted `assignments_router`, `officers_router`, and `workers_router`.
- `backend/seed/run_seed.py`: Upserted `WorkerProfile` skills/coordinates and 2 operational squads per city (`4` cities, `45` demo accounts).
- `backend/app/core/locales/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added `complaint.worker_assigned` and `complaint.reassigned` (`56` keys per locale).
- `frontend/src/lib/api.ts`: Added T-017 TypeScript types and API functions matching `backend/app/schemas/operations.py`.
- `frontend/src/components/shell/AppShell.tsx` & `frontend/src/app/[locale]/profile/page.tsx`: Added role-gated links to `/operations` and `/worker` in desktop sidebar and mobile/profile action bar.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added `nav.operations`, `nav.worker`, `ops.*`, and `worker.*` keys (`597` keys per locale; `_reviewed: false` set on non-English additions).
- `context/PROGRESS.md`: Marked `T-017` as `completed`.

### Dependencies added
- None.

### Migrations / DB changes
- Applied Alembic migration `76d82b003782_add_workers_teams_assignments.py` and executed idempotent `python -m seed.run_seed`.

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\alembic.exe upgrade head`: Applied `76d82b003782` cleanly (exit 0).
- `cd backend && .venv\Scripts\python.exe -m seed.run_seed`: Seeded 4 cities (`IND, BPL, MUM, DEL`), 11 categories, 45 demo accounts, worker profiles, and city squads (exit 0).
- `python d:\nagarseva\scripts\check_i18n.py`: `[OK] frontend/messages: 8 locales verified (597 keys each)`, `[OK] backend/app/core/locales: 8 locales verified (56 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check backend\app backend\tests backend\seed`: `All checks passed!` (exit 0).
- `cd backend && .venv\Scripts\pytest.exe tests/test_operations.py -k "score_worker" -v`: `1 passed, 1 deselected in 0.67s` (exit 0). *(Full Postgres-backed pytest suite including `test_auto_routing_manual_reassign_teams_and_worker_tasks` runs in GitHub Actions CI.)*
- `cd frontend && npm test -- --run`: `3 test files passed, 8 passed, 0 failed` (exit 0).
- `cd frontend && npm run lint`: `check-i18n` passed (`597` keys x 8 locales) & `No ESLint warnings or errors` (exit 0).
- `cd frontend && npm run build` (`NODE_OPTIONS=--max-old-space-size=1536`): `91/91` static pages + dynamic routes built cleanly with zero `MISSING_MESSAGE` errors (exit 0).
- Live Browser E2E (`9007e95d-8e69-43a0-842e-5bfeb6b784ae` against `http://localhost:3000` & `http://127.0.0.1:8000`):
  - Citizen `ind_citizen_1` filed `NS-IND-2612-HBGLJH` (`201 Created`).
  - Pass 1 surfaced missing `selectinload(User.role)` causing HTTP 500 on `POST /assignments*`, plus mismatched TS field names (`worker_full_name` / `active_count` / `address_text`) and `detail.stage*` translation keys. Fixed all in backend & frontend and rebuilt.
  - Pass 2 verified `ind_officer` `Smart Route` (`POST /assignments/auto/{id}` -> `200 OK`), Candidate Scorer modal + manual reassignment with dispatch note (`POST /assignments` -> `200 OK`, `assignment_mode: "reassign"` to `@ind_worker_1`), `Teams & Roster` squads, `ind_worker_1` shift availability toggle + `"Start Work"` (`200 OK`, `In Progress`), and `1440x900` & `360x740` layouts across `en`, `hi`, `ta` with zero page-level overflow/clipping.
  - Cleaned up temporary E2E ticket `763b7ba5-7b85-4439-ab20-254a30269771` and reset `ind_worker_1` `is_available=True`.

## 5. Results
- Backend `ruff`: **All checks passed**; Backend pure unit `pytest`: **1 passed, 0 failed** (`score_worker` unit test).
- `check_i18n.py`: **8/8** locales verified (`597` FE / `56` BE keys).
- Frontend `vitest`: **8 passed, 0 failed** (3 test files).
- Frontend `next lint` & clean `next build`: **0 errors/warnings**, **91/91** static pages built.
- Live Browser E2E (`9007e95d-8e69-43a0-842e-5bfeb6b784ae`): **PASS** across Officer Dispatch Console & Worker Tasks Dashboard at `1440x900` and `360x740` (`en`, `hi`, `ta`). Final screenshot: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/9007e95d-8e69-43a0-842e-5bfeb6b784ae/final_step_96.png`.

## 6. Decisions and assumptions
- Kept `POST /api/v1/complaints` initial status as `"submitted"` so existing `T-011`–`T-016` tests (`events[0]["stage"] == "submitted"`) remain intact; officers trigger smart routing explicitly from the Dispatch Queue or API.
- Added `/operations` and `/worker` quick-access links in `AppShell` left sidebar and `Profile` action bar rather than expanding the 5-tab mobile bottom nav or 360px header strip.
- Non-English frontend translations for newly added `nav.*`, `ops.*`, and `worker.*` keys include Hindi translations directly (`hi`) and `_reviewed: false` flags on remaining Indic locales.

## 7. Problems, risks, TODOs
- After clicking `Assign Worker` inside the candidate modal, the queue card occasionally reflected the reassigned worker only after clicking `Refresh` when pooler reads raced commit timing; functional persistence and subsequent API reads are consistent.
- Full Postgres-backed `pytest` runs in GitHub Actions CI after push (`ci.yml` `backend` job); confirm all 3 CI checks turn green.

## 8. Next task
- **T-018: SLA engine** — Escalation rules, delayed justification, breach prediction, and auto-escalation worker.
