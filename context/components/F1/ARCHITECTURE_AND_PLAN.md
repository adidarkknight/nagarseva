# Component F1: Architecture & File-by-File Implementation Plan

- **Architecture Basis**: `ADR-001` Option A+ (React 19 + Vite 8 + Express 4 + TypeScript + SQLite)
- **Scope**: `GAP-005` (Secrets) -> `GAP-002` (KYC) -> `GAP-003` (SMS/OTP) -> `F1` Auth/Onboarding/3-Portal UI

---

## 1. Architecture Design

1. **Production Secrets & Key Rotation (`server/config.ts`, `server/crypto.ts`)**:
   - Validate `ENV === 'production' || NODE_ENV === 'production'` at boot (`assertProductionSecrets()`): require `SECRET_KEY` and `KYC_ENCRYPTION_KEY` (`>= 32` chars, not equal to `.env.example` defaults).
   - Add versioned AES-256-GCM envelope format `v1:<kid>:<iv>:<tag>:<cipher>` while keeping backward compatibility for legacy `iv:tag:cipher` payloads, supporting `KYC_PREVIOUS_KEYS` for zero-downtime key rotation.
2. **KYC Provider Separation & Encrypted Document Storage (`server/adapters/kycAdapter.ts`, `server/db.ts`)**:
   - Never auto-approve via `digilocker_mock` when `isProduction()`. If `KYC_PROVIDER=mock` in production, throw startup error or reject mock mode; if `digilocker` credentials are absent in production, allow only `manual_admin_review` (`status: 'pending'`).
   - Add DigiLocker / API Setu OAuth authorize URL + callback token exchange + verification adapter interface (behind `hasLiveDigilockerCredentials()`).
   - Store manual document upload (`encrypted_doc_blob` encrypted with `encryptPii`, MIME/size validated `<= 2MB`) + `doc_purge_at = decision + 30 days`. Expose `GET /api/v1/admin/kyc/:id/document` (Level 5+ `admin:kyc_decide` + audit logged) and never include doc blobs in list endpoints.
3. **Real SMS Delivery & 8-Lang Templates (`server/adapters/telephonySmsAdapter.ts`, `server/locales/smsTemplates.ts`)**:
   - Add `sms_opt_outs` table and `provider_message_id`, `attempts`, `last_error`, `updated_at` columns to `sms_logs`.
   - Separate status lifecycle: `queued -> submitted -> delivered | failed | unknown`.
   - Implement `fetch` HTTP adapters for `msg91` (`control.msg91.com/api/v5/flow/`) and `fast2sms` (`www.fast2sms.com/dev/bulkV2`) with 4s timeout, bounded retry (2 retries on 5xx/network error), DLT template IDs, opt-out check, and 8-language template rendering (`en, hi, mr, ta, te, bn, gu, pa`).
4. **Auth Flows (`server/routes.ts`, `src/components/ProfileAndGamificationView.tsx`)**:
   - Add `portal?: 'citizen' | 'worker' | 'admin'` check to `/auth/login` and `/auth/otp/verify` so Citizen/Worker/Admin entry points enforce role isolation.
   - Add `POST /auth/password-reset/request` and `POST /auth/password-reset/confirm` (OTP-backed, revokes all sessions on reset).
   - Enforce OTP verification attempt counter (`max 5 attempts` per OTP row) + per-phone request cooldown.
   - Update `ProfileAndGamificationView.tsx` to include: Worker `departmentId` & `employeeId` inputs on registration, explicit KYC consent + manual document file upload (`<input type="file" accept="image/*,.pdf">`), forgot-password flow, and 3-portal role-enforced login UI.

---

## 2. File-by-File Plan

| File Path | Action | Responsibility | Security / Tests |
|---|---|---|---|
| `server/config.ts` | Modify | Add `isProduction()`, `assertProductionSecrets()`, reject placeholder/missing keys in prod | Startup test for prod vs dev |
| `server/crypto.ts` | Modify | Versioned `kid` AES-256-GCM encryption + key rotation decryption | Round-trip & key-rotation unit test |
| `server/db.ts` | Modify | Add `sms_opt_outs`, `sms_logs` delivery columns (`provider_message_id`, `attempts`, `last_error`), `otp_codes.attempts`, `kyc_records.encrypted_doc_blob` | Idempotent `ALTER TABLE` / schema init |
| `server/locales/smsTemplates.ts` | Create | 8-language DLT SMS templates (OTP, KYC approved/rejected, ticket created, tanker update) | Key parity across all 8 languages |
| `server/adapters/kycAdapter.ts` | Modify | Disable mock auto-approval in prod, DigiLocker API Setu callback verifier, encrypted doc validation & `doc_purge_at` | Mock-in-prod rejection & Aadhaar masking tests |
| `server/adapters/telephonySmsAdapter.ts` | Modify | Async MSG91/Fast2SMS HTTP delivery, retry logic, status transitions, opt-out check | Mocked `fetch` tests (200/4xx/5xx/timeout/opt-out) |
| `server/routes.ts` | Modify | Portal role enforcement on login, OTP attempt limits, password reset endpoints, standalone KYC consent/upload, localized KYC decision SMS, admin encrypted doc fetch | `server/f1.test.ts` positive & negative API tests |
| `src/components/ProfileAndGamificationView.tsx` | Modify | 3-portal login enforcement, worker dept/employee registration fields, manual KYC file upload + consent screen, forgot-password UI | Playwright E2E + 8-lang keys |
| `src/i18n/messages/*.json` | Modify | Add any missing F1 UI keys across all 8 JSON files equally | i18n key parity test |
| `server/f1.test.ts` | Create | Unit & integration tests for secrets, rotation, KYC prod block, SMS status machine, password reset, portal isolation | Executed via `tsx --test` |
