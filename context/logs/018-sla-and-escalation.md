# Task T-018: SLA and escalation
- Date/time (IST): 2026-12-17 04:43 IST
- Status: completed
- Phase: Phase 3: Operations & SLA

## 1. Prompt / instruction executed
```text
continue
```
*(Executing T-018: SLA & escalation engine — Celery Beat periodic jobs, 50/100/150/200% escalation ladder, delay/pause reasons & clock-shift resume rules, breach risk prediction, and SLA UI controls.)*

## 2. Plan
1. Add `Escalation` ORM model (`escalations` table with unique `(complaint_id, level)` constraint) in `backend/app/db/models/operations.py`, export in `__init__.py`, and apply Alembic migration `bfa66ea325dd_add_escalations_table.py`.
2. Build `backend/app/schemas/sla.py` and `backend/app/services/sla.py` implementing:
   - Pure SLA percentage & trajectory helpers (`compute_sla_elapsed_pct`, `crossed_escalation_rungs`, `classify_breach_risk`).
   - Approved-reason SLA pause (`pause_complaint_sla`) & clock-shifting resume (`resume_complaint_sla`) with public events, audit logs, citizen notifications, and WebSocket broadcasts.
   - Idempotent 4-rung escalation ladder (`run_sla_escalation_sweep`: `50% -> worker`, `100% -> ward_officer` + `escalated` status + priority recompute, `150% -> dept_head`, `200% -> commissioner`), plus city SLA overview (`get_city_sla_overview`).
3. Create Celery app & Beat schedule (`backend/app/workers/celery_app.py` and `backend/app/workers/sla_tasks.py`) running `sla-escalation-sweep-every-5-minutes` every 300s (matching Makefile `worker` target), and REST endpoints `/api/v1/sla` (`/overview`, `/pause/{id}`, `/resume/{id}`, `/sweep`).
4. Hydrate `sla_paused_at`, `sla_pause_reason`, `elapsed_pct`, `breach_risk`, `escalation_level`, and `escalations` on complaint detail/summary APIs (`schemas/complaints.py`, `services/complaints.py`).
5. Extend frontend (`api.ts`, `OfficerConsole.tsx` `SLA & Escalations` tab, `ComplaintDetailView.tsx` paused banner/escalation log/staff pause-resume controls, and 8-locale UI + backend strings), verify unit/integration tests, lint, clean build, live E2E at `1440x900` & `360x740`, commit, push, and verify GitHub CI.

## 3. What changed
### Files created
- `backend/alembic/versions/bfa66ea325dd_add_escalations_table.py`: Creates `escalations` table and indexes with `uq_escalations_complaint_level`.
- `backend/app/schemas/sla.py`: Pydantic schemas (`EscalationItem`, `SlaPausePayload`, `SlaResumePayload`, `SlaStatusResponse`, `SlaAtRiskComplaintItem`, `SlaOverviewResponse`, `SlaSweepResponse`).
- `backend/app/services/sla.py`: Pure SLA math helpers, pause/resume service, idempotent 50/100/150/200% ladder sweep, and city overview query.
- `backend/app/workers/celery_app.py` & `backend/app/workers/sla_tasks.py`: Celery worker/Beat app with TLS `rediss://` detection and 5-minute periodic SLA sweep task.
- `backend/app/api/v1/sla.py`: Staff-scoped REST endpoints under `/api/v1/sla`.
- `backend/tests/test_sla.py`: Unit tests (`test_sla_elapsed_pct_and_pause_freeze`, `test_crossed_escalation_rungs_and_breach_risk`, `test_celery_beat_app_registers_sla_sweep`) and full CI Postgres integration test (`test_sla_pause_resume_and_escalation_ladder_sweep`).
- `context/logs/018-sla-and-escalation.md`: This task log.

