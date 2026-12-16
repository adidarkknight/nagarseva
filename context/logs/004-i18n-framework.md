# Task T-004: i18n framework
- Date/time (IST): 2026-12-16 19:18 IST
- Status: completed
- Phase: Phase 0: Foundation

## 1. Prompt / instruction executed
```text
continue
(Executing T-004 i18n framework from context/PROJECT_CONTEXT.md Section 14, following Addendum 01 default city language rules and 8-language parity requirements.)
```

## 2. Plan
1. Create `frontend/src/i18n/config.ts` defining all 8 BCP-47 languages (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`), metadata, and city-aware default locale (`hi` for Indore `IND`).
2. Create all 8 frontend locale JSON files (`frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`, `"_reviewed": false` on non-English) covering all shell, navigation, action, sheet, home, stub-page, and gamification title strings.
3. Configure `next-intl` (`next.config.mjs`, `src/i18n/routing.ts`, `src/i18n/request.ts`, `src/middleware.ts`), load all 7 Noto Sans Indic font families in `src/app/[locale]/layout.tsx`, and migrate routes under `src/app/[locale]/`.
4. Build `LanguageSwitcher` in the top bar (persisting `NEXT_LOCALE` cookie and `localStorage` across reloads) and wire all components/pages to `useTranslations()`.
5. Create 8 backend locale JSON files (`backend/app/core/locales/*.json`), implement `LanguageContext` resolver (`param -> profile -> phone -> Accept-Language -> city default -> en`) in `backend/app/core/i18n.py`, and propagate `Content-Language` in `backend/app/main.py`.
6. Add key-parity check scripts (`frontend/scripts/check-i18n.mjs`, `scripts/check_i18n.py`), wire into `npm run lint` / `prebuild` and `.github/workflows/ci.yml`, and verify tests, build, and browser language switching at `1440px` and `360px`.

## 3. What changed
### Files created
- `frontend/src/i18n/config.ts`, `frontend/src/i18n/routing.ts`, `frontend/src/i18n/request.ts`, `frontend/src/middleware.ts`: `next-intl` locale registry, navigation helpers, message loader, and rewrite-free middleware preserving incoming `Host` header + `NEXT_LOCALE` cookie persistence (`hi` default for `IND`).
- `frontend/messages/{hi,mr,ta,te,bn,gu,pa}.json`: Initial translations (`76` keys each, `"_reviewed": false`) matching `en.json` 1:1.
- `frontend/src/components/shell/LanguageSwitcher.tsx`: Top-bar globe switcher modal with all 8 native/English language cards, cookie + localStorage persistence, and locale-preserving navigation.
- `frontend/src/app/[locale]/{layout,page}.tsx` & `frontend/src/app/[locale]/{complaints,file,water,profile}/page.tsx`: `next-intl` provider layout with 7 `Noto_Sans*` font families and fully localized routes using `Intl.NumberFormat`.
- `frontend/scripts/check-i18n.mjs` & `scripts/check_i18n.py`: Automated key-parity checks across all 8 frontend and backend locale files.
- `backend/app/core/locales/{en,hi,mr,ta,te,bn,gu,pa}.json`: Backend locale bundles (`18` keys each, `"_reviewed": false` on non-English).
- `backend/app/core/i18n.py`: `LanguageContext`, `resolve_language`, `parse_accept_language`, `translate_key`, and `get_language_context` FastAPI dependency.
- `backend/tests/test_i18n.py`: 5 unit/API/parity tests for resolution precedence, `Accept-Language` parsing, parameter formatting, `Content-Language` header, and 8-locale parity.
- `.github/workflows/ci.yml`: GitHub Actions CI running `check_i18n.py`, backend `ruff` + `pytest`, and frontend `lint` + `test` + `build`.

### Files modified
- `frontend/messages/en.json`: Expanded to `76` keys (`"_reviewed": true`) covering all shell, dialog, page stub, and gamification title keys.
- `frontend/next.config.mjs`: Wrapped config with `createNextIntlPlugin("./src/i18n/request.ts")`.
- `frontend/package.json`: Added `check:i18n` and wired it into `prebuild` and `lint`.
- `frontend/src/app/globals.css`: Added Noto Sans Indic CSS font stack variables on `body`.
- `frontend/src/lib/store.ts` & `frontend/src/lib/store.test.ts`: Added `language` state and updated unit tests to validate all 8 locales and `DEFAULT_LOCALE === "hi"`.
- `frontend/src/components/shell/AppShell.tsx`: Replaced hardcoded/stub text and links with `useTranslations()` and `@/i18n/routing` `Link`/`usePathname` + `LanguageSwitcher`.
- `backend/app/main.py`: Resolved `LanguageContext` in request middleware, bound `lang` to `structlog`, and emitted `Content-Language` header.

### Files deleted
- `frontend/src/app/{layout,page}.tsx`, `frontend/src/app/{complaints,file,water,profile}/page.tsx`, `frontend/src/lib/shell-strings.ts`: Replaced by `src/app/[locale]/...` and `next-intl`.

### Dependencies added
- None (`next-intl@3.26.5` installed in T-001).

### Migrations / DB changes
- None.

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\python.exe scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (76 keys each). [OK] backend/app/core/locales: 8 locales verified (18 keys each).` (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests` (in `backend/`): `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v` (in `backend/`): `14 passed in 0.62s` (exit 0).
- `npm run lint` & `npm test` (in `frontend/`): `check:i18n` passed, `✔ No ESLint warnings or errors`, `vitest` `2 passed` (exit 0).
- `npm run build` (in `frontend/`, post-middleware update): `✓ Compiled successfully`, `43/43` static pages generated across all 8 locales (exit 0).
- `npx next start -p 3005` + browser verification on `http://localhost:3005`:
  - `/` redirected to `/hi` (`html[lang="hi"]`, Hindi UI, `1440x900` exact root bounding boxes, 0 asset errors).
  - Switched via globe switcher to Tamil (`/ta`), verified Tamil UI & `html[lang="ta"]`, navigated back to `/` and confirmed redirect persisted to `/ta` via `NEXT_LOCALE`.
  - Resized to `360x740`, verified `/ta` and switched to `/en`, confirming `html` & `body` equal `360x740` and 5-tab mobile bottom bar fits with zero overlap/clipping.

## 5. Results
- Acceptance criteria:
  - `next-intl` `/{locale}/...` routing + 8 frontend & backend locale files: **PASS**.
  - Globe language switcher updates whole shell & persists across reloads: **PASS** (verified `hi` -> `ta` -> reload `/` -> `ta` -> `en`).
  - Noto Sans Indic fonts & key-parity CI checks: **PASS** (`76` frontend keys × 8, `18` backend keys × 8).
  - Backend `LanguageContext` precedence (`param -> profile -> phone -> Accept-Language -> city default -> en`): **PASS**.
- Tests: `14 passed, 0 failed` (backend pytest), `2 passed, 0 failed` (frontend vitest), `next lint` & `ruff` clean, `next build` 43/43 static pages.
- Screenshots / recordings (host-verified):
  - `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/8e47fba0-8a42-4703-bb00-de54700040b1/final_step_30.png` (360x740 English mobile AppShell after live language switch, verified via `read_file`).

## 6. Decisions and assumptions
- Implemented `frontend/src/middleware.ts` directly setting `X-NEXT-INTL-LOCALE` (for locale-prefixed requests) and preserving the incoming `Host` header on `/` redirects rather than delegating locale-prefixed requests to `next-intl`'s `NextResponse.rewrite()`, avoiding internal proxy `ECONNRESET` errors when Next.js binds `127.0.0.1` vs `localhost`.
- Defaulted first-time visitors without a `NEXT_LOCALE` cookie to `DEFAULT_LOCALE` (`hi` for `IND`) per Addendum 01 rather than overriding with browser `Accept-Language`.

## 7. Problems, risks, TODOs
- Initial `next build` failed on stale `.next` manifest from T-003 non-locale routes; resolved by clearing `frontend/.next`.
- Initial browser check on `127.0.0.1:3000` collided with an existing process/host mismatch on `localhost:3000`, and `-H 127.0.0.1` caused `next-intl` rewrite proxy `ECONNRESET`; fixed cleanly via rewrite-free `middleware.ts`.
- Machine-translated strings (`"_reviewed": false`) require native-speaker review before public launch.

## 8. Next task
- **T-005: Data model v1** — Multi-city SQLAlchemy models (`cities`, `users`, `user_profiles`, `roles`, `otp_codes`, `sessions`, `departments`, `zones`, `wards` with PostGIS polygons, `categories`, `subcategories`, `app_config` with `city_id` scoping), Alembic migration, and 4-city seed loader (`IND`, `BPL`, `MUM`, `DEL`) with demo accounts (`docs/DEMO_ACCOUNTS.md`).
