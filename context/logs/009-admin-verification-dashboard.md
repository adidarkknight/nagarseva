# Task T-009: Admin verification dashboard
- Date/time (IST): 2026-12-16 20:32 IST
- Status: completed
- Phase: Phase 1: Identity

## 1. Prompt / instruction executed
```text
continue
(Executing T-009 Admin verification dashboard from context/PROJECT_CONTEXT.md Section 14, following F2, city/super_admin RBAC scoping, localized approval/rejection notifications, immutable audit_logs, runtime app_config CRUD, and 8-language UI rules.)
```

## 2. Plan
1. Create `AuditLog` (`audit_logs`) and `Notification` (`notifications`) ORM models in `backend/app/db/models/admin.py`, export in `backend/app/db/models/__init__.py`, and generate/apply Alembic migration `9ea39664dc7f`.
2. Add localized `admin.*` notification and rejection reason templates to all 8 backend locale JSON files (`en, hi, mr, ta, te, bn, gu, pa`).
3. Implement `/api/v1/admin/*` endpoints (`verification-queue`, `users`, `users/{id}/approve`, `users/{id}/reject`, `users/{id}/status`, `kyc/{id}/document`, `config`, `audit-logs`) with strict `admin` city isolation and `super_admin` global/filterable scope, `selectinload(User.role)` eager loading, immutable audit trail, and localized in-app + SMS notification dispatch.
4. Write unit & integration tests (`backend/tests/test_admin.py`) covering RBAC (`403` for citizens and cross-city admins), document decryption preview with audit log, approval/rejection localized notifications, account suspend/restore/deactivate + session revocation, and `app_config` CRUD.
5. Add 49 `admin.*` frontend keys across all 8 locale JSONs (`247` total keys each), extend `frontend/src/lib/api.ts`, build `AdminDashboard.tsx` & `/[locale]/admin/page.tsx` inside the `100dvh` app-shell, and expose conditional admin navigation links in Desktop Sidebar (`AppShell.tsx`) & `/[locale]/profile`.
6. Verify `ruff`, full `pytest` (36/36), `check_i18n.py`, `vitest` (4/4), `next lint`, `next build` (67/67 pages), and live browser E2E at `1440x900` and `360x740` (including confirming mobile bottom navigation stays strictly 5 tabs without clipping).

## 3. What changed
### Files created
- `backend/app/db/models/admin.py`: Immutable `AuditLog` and localized `Notification` ORM models.
- `backend/alembic/versions/9ea39664dc7f_add_audit_logs_and_notifications.py`: Alembic migration adding `audit_logs` and `notifications` tables & indexes.
- `backend/app/schemas/admin.py`: Pydantic schemas for verification queue, user search/moderation, config CRUD, and audit logs.
- `backend/app/api/v1/admin.py`: City-scoped and `super_admin` endpoints for verification queue, decrypted KYC preview, approve/reject with localized notifications, user moderation, runtime config CRUD, and audit log viewer.
- `backend/tests/test_admin.py`: 3 integration tests verifying RBAC, city isolation, KYC preview decryption, Hindi/Marathi localized notifications, suspend/restore session invalidation, and `app_config` / `audit_logs`.
- `frontend/src/components/admin/AdminDashboard.tsx`: Full Admin Governance console (`Queue`, `Users`, `Audit Log`, `Config`, rejection reason modal, decrypted document preview modal) inside non-scrolling `100dvh` container.
- `frontend/src/app/[locale]/admin/page.tsx`: Localized `/[locale]/admin` route.
- `context/logs/009-admin-verification-dashboard.md`: This task log.

