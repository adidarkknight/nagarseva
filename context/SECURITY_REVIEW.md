# Security Review & Hardening Ledger

## Vulnerabilities Identified & Resolved
1. **Unauthenticated Water Operations & PII/OTP Exposure**:
   - *Before*: `GET /water/orders`, `POST /water/run-batch`, `POST /water/driver-step`, `POST /water/deliver-confirm` had zero authentication checks, exposing citizen phone numbers, addresses, and 4-digit delivery OTPs.
   - *Fix*: `GET /water/orders` now requires authentication (`requireAuth`), scopes citizens strictly to their own orders, masks phone numbers/OTPs for non-owners; `POST /water/run-batch` requires Level 4+ (`dept_officer`/`admin`/`super_admin`); `POST /water/driver-step` requires Level 3+ (`worker`+); `POST /water/deliver-confirm` requires owner or Level 3+ staff.
2. **Unauthenticated IVR Closure Override & SMS Log Exposure**:
   - *Before*: `POST /ivr/verify-closure` and `GET /ivr/logs` were public, allowing anonymous ticket resolution/reopening and exposing phone numbers/OTP SMS logs.
   - *Fix*: `POST /ivr/verify-closure` requires `requireAuth` + ticket ownership or Level 4+ role; `GET /ivr/logs` requires `requireAuth`, masks phones, redacts OTP codes, and restricts non-staff to their own phone records.
3. **Stateless Token Non-Revocability & `localStorage` Token Storage**:
   - *Before*: JWTs had no session ID checks (`logout` could not invalidate tokens on server) and frontend stored access JWT in `localStorage`.
   - *Fix*: Backed all issued JWTs with DB `sessions` (`sid` check in `optionalAuth`), added `/auth/refresh` with `HttpOnly` cookie rotation, `/auth/logout`, `/auth/logout-all`, `/auth/sessions`, `DELETE /auth/sessions/:id`, and moved frontend access token strictly to memory.
4. **IDOR & State-Machine Bypass Risks**:
   - *Before*: Workers could submit proof for unassigned tickets of any department or resolved tickets; citizens could appeal strikes belonging to other users or duplicate appeals; complaints could be `+1` supported after resolution.
   - *Fix*: Added `assertWorkerTaskAccess`, `canTransitionComplaint`, ownership verification on `/gamification/appeal`, `/operations/citizen/verify`, and `/complaints/:id/support`.
5. **DPDP & PII Compliance**:
   - Full Aadhaar numbers are never stored or returned (`XXXX-XXXX-NNNN` last-4 masking + AES-256-GCM encrypted metadata); passwords use salted `scrypt` + `timingSafeEqual`; security events (`auth_login_success`, `auth_login_failed`, `authz_denied`, `role_changed`, `config_updated`) are logged to `audit_logs` without credentials or OTPs.
