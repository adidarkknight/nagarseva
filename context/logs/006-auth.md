# Task T-006: Auth
- Date/time (IST): 2026-12-16 19:50 IST
- Status: completed
- Phase: Phase 1: Identity

## 1. Prompt / instruction executed
```text
continue
(Executing T-006 Auth from context/PROJECT_CONTEXT.md Section 14, following F1, Section 9 adapter pattern, and Addendum 01 demo OTP rules.)
```

## 2. Plan
1. Implement `SmsProvider` adapter (`ConsoleSmsProvider` with demo outbox + `Msg91SmsProvider` and `Fast2SmsProvider` stubs with console fallback) in `backend/app/adapters/sms.py`.
2. Implement Argon2 hashing, SHA-256 refresh token hashing, and JWT access/refresh helpers in `backend/app/core/security.py`.
3. Implement Redis-backed OTP rate limiter with in-memory fallback (`backend/app/core/rate_limit.py`) and RBAC/account-verification dependencies (`backend/app/core/deps.py`).
4. Implement `/api/v1/auth` (`otp/request`, `otp/verify`, `login`, `refresh`, `logout`, `sessions`, `sessions/{id}`) and `/api/v1/users` (`username-available`, `me`, `language`, `can-file`, `admin-ping`) in `backend/app/api/v1/auth.py`, `users.py`, and `backend/app/schemas/auth.py`.
5. Write and run integration & unit tests (`backend/tests/test_auth.py`), verify `ruff` + `pytest`, log results, commit `"T-006: Auth"`, and push to `origin main`.

## 3. What changed
### Files created
- `backend/app/adapters/sms.py`: `SmsProvider` interface, `ConsoleSmsProvider` (with demo outbox buffer), `Msg91SmsProvider`, `Fast2SmsProvider`, and `get_sms_provider()` factory.
- `backend/app/core/security.py`: Argon2 password/OTP hashing, SHA-256 refresh token digest, numeric OTP generator, JWT access/refresh token creation and validation.
- `backend/app/core/rate_limit.py`: Redis sliding/counter rate limiter with graceful in-memory fallback (`check_rate_limit`, `enforce_rate_limit`).
- `backend/app/core/deps.py`: `get_optional_user`, `get_current_user`, `require_roles(...)`, and `require_approved_account` FastAPI RBAC & session-revocation dependencies.
- `backend/app/schemas/auth.py`: Pydantic request/response schemas for OTP, login, refresh, logout, sessions, username availability, and language update.
- `backend/app/api/v1/auth.py`: `/api/v1/auth` endpoints (`otp/request`, `otp/verify` supporting login & citizen/worker signup + `DEMO_MODE` OTP `123456`, `login`, `refresh` token rotation, `logout`, `sessions`, `DELETE /sessions/{id}`).
- `backend/app/api/v1/users.py`: `/api/v1/users` endpoints (`username-available`, `me`, `language`, `can-file`, `admin-ping`).
- `backend/tests/test_auth.py`: 5 integration/unit tests covering SMS adapter fallback, username validation/availability, OTP rate limiting (`429`), citizen/worker signup + `pending_verification` filing gate, password login, refresh rotation, session revocation, and admin RBAC.

### Files modified
- `backend/app/api/v1/router.py`: Mounted `auth` and `users` routers under `/api/v1`.

### Dependencies added
- None (`python-jose`, `argon2-cffi`, `redis` installed in T-001).

### Migrations / DB changes
- None (uses `users`, `user_profiles`, `roles`, `otp_codes`, `sessions` from T-005).

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `28 passed in 118.00s` (exit 0).

## 5. Results
- Acceptance criteria:
  - OTP request/verify (`console` & SMS adapter, `DEMO_MODE` `123456`, Redis rate limit): **PASS**.
  - JWT access + rotating refresh tokens, logout, device sessions list & revocation: **PASS**.
  - Username format/reserved/DB uniqueness check (`/api/v1/users/username-available`): **PASS**.
  - Backend RBAC guards (`require_roles`, `require_approved_account` blocking `pending_verification` when `REQUIRE_VERIFICATION_TO_FILE=true`): **PASS**.
- Tests: `28 passed, 0 failed` (`backend/tests/`), `ruff` clean.
- Screenshots / recordings: None (backend task).

## 6. Decisions and assumptions
- New self-registrations (`citizen` and `worker`) start with `account_state="pending_verification"` and `is_verified=False`, allowing `/users/me` browsing while blocking `require_approved_account` until KYC/admin approval (`T-008`/`T-009`), whereas seeded demo accounts start `approved`.
- Public signup via `/auth/otp/verify` restricts `role` to `citizen | worker`; `dept_officer`, `admin`, and `super_admin` cannot self-register.
- Revoking a session in `sessions` immediately invalidates both refresh tokens and active access tokens carrying that `sid`.

## 7. Problems, risks, TODOs
- In-memory SMS outbox (`_DEMO_SMS_OUTBOX`) works single-process; in T-034a (`SMS simulator`), persist outbound SMS rows in the `sms_logs` DB table as well so multi-worker Celery tasks appear in the simulator UI.

## 8. Next task
- **T-007: Signup/login UI** — Role-segmented entry points (Citizen, Worker, Admin/Officer), multi-step onboarding wizard (Role -> City & Language -> Phone/Gmail OTP -> `@username` & Ward picker -> DPDP consent; Worker Department & Employee ID step), Zustand/cookie auth state, token refresh interceptor, and localized validation errors inside the no-scroll app-shell.
