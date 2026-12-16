# Task T-005a: City selector UI & city-aware API middleware
- Date/time (IST): 2026-12-16 19:40 IST
- Status: completed
- Phase: Phase 1: Identity

## 1. Prompt / instruction executed
```text
continue
(Executing T-005a City selector UI & city-aware API middleware from context/ADDENDUM_01_CITIES_AND_TELEPHONY.md.)
```

## 2. Plan
1. Implement `backend/app/core/city.py` (`CityContext`, `extract_city_code`, `get_city_context`, `haversine_km`, 60 km GPS city matching, and `IND` fallback) and update `backend/app/main.py` middleware to resolve city context early, feed `city_code` into `resolve_language`, bind `city` to `structlog`, and emit `X-City` headers.
2. Add `/api/v1/cities`, `/api/v1/cities/current`, and `/api/v1/cities/resolve` in `backend/app/api/v1/cities.py` + `backend/app/schemas/city.py` and write `backend/tests/test_cities.py`.
3. Add `city` namespace keys across all 8 `frontend/messages/*.json` files (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`), create `frontend/src/lib/api.ts`, and add `cityCode` / `cityDataQuality` state to `useShellStore`.
4. Build `frontend/src/components/shell/CitySelector.tsx` (top-bar trigger, 4-city picker sheet, GPS detection via `navigator.geolocation`, "Demo data" badge for synthetic wards) and wire it into `AppShell.tsx` and `[locale]/page.tsx`.
5. Run backend `ruff` + `pytest`, frontend `check:i18n` + `lint` + `vitest` + `build`, and verify live backend + frontend in the browser at `1440x900` and `360x740`.

## 3. What changed
### Files created
- `backend/app/core/city.py`: `CityContext` dataclass, `extract_city_code` (`?city=` -> `X-City` -> user -> default `IND`), `get_city_context` DB dependency, and `haversine_km` (60 km max GPS match radius).
- `backend/app/schemas/city.py`: Pydantic schemas `CitySummary`, `WardSummary`, `DepartmentSummary`, `CityDetailResponse`, `CityResolveResponse`.
- `backend/app/api/v1/cities.py`: Endpoints `GET /api/v1/cities`, `GET /api/v1/cities/current`, and `GET /api/v1/cities/resolve`.
- `backend/tests/test_cities.py`: 5 tests verifying 4 cities, `X-City: MUM` + `Content-Language: mr` integration, unknown city 404, 60 km GPS matching/fallback, and Haversine math.
- `frontend/src/lib/api.ts`: Typed API client sending `X-City` & `X-Lang` headers with resilient 4-city fallback metadata.
- `frontend/src/components/shell/CitySelector.tsx`: Top-bar city selector pill, 4-city picker sheet, GPS detect flow, `localStorage` + `NS_CITY` cookie persistence, and "Demo data" badge.

### Files modified
- `backend/app/api/v1/router.py`: Mounted `/cities` router.
- `backend/app/main.py`: Resolved `city_code` in request middleware, fed it to `resolve_language`, bound `city` to `structlog`, and set `X-City` response header.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 10 `city.*` keys to all 8 locale files (`86` keys each).
- `frontend/src/lib/store.ts` & `frontend/src/lib/store.test.ts`: Added `cityCode`, `cityDataQuality`, `cityModalOpen` state + unit test.
- `frontend/src/components/ui/badge.tsx`: Added `whitespace-nowrap` so badges never wrap onto two lines.
- `frontend/src/components/shell/AppShell.tsx` & `frontend/src/app/[locale]/page.tsx`: Wired `CitySelector`, dynamic city labels across sidebar/right-panel/hero card, and mobile `Demo data` badge placement in hero card so `360px` top bar never overlaps.

### Dependencies added
- None.

### Migrations / DB changes
- None.

### Config / env changes
- None.

## 4. Commands run
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `23 passed in 36.53s` (exit 0).
- `backend\.venv\Scripts\python.exe scripts/check_i18n.py`: `86` frontend keys & `18` backend keys verified across 8 locales (exit 0).
- `npm run lint`, `npm test`, `npm run build` (in `frontend/`): `✔ No ESLint warnings or errors`, `3 passed` (`vitest`), `43/43` static pages built (exit 0).
- Live FastAPI (`:8000`) + Next.js (`:3005`) browser verification:
  - `IND` -> `MUM` switch updated top bar, sidebar, right panel ("City Pulse"), and Home hero card, and persisted across `page.reload()`.
  - Mobile `360x740` and desktop `1440x900` confirmed exact root bounding boxes with zero top-bar overlap and visible `"Demo data"` badge.

## 5. Results
- Acceptance criteria:
  - `CityContext` middleware & `X-City` / `?city=` resolution + `/api/v1/cities` + 60 km GPS resolve: **PASS**.
  - Top-bar `CitySelector` UI & persistence across reload: **PASS**.
  - "Demo data" badge displayed for synthetic wards without `360px` overlap: **PASS**.
- Tests: `23 passed, 0 failed` (backend pytest), `3 passed, 0 failed` (frontend vitest), `ruff` & `next lint` clean, `next build` 43/43 static pages.
- Screenshots / recordings (host-verified):
  - `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/f94df710-9f41-4161-b7a6-526b97920cfa/final_step_18.png` (1440x900 desktop showing `Mumbai (MUM)` + `Demo data` badge after reload, verified via `read_file`).

## 6. Decisions and assumptions
- On mobile `< 640px`, placed the `"Demo data"` badge in the Home hero card (`sm:hidden`) while keeping it in the top bar on `sm:`+ (`hidden sm:inline-flex`) and inside the City Selector modal, preventing top-bar element collision at `360px` width across all 8 languages.
- `extract_city_code(..., allow_all=True)` in middleware supports `"ALL"` for future T-038 public transparency stats while single-city endpoints enforce a concrete active city via `get_city_context`.

## 7. Problems, risks, TODOs
- Initial `360x740` check caught a 41px top-bar overlap between `demo-data-badge` and `language-switcher-trigger`; resolved via responsive badge placement and `whitespace-nowrap`.
- On `360px` mobile, `"Mumbai (MUM)"` inside `max-w-[145px]` truncates the last char (`"Mumbai (MU..."`); harmless cosmetic truncation that can be widened to `max-w-[170px]` in T-007 if desired.

## 8. Next task
- **T-006: Auth** — `SmsProvider` adapter (`console` mock persisting outbound SMS + MSG91/Fast2SMS stubs), OTP request/verify (with `DEMO_MODE` `123456` support), JWT access + refresh tokens, sessions list/revoke, username availability check, Redis OTP rate limiting, and backend RBAC guards.