### Files modified
- `backend/app/db/models/__init__.py`: Exported `AuditLog` and `Notification`.
- `backend/app/api/v1/router.py`: Mounted `admin_router`.
- `backend/app/api/v1/kyc.py`: Resolved request language via `resolve_language(...)` and added `selectinload(User.role)` in GET DigiLocker callback.
- `backend/app/core/locales/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 15 `admin.*` localized notification & rejection reason templates (`39` total keys each).
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 49 `admin.*` keys (`247` total keys each).
- `frontend/src/lib/api.ts`: Added typed admin API helpers (`fetchAdminQueue`, `fetchAdminUsers`, `approveAdminUser`, `rejectAdminUser`, `moderateAdminUser`, `fetchKycDocumentBlob`, `fetchAdminConfig`, `updateAdminConfig`, `fetchAdminAuditLogs`).
- `frontend/src/components/shell/AppShell.tsx`: Added conditional `Admin Console` link in Desktop Sidebar (`md:flex`) for `admin`/`super_admin` while keeping mobile bottom tab bar strictly at 5 tabs.
- `frontend/src/app/[locale]/profile/page.tsx`: Added conditional `Admin Console` button for `admin`/`super_admin`.
- `context/PROGRESS.md`: Marked `T-009` as `completed`.

### Dependencies added
- None.

### Migrations / DB changes
- Generated & applied `9ea39664dc7f_add_audit_logs_and_notifications.py` (`22ac75a3e495 -> 9ea39664dc7f`) on Supabase Postgres.

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\alembic.exe upgrade head`: applied `9ea39664dc7f` (exit 0).
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (247 keys each)` and `[OK] backend/app/core/locales: 8 locales verified (39 keys each)` (exit 0).
- `npm test` (inside `frontend`): `4 passed` (exit 0).
- `npm run lint` (inside `frontend`): `✔ No ESLint warnings or errors` (exit 0).
- `npm run build` (inside `frontend`): `67/67` static pages built (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `36 passed in 284.35s` (exit 0).
- Live full-stack E2E browser verification against `127.0.0.1:8000` & `http://localhost:3005`: verified signed-out gate, pending citizen queue item review, Hindi rejection reason modal + confirmation banner, user search & restore, audit log entries, runtime `app_config` cards, desktop `sidebar-admin-link`, mobile `/profile` `Admin Console` link, and strictly 5-tab mobile bottom navigation inside `360x740` (`1440x900` desktop & `360x740` mobile bounding boxes equal viewport with zero scroll).

## 5. Results
- Acceptance criteria:
  - Pending user/worker queue scoped by `city_id` (`admin`) or global (`super_admin`) with encrypted KYC document preview modal: **PASS**.
  - Approve & reject with localized notification templates (`Notification` + `SmsProvider`) and immutable `AuditLog` entries: **PASS**.
  - User search/filter, suspend/restore/deactivate moderation with immediate session revocation, and `app_config` editing: **PASS**.
  - Admin UI verified cleanly in browser at `1440x900` and `360x740` inside no-scroll app-shell across all 8 locales: **PASS**.
- Tests: `36/36` backend `pytest`, `4/4` frontend `vitest`, `ruff`, `next lint`, `next build`, and `check_i18n.py` all passing after final edits.
- Screenshots: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/e7f83867-e75b-4d8c-b94e-e302fd55aba2/final_step_51.png` (inspected; mobile `360x740` `/en/admin` view showing `City Scope: IND`, tabs, search/filter bar, empty queue state, and clean 5-tab bottom nav).

## 6. Decisions and assumptions
- Introduced both `audit_logs` (append-only without `updated_at`) and `notifications` (persisting localized in-app messages alongside non-fatal `SmsProvider` delivery) in this migration so T-009 notifications are auditable directly in Postgres ahead of the full T-021 notifications inbox.
- Kept mobile bottom navigation strictly at 5 tabs to respect mobile ergonomics and exposed the `Admin Console` button prominently in `/[locale]/profile` on small screens and in the Desktop Sidebar on `md+` viewports.

## 7. Problems, risks, TODOs
- Caught and resolved an unintended 6th link in the mobile bottom `<nav>` during `360x740` browser testing, then rebuilt `frontend` and re-verified all 5 mobile tabs + clean screenshot.
- Temporary E2E browser test account (`uitest_adm_09`), OTP row, and E2E test audit rows were cleaned up from Supabase Postgres afterward.

## 8. Next task
- **T-010: Profiles** — Public `@username` profile endpoint (`/api/v1/users/profile/{username}` stripping phone/email/KYC PII), `/[locale]/u/[username]` public profile page (avatar, bio, title, badges, stats, streak), and bio/avatar editing inside `/[locale]/profile`.