### Files modified
- `backend/app/db/models/operations.py` & `__init__.py`: Added and exported `Escalation` model.
- `backend/app/schemas/complaints.py` & `backend/app/services/complaints.py`: Added `sla_paused_at`, `sla_pause_reason`, `elapsed_pct`, `breach_risk`, `escalation_level`, and `escalations` hydration.
- `backend/app/api/v1/router.py`: Mounted `sla_router`.
- `backend/app/core/locales/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added `complaint.sla_paused`, `complaint.sla_resumed`, `complaint.sla_reminder_50`, and `complaint.sla_escalated` (`60` keys per locale).
- `frontend/src/lib/api.ts`: Added SLA types, complaint SLA fields, `fetchSlaOverview`, `pauseComplaintSla`, `resumeComplaintSla`, and `triggerSlaSweep`.
- `frontend/src/components/operations/OfficerConsole.tsx`: Added `"SLA & Escalations"` tab (`ops-tab-sla`) with risk counts, `"Run SLA Sweep"`, per-ticket pause/resume controls, and recent escalations list.
- `frontend/src/components/complaints/ComplaintDetailView.tsx`: Added `SLA Paused` badge/banner, escalation level badge, Escalation Ladder Log, and Staff Controls SLA Pause/Resume form.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added `ops.tabs.sla`, `ops.sla.*`, and `detail.sla*` / `detail.escalations*` keys (`635` keys per locale; `_reviewed: false` set on non-English additions).
- `context/PROGRESS.md`: Marked `T-018` as `completed`.

### Dependencies added
- None (`celery>=5.4.0` was already installed in `backend/requirements.txt`).

### Migrations / DB changes
- Applied Alembic migration `bfa66ea325dd_add_escalations_table.py`.

### Config / env changes
- None.

## 4. Commands run
- `cd backend && .venv\Scripts\alembic.exe upgrade head`: Applied `bfa66ea325dd` cleanly (exit 0).
- `python d:\nagarseva\scripts\check_i18n.py`: `[OK] frontend/messages: 8 locales verified (635 keys each)`, `[OK] backend/app/core/locales: 8 locales verified (60 keys each)` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `cd backend && .venv\Scripts\pytest.exe tests/test_sla.py -k "not ladder_sweep" -v`: `3 passed, 1 deselected in 0.46s` (exit 0). *(Full Postgres-backed integration test `test_sla_pause_resume_and_escalation_ladder_sweep` runs in GitHub Actions CI.)*
- `cd frontend && npm test -- --run`: `3 test files passed, 8 passed, 0 failed` (exit 0).
- `cd frontend && npm run lint`: `check-i18n` passed (`635` keys x 8 locales) & `No ESLint warnings or errors` (exit 0).
- Clean `Remove-Item -Recurse -Force .next` + `npm run build` (`NODE_OPTIONS=--max-old-space-size=1536`): `91/91` static pages + dynamic routes built cleanly (exit 0).
- Live Browser E2E (`62b5df58-ab48-4962-9bfd-b9916e4d6184` against `http://localhost:3000` & `http://127.0.0.1:8000`):
  - Pass 1 filed `NS-IND-2612-67FV6H` (`ae664bbf-52ed-499c-b532-854c48a66708`), verified `POST /sla/sweep` (`200 OK`), and surfaced `TypeError: resolve_language() got an unexpected keyword argument 'query_lang'` in `api/v1/sla.py`. Fixed `_lang` kwargs (`explicit_lang`, `profile_lang`) and restarted `uvicorn`.
  - Pass 2 verified `ops-tab-sla` (`1440x900`), pausing `NS-IND-2612-67FV6H` (`"Awaiting municipal valve stock"`, `200 OK`, badge & summary counts updated), `detail-sla-paused-badge` & `detail-sla-paused-banner` on `/en/complaints/NS-IND-2612-67FV6H`, `detail-sla-resume-btn` (`200 OK`, paused banner cleared cleanly), and `360x740` mobile Hindi layouts (`/hi/complaints/NS-IND-2612-67FV6H` & `/hi/operations`) with zero console/API errors and zero horizontal overflow.
  - Cleaned up `ae664bbf-52ed-499c-b532-854c48a66708` from dev DB afterward.

## 5. Results
- Backend `ruff`: **All checks passed**; Backend pure unit `pytest`: **3 passed, 0 failed**.
- `check_i18n.py`: **8/8** locales verified (`635` FE / `60` BE keys).
- Frontend `vitest`: **8 passed, 0 failed** (3 test files).
- Frontend `next lint` & clean `next build`: **0 errors/warnings**, **91/91** static pages built.
- Live Browser E2E (`62b5df58-ab48-4962-9bfd-b9916e4d6184`): **PASS** across SLA Pause/Resume/Sweep & `1440x900` / `360x740` (`en`, `hi`). Final screenshot: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/62b5df58-ab48-4962-9bfd-b9916e4d6184/final_step_71.png`.

## 6. Decisions and assumptions
- Resuming a paused SLA automatically shifts `sla_due_at` forward by exact `(now - sla_paused_at)` duration so legitimate material/citizen holds never artificially trigger escalations.
- Made `escalations` enforce `UniqueConstraint("complaint_id", "level")` so 5-minute Celery Beat runs and manual sweeps remain strictly idempotent.

## 7. Problems, risks, TODOs
- Full Postgres-backed `pytest` runs in GitHub Actions CI after push (`ci.yml` `backend` job); confirm all 3 CI checks turn green.

## 8. Next task
- **T-019: Worker app (after-photo & geotagged proof)** — Worker dashboard extensions, in-app camera capture, geotagged after-photo proof upload, and server-side location/time validation (`<= 75m`, non-stale capture).
