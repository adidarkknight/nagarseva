# Task T-007: Signup/login UI
- Date/time (IST): 2026-12-16 19:55 IST
- Status: completed
- Phase: Phase 1: Identity

## 1. Prompt / instruction executed
```text
continue
(Executing T-007 Signup/login UI from context/PROJECT_CONTEXT.md Section 14, following F1, Section 5 no-page-level-scroll onboarding rules, Addendum 01 multi-city defaults, and 8-language i18n rules.)
```

## 2. Plan
1. Create Zustand auth store (`frontend/src/lib/auth-store.ts`) persisting `accessToken`, `refreshToken`, and `user` in `localStorage["nagarseva-auth"]`, and wire hydration in `frontend/src/components/providers.tsx`.
2. Extend `frontend/src/lib/api.ts` with `ApiError`, automatic deduplicated `POST /auth/refresh` retry on `401`, and typed auth/city/user helpers.
3. Add 63 `auth.*` translation keys to all 8 frontend locale JSON files (`en, hi, mr, ta, te, bn, gu, pa`) and verify with `scripts/check_i18n.py`.
4. Build accessible `Input` component (`frontend/src/components/ui/input.tsx`) and `AuthWizard` (`frontend/src/components/auth/AuthWizard.tsx`) with Citizen / Worker / Admin entry points, 4-step signup wizard inside the fixed `100dvh` app-shell, live `@username` availability check, city & ward/department pickers, DPDP consent, and demo quick sign-in buttons.
5. Create `/[locale]/auth` page, implement `/[locale]/profile` (signed-out CTA + signed-in profile header, account verification badge, active device sessions list with revoke, and sign out), and wire sidebar footer auth badge & language preference sync (`PATCH /users/language`).
6. Verify unit tests, `next lint`, `next build`, and live browser E2E checks at `1440x900` and `360x740` with screenshots.

## 3. What changed
### Files created
- `frontend/src/lib/auth-store.ts`: Zustand `useAuthStore` managing JWT access/refresh tokens, user summary, hydration, and localStorage persistence.
- `frontend/src/components/ui/input.tsx`: Styled accessible `Input` primitive.
- `frontend/src/components/auth/AuthWizard.tsx`: Three-entry-point auth card (`Citizen`, `Worker`, `Admin / Officer`) + Login (OTP / Password + demo quick-login) + 4-step Onboarding Wizard (City & Language -> Phone/Email OTP -> Full Name, live `@username`, Ward & Worker Department/Employee ID -> Optional password & DPDP consent).
- `frontend/src/app/[locale]/auth/page.tsx`: Localized `/[locale]/auth` route hosting `AuthWizard`.
- `context/logs/007-signup-login-ui.md`: This task log.

### Files modified
- `frontend/src/lib/api.ts`: Added `ApiError`, `tryRefreshTokens()` 401 token-refresh interceptor, `requestOtp`, `verifyOtp`, `passwordLogin`, `checkUsernameAvailable`, `fetchCurrentCityDetail`, `fetchMe`, `updateUserLanguage`, `fetchSessions`, `revokeSession`, and `logoutSession`.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 63 `auth.*` localization keys across all 8 languages (`149` keys per locale).
- `frontend/src/app/[locale]/profile/page.tsx`: Replaced placeholder with full Profile & Active Device Sessions view (`@username`, role/approval badges, session revocation, sign out, and signed-out CTA).
- `frontend/src/components/providers.tsx`: Added `hydrateAuth()` initialization on mount.
- `frontend/src/components/AppShell.tsx`: Updated sidebar footer to show authenticated `@username` link to `/profile` or `Sign In / Register` link to `/auth`.
- `frontend/src/components/LanguageSwitcher.tsx`: Syncs language changes via `PATCH /api/v1/users/language` when authenticated.
- `frontend/src/lib/store.test.ts`: Added `useAuthStore` unit test covering state persistence and clearing.
- `context/PROGRESS.md`: Marked `T-007` as `completed`.

### Dependencies added
- None.

### Migrations / DB changes
- None (cleaned up temporary E2E test user `uitest_citizen_07` and OTP row `+919876500707` after verification).

### Config / env changes
- None.

## 4. Commands run
- `python scripts/check_i18n.py`: `[OK] 8 locales verified (149 keys each)` (exit 0).
- `npm run check:i18n` (inside `frontend`): `[OK] 8 locales verified (149 keys each)` (exit 0).
- `npm test` (inside `frontend`): `4 passed in 1.98s` (exit 0).
- `npm run lint` (inside `frontend`): `✔ No ESLint warnings or errors` (exit 0).
- `npm run build` (inside `frontend`): `51/51` static pages built cleanly (exit 0).
- Live full-stack E2E browser verification against FastAPI (`127.0.0.1:8000`) + Next.js (`localhost:3005`): verified `/en/auth` and `/en/profile` at `1440x900` and `360x740` (`html` & `body` equal to viewport dimensions `1440x900` / `360x740`, zero page scroll).

## 5. Results
- Acceptance criteria:
  - 3 role-segmented entry points (`Citizen`, `Worker`, `Admin / Officer` with login-only restriction): **PASS**.
  - Multi-step onboarding wizard (one concept per step inside non-scrolling `100dvh` app-shell), city & ward/dept selectors, debounced `@username` availability check, DPDP consent: **PASS**.
  - Auth state persistence, token refresh on `401`, active device sessions view/revocation, and sign-out: **PASS**.
  - All 8 locales verified with 149 parity keys and zero hardcoded UI copy: **PASS**.
- Tests: `4/4` Vitest unit tests passing; live E2E browser checks passed at desktop (`1440x900`) and mobile (`360x740`).
- Screenshots: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/be59d180-7e08-4c1b-a8fb-26a1a92ece78/final_step_8.png` (inspected; mobile `360x740` signed-in `/en/profile` view showing `@ind_admin`, `Approved`, `Sign Out`, and active device sessions cleanly laid out inside the app-shell).

## 6. Decisions and assumptions
- OTP login and password login share the entry tabs while Officer/Admin hides self-registration tabs to match the pre-provisioned governance model.
- Auth tokens are persisted in `localStorage["nagarseva-auth"]` and automatically refreshed via a shared single-flight promise when an API request receives `401` with an active refresh token.

## 7. Problems, risks, TODOs
- Temporary E2E test account created during live browser testing was removed from Supabase Postgres; `ind_admin` retains one `web` session from E2E verification.
- Document/selfie KYC submission & pending verification banner actions will be completed in `T-008`.

## 8. Next task
- **T-008: KYC** — Citizen ID verification (`Aadhaar` XML / `DigiLocker` / voter or ration card adapter with mock fallback, never storing full Aadhaar numbers), Worker employee verification, and KYC status badge + upload/submit workflow.
