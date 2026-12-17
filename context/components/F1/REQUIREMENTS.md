# Component F1: Authentication, Onboarding & KYC — Requirements

- **Component ID**: `F1` (includes P0 Security Dependencies `GAP-002` KYC, `GAP-003` SMS/OTP, `GAP-005` Secrets)
- **Status**: `PARTIAL`
- **Dependencies**: `SEC-ENV` (`GAP-005`), `SEC-SMS` (`GAP-003`), `SEC-KYC` (`GAP-002`)

---

## 1. Business Purpose & User Roles
Enable secure, DPDP-compliant registration, verification, login, session management, and profile/language persistence for:
- `citizen`: Registers with mobile OTP/password, unique `@username`, ward, language, DPDP consent, and KYC (DigiLocker or manual upload). Browses while `pending_verification`; files complaints/orders tankers once `approved`.
- `worker`: Registers with department + `employee_id`; remains `pending_verification` until verified/approved by `dept_officer`/`admin`. Logs in through Worker portal.
- `dept_officer` / `admin` / `super_admin`: Logs in through Staff/Admin portal with RBAC enforcement.

---

## 2. Subcomponent Baseline Audit (Existing vs Missing)

| ID | Subcomponent | Current State | Missing / Defect |
|---|---|---|---|
| `F1.1` | Citizen registration | **Partial** | `POST /auth/register` auto-approves using `kycMode='mock'`; does not require verified OTP for phone ownership; no Gmail OAuth. |
| `F1.2–F1.5` | 3 Separate Login Portals | **Partial** | `ProfileAndGamificationView.tsx` has `authPortal` state (`citizen\|worker\|admin`), but `/auth/login` does not reject role/portal mismatch or route into separate portal entry flows cleanly. |
| `F1.6` | OTP & SMS verification | **Partial** | `/auth/otp/request` & `/auth/otp/verify` generate CSPRNG OTP, **but** `telephonySmsAdapter.ts` only inserts `sms_logs` without real MSG91/Fast2SMS HTTP delivery (`GAP-003`), and has no per-phone failed-attempt lockout. |
| `F1.7` | Password recovery | **Missing** | Only logged-in `/auth/change-password` exists; no unauthenticated OTP-based forgot/reset password flow. |
| `F1.8–F1.10` | Sessions, Refresh Rotation & Devices | **Existing** | `sessions` table, `HttpOnly` cookie rotation, `/auth/sessions`, `DELETE /auth/sessions/:id`, `/auth/logout-all` exist (needs runtime re-verification). |
| `F1.11` | KYC consent | **Partial** | Registration has `dpdpConsent` checkbox; standalone `/kyc/submit` lacks explicit consent acknowledgment & purpose notice. |
| `F1.12` | KYC provider (DigiLocker) | **Partial** | `kycAdapter.ts` silently falls back to `digilocker_mock` (`approved`) even in production (`GAP-002`); no real API Setu OAuth/token/verify flow. |
| `F1.13` | Manual KYC upload & retention | **Partial** | `documentDataUrl` is never encrypted/saved for admin review, only `hasUploadedDoc` boolean; no `doc_purge_at` retention cleanup. |
| `F1.14` | Approve / Reject notifications | **Partial** | `/admin/kyc-decide` writes DB notification key only; does not dispatch localized SMS/email in user's `preferred_lang` (`en`/`hi`/8 langs). |
| `F1.15` | Account states & restrictions | **Existing** | `pending_verification`, `approved`, `rejected`, `suspended`, `deactivated` enforced in `server/authz.ts`. |
| `F1.16` | Profile & language persistence | **Existing** | `PATCH /users/language`, `PATCH /users/me`, `GET /users/profile/:username` (phone/email omitted from public profile). |
| `GAP-005` | Production Secrets | **Missing** | `server/config.ts` generates ephemeral random `SECRET_KEY` / `KYC_ENCRYPTION_KEY` even when `NODE_ENV=production` / `ENV=production`. |

---

## 3. Acceptance Criteria
1. **Secrets (`GAP-005`)**: Production startup throws & exits if `SECRET_KEY` or `KYC_ENCRYPTION_KEY` is missing, placeholder, or `< 32` chars; `decryptPii` supports key rotation (`kid`).
2. **KYC Compliance (`GAP-002`)**: Production completely disables mock KYC auto-approval (`KYC_PROVIDER=mock` rejected in prod; missing DigiLocker creds fall back to `manual_admin_review` `pending` or fail closed). Full Aadhaar never stored/logged. Manual doc image encrypted at rest, viewable only by Level 5+ admin during review, and scheduled for purge (`doc_purge_at`). Rejection reason sent in user's `preferred_lang`.
3. **SMS & OTP (`GAP-003`)**: `MSG91` / `Fast2SMS` real HTTP adapters with status lifecycle (`queued -> submitted -> delivered | failed | unknown`), retry logic, DLT template IDs, 8-language SMS templates, `STOP` opt-out suppression, and per-phone OTP rate limit + attempt lockout.
4. **3-Portal Auth & Worker Onboarding (`F1.3–F1.5`, `F1.7`)**: Separate portal login guards (`portal: 'citizen' | 'worker' | 'admin'`), worker registration form captures `departmentId` and `employeeId`, OTP-based password reset works end-to-end, and pending users are blocked from filing complaints (`403 kyc_approval_required`).
5. **DPDP**: Consent captured, data export works, delete-my-data erases/anonymizes PII + KYC docs and terminates active sessions + WebSockets.
