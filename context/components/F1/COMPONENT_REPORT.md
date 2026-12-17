# Component F1 Completion Report: Authentication, Onboarding, KYC, SMS & Secrets

- **Component ID**: `F1` (includes `GAP-005` Secrets, `GAP-002` KYC, `GAP-003` SMS/OTP)
- **Status**: `PARTIAL` (Code & automated tests implemented; runtime TypeScript/Node test execution **BLOCKED** until Node.js v22+ and `node_modules` are installed; 8-language JSON key parity verified `239/239`)
- **Architecture**: `ADR-001` Option A+ (React 19 + Vite 8 + Express 4 + TypeScript + SQLite)

---

## A. Implementation Summary
- **Implemented**:
  - `GAP-005` Production secrets enforcement (`validateProductionSecrets`), dynamic key ring, and versioned `v1:<kid>:<iv>:<tag>:<cipher>` AES-256-GCM encryption + `KYC_PREVIOUS_KEYS` rotation (`rotateEncryptedPii`).
  - `GAP-002` Production mock KYC lockout, live DigiLocker OAuth/callback adapter (`buildDigilockerAuthUrl`, `verifyDigilockerCallback`), manual document MIME/size (`<= 2MB`) validation + AES-256-GCM blob persistence, `doc_purge_at` retention & `purgeExpiredKycDocuments`, Level 5+ `/admin/kyc/:id/document` viewer, mandatory rejection reasons, localized KYC decision SMS, and full DPDP KYC blob erasure on `/users/dpdp/delete`.
  - `GAP-003` Real HTTP SMS adapter (`sendSmsAsync`) for MSG91, Fast2SMS, and Twilio with `queued -> submitted -> delivered | failed | unknown` status transitions, bounded 5xx/network retries, `STOP`/`START` opt-out (`sms_opt_outs`), DLT template IDs, and 8-language SMS templates (`server/locales/smsTemplates.ts`).
  - `F1` 3-portal role enforcement (`citizen | worker | admin`) on `/auth/login` & `/auth/otp/verify`, per-phone OTP rate limits + 5-attempt lockout, OTP password reset (`/auth/password-reset/request` & `/confirm`), worker registration department & employee ID enforcement, live username availability check, and frontend UI updates in `ProfileAndGamificationView.tsx` & `OperationsConsole.tsx`.
- **Remaining in F1**:
  - Runtime test execution (`server/f1.test.ts`, `server/ws.test.ts`, `tsc --noEmit`, `playwright test`) once Node.js v22+ & `node_modules` are installed.
  - Optional Gmail OAuth (`F1.1`) if required for production.
  - Live DigiLocker / MSG91 / Fast2SMS sandbox verification with real partner credentials.

## B. File Changes
- Created:
  - `server/locales/smsTemplates.ts` — 8-language DLT-mapped SMS templates.
  - `server/f1.test.ts` — Unit and API integration tests for `GAP-005`, `GAP-002`, `GAP-003`, and `F1`.
  - `context/components/F1/REQUIREMENTS.md`, `context/components/F1/ARCHITECTURE_AND_PLAN.md`, `context/components/F1/COMPONENT_REPORT.md`.
- Modified:
  - `server/config.ts`, `server/crypto.ts`, `server.ts`, `.env.example` — Production secrets & key rotation.
  - `server/db.ts` — Added `otp_codes.attempts`, `kyc_records.encrypted_doc_blob` & `doc_mime_type`, `sms_logs` delivery tracking columns, `sms_opt_outs` table, and `ensureSchemaMigrations`.
  - `server/adapters/kycAdapter.ts` — Production mock block, manual doc validation/encryption, DigiLocker OAuth/callback, retention purge.
  - `server/adapters/telephonySmsAdapter.ts` — `sendSmsAsync` HTTP delivery, retries, status lifecycle, opt-out.
  - `server/routes.ts` — Portal isolation, OTP attempt limits, password reset, worker onboarding validation, standalone KYC consent/upload, DigiLocker routes, admin doc view + localized KYC decision SMS, DPDP wipe.
  - `src/components/ProfileAndGamificationView.tsx`, `src/components/OperationsConsole.tsx` — 3-portal login, forgot password, worker dept/emp fields, manual KYC upload + consent, admin doc viewer + reject reason.
  - `src/i18n/messages/{en,hi,mr,ta,te,bn,gu,pa}.json` — Added 12 F1/admin keys across all 8 files (`239` keys each).

## C. Verification Evidence
- **8-Language Key Parity Check (PowerShell)**: `en, hi, mr, ta, te, bn, gu, pa : 239 keys OK` (Command exited `0`).
- **Node/TS/Playwright Suites**: **NOT_TESTED** (`node`, `npm`, and `node_modules/` are absent on this host).

## D. Next Component
- After installing Node.js v22+ and running `npm install` to verify `server/ws.test.ts` + `server/f1.test.ts`, proceed to **`GAP-004` (IVR & SMS Webhook Signature/Replay Security)** + **`GAP-006` (DB Archive Hygiene & Seed Script)** + **`F2`/`F3`**.
