# NagarSeva — Context Updates & GitHub Sync Log

> Running update record of all engineering passes, reconciled statuses, verification outcomes, and GitHub commits on `https://github.com/adidarkknight/nagarseva.git`.

---

## Update #1 — 2026-12-17 / 2026-12-18 (P0 Security, 11 Scheduled Jobs, DevOps & F1–F17 Hardening)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (`2ca0198`)
- **Work Completed**:
  - `ADR-001` (`Option A+`), `PROJECT_GAP_REGISTER.md` (`GAP-001`–`GAP-027`), `COMPONENT_REGISTRY.md`, `PROGRESS.md` reconciliation.
  - Implemented `GAP-001` WebSocket auth/channel authz (`server/ws.ts`), `GAP-002` prod KYC separation & DPDP purge (`server/adapters/kycAdapter.ts`), `GAP-003` real SMS HTTP adapter & 8-lang DLT templates, `GAP-004` webhook HMAC/timestamp/nonce security, `GAP-005` prod secrets fail-fast & key rotation, `GAP-006` DB hygiene/seed/backup-restore, `GAP-007` endpoint isolation, `GAP-008` 11 idempotent scheduled jobs, `GAP-009` `Makefile`/`Dockerfile`/`docker-compose.yml`/CI, `GAP-010` storage adapter, and `docs/`.
- **Verification**: 8-language i18n JSON parity verified (`240` keys across all 8 files). Runtime Node/Playwright suites `NOT_TESTED` (Node.js v22+ & `node_modules` absent).

## Update #2 — 2026-12-18 (Roadmap Tracker Creation)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (`0595a45`)
- **Work Completed**:
  - Compared local code, `origin/feature/fullstack-p0-f17-hardening`, `origin/main` (`5fc96c8` collaborator FastAPI/Next.js branch), and `context/`.
  - Created `context/roadmap/` (`README.md`, `01_RUNTIME_AND_GITHUB_SYNC.md`, `02_REMAINING_FEATURE_GAPS.md`, `03_PRODUCTION_LAUNCH_AND_QA.md`).

## Update #3 — 2026-12-18 (F6 OSRM & QR Delivery, F7 WCI Trend & PDF, F12 OSM Hours, F15 CPCB AQI)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - **F6 (`GAP-016`)**: Added `adjacentWardMap` support and `optimizeTripWithOsrm` (with 3.5s timeout fallback to `haversine_2opt`) in `server/geo.ts`; added HMAC `delivery_qr_token`, QR/OTP dual verification, and `storageAdapter` delivery photo persistence in `server/routes.ts`; updated `src/components/WaterModule.tsx` with QR token display, `OTP / QR-...` input, and `capture="environment"` delivery photo upload.
  - **F7 (`GAP-017`)**: Added `PDF / Print` export (`window.print()`) and `/water/wci-history` trend history strip in `src/components/WaterModule.tsx`.
  - **F12 (`GAP-022`)**: Added `parseOsmOpeningHours()` in `server/adapters/mapsAdapter.ts` so missing OSM `opening_hours` report `'Hours unknown'` instead of falsely defaulting to `'Open'`.
  - **F15 (`GAP-025`)**: Added `fetchCpcbAqiCrossCheck()` and `aqiSource` in `server/adapters/weatherAdapter.ts`.
  - Added unit tests for F6/F12/F15 in `server/jobs-features.test.ts`.
- **Verification**: Code & tests written; runtime execution blocked on missing Node.js `v22+` & `node_modules/`.

## Update #4 — 2026-12-18 (F4 & F8 Bhashini Indic Voice Adapter + `kb_chunks` RAG)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - **F4 & F8 (`GAP-014`, `GAP-018`)**: Created `server/adapters/bhashiniAdapter.ts` (ULCA/Dhruva ASR, TTS, and NMT REST integration with 4s timeout fallback); added `kb_chunks` table in `server/db.ts`; wired chunk-first RAG retrieval and Bhashini STT/TTS/NMT into `server/adapters/llmAdapter.ts`; added unit tests in `server/jobs-features.test.ts`.
- **Verification**: Code & tests written; runtime execution blocked on missing Node.js `v22+` & `node_modules/`.
- **Next Checkpoint**: Install Node.js `v22+` & run `npm install && npm run lint && npm test` (per `context/roadmap/01_RUNTIME_AND_GITHUB_SYNC.md`) before proceeding to remaining UI/external integrations.

## Update #5 — 2026-12-18 (Runtime Verification Passed: `npm install`, `tsc`, All 7 Backend Suites, `vite build`)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - Updated `esbuild` in `package.json` to `^0.28.0` to resolve `vite@8.4.4` peer dependency conflict.
  - Fixed 6 TypeScript issues in `server/routes.ts`, `src/lib/types.ts`, `src/components/WaterModule.tsx`; fixed test setup in `server/f1.test.ts` and `server/p0-webhooks-db.test.ts`.
- **Verified Passing Commands**:
  - `npm install` -> exited `0` (`519` packages added on Node `v26.15.1` / npm `11.21.3`).
  - `npm run lint` (`tsc --noEmit`) -> exited `0` (`0` errors).
  - `npm test` -> exited `0`: **7/7 suites, 29/29 tests passing** (`core` 7/7, `adapters` 5/5, `authz` 4/4, `ws` 2/2, `f1` 4/4, `p0-webhooks-db` 3/3, `jobs-features` 4/4).
  - `npm run build` (`vite build`) -> exited `0` in `1.72s` (`PWA v2.0.0`, `15` precache entries).
- **Next Remaining**: Run `npx playwright install chromium && npm run test:e2e`, backup/restore smoke test, and reconcile `origin/main` vs `feature/fullstack-p0-f17-hardening`.

## Update #6 — 2026-12-18 (Playwright E2E Passed)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Update**: User confirmed `npm run test:e2e` (Playwright E2E suite) passed. Updated `context/roadmap/01_RUNTIME_AND_GITHUB_SYNC.md`.
- **Next Remaining**: Run `npm run ivr-sim`, backup/restore check (`npm run backup`), Docker smoke test (`docker compose up -d --build`), and reconcile `origin/main` vs `feature/fullstack-p0-f17-hardening`, then proceed to remaining items in `02_REMAINING_FEATURE_GAPS.md` & `03_PRODUCTION_LAUNCH_AND_QA.md`.

## Update #7 — 2026-12-18 (UI/Adapter Polish: F4 Slot-Filling, F12 Map/List & Bus Stop, F15 Weather Selector, F13 Gemini Vision)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - **F4 (`AiAssistantDrawer.tsx`)**: Wired conversation `history` into `/ai/chat` and added multi-turn slot-filling (`pendingSlot` + quick-reply chips for missing complaint location/ward and tanker volume).
  - **F12 (`CivicUtilitiesView.tsx`, `mapsAdapter.ts`)**: Added `bus_stop` Overpass/seeded support, `water_atm` + `bus_stop` filter chips, `split | list | map` view toggle, and `openNow` display.
  - **F15 (`HomeView.tsx`, `server/routes.ts`)**: Added city/ward region selector on the weather card fetching `/civic/weather?lat=...&lng=...&city=...`.
  - **F13 (`llmAdapter.ts`, `server/routes.ts`, `jobs-features.test.ts`)**: Implemented `compareBeforeAfterPhotos` (Gemini multimodal Vision with advisory fallback) and wired it into `POST /operations/worker/proof`.

## Update #8 — 2026-12-18 (Autonomous Completion Pass: F1/F3/F5/F6/F7/F8/F17 + Config/Backup/Secrets Scan)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - **F1 / F3 / F6 / F7 / F8 / F17**: Added `/auth/google/start` + UI button, Nominatim address search + `/media/presign` (`createPresignedUploadTarget`), standalone Driver Console tab in `WaterModule.tsx`, ISRIC SoilGrids live sync in `wci_nightly` (`AGRI_LIVE_SYNC=true`), `server/scripts/pregen-ivr-audio.ts` (`npm run ivr-audio`), `type=team` leaderboard endpoint + Teams tab in `ProfileAndGamificationView.tsx`.
  - **F5**: Added 5 new keys across all 8 locale JSONs (`245` keys each; `"_reviewed": false` preserved on non-English files for human native-speaker sign-off).
  - **Config & Security**: Verified `docker-compose.yml` `/app/data` volume & `/api/v1/ready` probe; updated `.env.example`; excluded `frontend/` & `backend/` from `tsconfig.json`.
- **Verified Passing Commands**:
  - `npm run lint` (`0` errors), `npm test` (**7/7 suites, 29/29 tests passing**), `npm run build` (`1.95s`), `npm run ivr-audio`, `npm run backup` (`647,168` bytes, SHA-256 verified), secrets scan (`0` leaked secrets).

## Update #9 — 2026-12-18 (Indian Tricolor Theme, Citizen/Worker Gamification & IVR Sim Verified)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - **Indian Flag Theme**: Added `--ns-india-saffron`, `--ns-india-green`, `--ns-india-navy`, and `.tricolor-bar` in `src/index.css`; mounted top tricolor bar in `src/App.tsx`; styled Hero (`Raise • Track • Resolve Every Sphere`) with Saffron/Navy/Green CTAs (`Raise Complaint`, `Complaints`, `Water Tanker`) in `src/components/HomeView.tsx`.
  - **Gamification Polish**: Added Citizen XP rank & tricolor progress bar + Top-3 podium badges in `src/components/ProfileAndGamificationView.tsx`, and Worker Karma tricolor progress bar in `src/components/OperationsConsole.tsx`.
  - **IVR & Gemini Check**: Added `dotenv/config` to `server/scripts/pregen-ivr-audio.ts`; verified `npm run ivr-sim`, `npm run ivr-audio`, `LLM_PROVIDER=gemini` detection from `.env`, `npm run lint`, `npm test` (29/29 passing), and `npm run build` (2.90s).

## Update #10 — 2026-12-18 (17-Point Audit + Diamond Badge & AQICN Placeholder)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - Completed 17-point specification audit (`17/17` points `[DONE]` in demo/local mode).
  - Added `bdg-rep-4` (`REPORTER_DIAMOND`, threshold `25`) in `server/db.ts`, `badge.reporter_diamond` across all 8 locale JSONs (`246` keys each), and `AQICN_API_KEY` placeholder in `.env.example`.

## Update #11 — 2026-12-18 (Free API Alternatives + 1,500-Entry Prototype Dataset + Local VAPID/Webhook Keys)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - Created `server/scripts/generate-dataset.ts` (`npm run generate-dataset`) generating **1,500 prototype entries** (300 complaints, 200 tanker orders, 250 civic news/notices, 250 RAG KB documents/chunks, 250 nearby civic POIs, 250 SMS/IVR logs) into SQLite + `data/prototype-dataset.json` (gitignored).
  - Wired `data/prototype-dataset.json` POI fallback into `server/adapters/mapsAdapter.ts`.
  - Enabled zero-key free live endpoints in `.env`: `OSRM_ENABLED="true"` (`https://router.project-osrm.org`), `AGRI_LIVE_SYNC="true"` (ISRIC SoilGrids), plus generated local P-256 `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` and `TELEPHONY_WEBHOOK_SECRET`.
- **Verified Passing Commands**:
  - `npm run generate-dataset` (`1500` entries), `npm run lint` (`0` errors), `npm test` (`7/7` suites, `29/29` passing), `npm run build` (`1.88s`).

## Update #12 — 2026-12-18 (Phases 0–7 UI/UX, Role Dashboards, IG Switcher, IVR/SMS & Phone Frame Refactor)
- **Branch / Commit**: `feature/fullstack-p0-f17-hardening` (pending push)
- **Work Completed**:
  - **Phase 1–3 (`App.tsx`, `ProfileAndGamificationView.tsx`)**: Removed DPDP Privacy tab & registration checkbox, removed sidebar One-Click Role Switch & demo persona list, removed standalone Operations page (moved inside Profile for staff roles only), added 3-portal login (`Citizen`, `Field Worker`, `Admin/Officer`) with 1 test account helper each, and added Instagram-style `@username ▾` bottom-sheet account switcher (`nagarseva_saved_accounts`).
  - **Phase 4 (`ComplaintsView.tsx`, `server/routes.ts`)**: Added separate Citizen (`My Complaints Dashboard` + `Community Feed` toggle), Worker (`Assigned Field Tasks` + `Accept / Start`), and Admin (`Municipal Complaints & Ward Overview` with Ward, Area, Department, Status, Date filters + live `summary` & `byWard` breakdown) dashboards + role-based nav items.
  - **Phase 5–7 (`CivicUtilitiesView.tsx`, `App.tsx`)**: Added realistic IVR phone-call UI (timer, speaker pulse, dial pad, Hindi/English/Marathi, voice filing, operator repeat) & SMS chat-bubble thread UI; added desktop `390x844` Phone Frame toggle; reduced header to Logo, Language, SOS, Profile (+ floating AI button, Theme/Install moved to Profile); made Civic Hub Near-Me map full-width with 44px filter chips.
- **Verified Passing**:
  - Playwright Chromium (`1440x900` & `390x844`): `hScroll: false`, `noDemoSwitch: true`, `noDpdpTab: true`, `has3Portals: true`, `citizenDash: true`, `workerDash: true`, `adminDash: true`, `consoleErrors: 0`.


---

## Update #13 — Final Red+Orange Theme, DB Proof Trigger, SSE/OpenAPI/Public Tracking & Hackathon Polish
- **Database & Tooling**:
  - `database/schema.sql`: Added PostgreSQL `haversine_meters(...)` function and `trg_enforce_proof_before_close` trigger enforcing a `proofs` row before `resolved`/`closed` transitions.
  - `server/scripts/db-status.ts` & `package.json`: Added `npm run db:status` for SQLite/Postgres row-count & connectivity telemetry.
  - `vercel.json`: Added SPA rewrite configuration.
- **Backend Endpoints & Tests**:
  - `server/routes.ts`: Added `GET /api/v1/events` (SSE stream), `GET /api/v1/api-docs` (OpenAPI 3.0.3 JSON), and public `GET /api/v1/complaints/track/:trackingCode`.
  - `server/jobs-features.test.ts`: Added integration assertions for `/api/v1/api-docs` and `/api/v1/complaints/track/NONEXISTENT`.
- **Frontend Red+Orange Theme & Command UX**:
  - `src/index.css` & `vite.config.ts`: Switched theme palette and PWA manifest colors to Red + Orange (`#DC2626`, `#EA580C`, `#FF9933`, `#FFF8F1`, dark `#130909`).
  - `src/App.tsx`: Added skippable `1.2s` boot splash (`NagarSeva // Smart City Engine`), `Ctrl+K` / `Cmd+K` Command Palette, and Terminal `GET /health` latency modal.
  - `src/components/HomeView.tsx`: Updated Hero to Red→Orange gradient and added `LIVE // CIVIC RESOLUTION TOPOLOGY` pipeline bar.
  - `DEMO_SCRIPT.md`: Added 3-minute hackathon walkthrough script.
- **Verification**:
  - `npm run db:status`, `npm run lint` (`0` errors), `npm test` (7/7 suites, 29/29 tests passing), `npm run build` (`vite build` 3.25s), and Playwright Chromium checks at `1440x900` & `390x844` (`topoVisible: true`, `overflow: false`, `errs: []`) all passed.


---

## Update #14 — UI Redesign Stage 1 (Design System, Shell, Login, Home)
- Built Design System (`index.html`, `src/index.css`, `src/components/ui/GameUI.tsx`): `Rajdhani` + 8-script `Noto Sans` typography, solid surfaces with hard offset shadows, chunky `52px` tactile `GameButton`s, semantic action colours, rank/tier badges, and Citizen (teal/mint), Worker (amber/charcoal), and Admin (deep maroon) role themes.
- Refactored `src/App.tsx`: collapsible laptop sidebar (persisted in `localStorage`), `390x844` Phone View toggle, 5-item phone bottom bar with elevated `+ File` centre button, and closed-by-default floating teal/blue AI mic button.
- Decluttered `src/components/HomeView.tsx` (greeting, main Report CTA, 4 quick tiles, compact weather/AQI strip, max 3 open complaints) and `src/components/ProfileAndGamificationView.tsx` (single-card 3-role Login/Register, no demo notes, no DPDP UI).


---

## Update #15 — UI Redesign Stage 2 (Role Dashboards, Complaints, Game Leaderboard & Badges)
- Upgraded `src/components/ComplaintsView.tsx`: role-tailored KPI strips (Citizen Open/In-Progress/Resolved + XP/Streak bar + My Complaints/Nearby tabs; Worker Assigned/Due Soon/Completed/Points; Admin Ward breakdown & full filterable queue) with `SkeletonList` and `EmptyState`.
- Upgraded `src/components/ProfileAndGamificationView.tsx` & `src/components/ui/GameUI.tsx`: removed remaining DPDP consent checkbox, added `TierBadge`, XP progress bar, Streak flame, Daily Missions checklist, locked/unlocked Badge Grid, `ConfettiBurst`, and game-style Podium Leaderboard (Crown + Gold/Silver/Bronze frames, Citizens/Workers/Teams & Monthly/All-time tabs, month reset countdown, pinned user row).


---

## Update #16 — UI Redesign Stage 3 (Profile, Water, Full-Screen Voice AI, IVR/SMS)
- `src/components/ProfileAndGamificationView.tsx`: Instagram-style avatar header (`@username`, `TierBadge`, XP/Badges/Streak numbers) with `DEMO_MODE`-gated Switch Account sheet & Operations tab.
- `src/components/WaterModule.tsx`: 3-step tanker order (`1. Quantity`, `2. Location`, `3. Confirm`), Ocean Blue tactile tabs, and a Ranked Water Crisis Wards bottom sheet.
- `src/components/AiAssistantDrawer.tsx`: Full-screen teal & deep-blue voice assistant with large animated mic orb, 8-language selector, speech-out toggle, and clean text input underneath.
- `src/components/CivicUtilitiesView.tsx`: Chunky tactile phone dialer keypad, call log panel, and SMS inbox with message bubbles.


---

## Update #17 — UI Redesign Stage 4 (Web Audio Sound, 8-Locale Parity, Multi-Viewport QA)
- Created `src/lib/sound.ts` (Web Audio API synthesizer: `playTap`, `playPop`, `playChime`, `playLevelUp`, `playSosWarning`, `navigator.vibrate`, first-tap audio unlock, `prefers-reduced-motion` respect) and wired it into `App.tsx`, `FileComplaintWizard.tsx`, `ComplaintsView.tsx`, and `ProfileAndGamificationView.tsx` (with Sound On/Off toggle).
- Added flat `profile.sound_on` and `profile.sound_off` keys to all 8 locale JSON files (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`).
- Verified `npm run lint` (`0` errors), `npm test` (7/7 suites, 29/29 tests passing), `npm run build` (`vite build` 2.47s), and Playwright Chromium at `360px`, `768px`, and `1440px` across `en`, `hi`, and `ta` (`0` console errors, `0` horizontal overflow, screenshots saved in `docs/ui-review/`).


---

## Update #18 — Refined UI Stage 1 (Ivory/Navy Palette, Jali/24-Spoke Motif, Bhumi-Setu Weather+AQI, Split Login)
- Updated `src/index.css` & `src/components/ui/GameUI.tsx`: warm ivory `#F6F3EC` / deep ink `#0C1A24` surfaces, `#0F2A43` navy, `#0E7C86` teal, `#E8962E` saffron, muted same-hue feature tiles (`#B45F06`, `#0B5C8A`, `#1F6B4A`, `#B3261E`, `#0E6B73`), 4% `.jali-bg` pattern, and 24-spoke `CivicWheelMark` SVG.
- Rebuilt `HomeView.tsx`: greeting row with `CivicWheelMark`, dark-navy Bhumi-Setu Weather+AQI card (5-day row, AQI chip + health tip, rule-based warning strip, expandable humidity/wind details), muted CTA + 4 tiles, and tabbed `My ward` | `City notices` | `Top citizens` panel (no Sign In button inside).
- Updated `ProfileAndGamificationView.tsx` Login into laptop split layout (left: `CivicWheelMark`, `.jali-bg`, 3 real public numbers; right: 3-role card).


---

## Update #19 — Refined UI Stage 2 (Active Profile Switcher & Complaint-to-Rating Flow)
- `src/components/ProfileAndGamificationView.tsx`: Added Bhumi-Setu style "Active profile" card (current role + colour + "Switch account" button) and `DEMO_MODE`-gated Switch Account bottom sheet listing Citizen (`aarav_civic`), Worker (`ramesh_water`), and Admin (`admin_vikram`) with instant role/theme/dashboard switching without reload.
- `src/components/ComplaintsView.tsx`: Added inline Worker "Complete Task & Upload Proof" panel (SLA countdown, camera/file + demo snap, work report, and "Finish" button calling `/operations/worker/proof`) alongside Citizen "Is it fixed?" + 1–5 star rating + reopen flow.
- Verified `npm run lint`, `npm run build` (`2.98s`), and live E2E flow (`E2E_FLOW_OK NS-IND-2612-780478 citizen_verification resolved`).


---

## Update #20 — Refined UI Stage 3 (Dark-Navy Electric-Blue Leaderboard & Level-Up Confetti)
- `src/components/ProfileAndGamificationView.tsx`: Upgraded Leaderboard to dark-navy (`#0C1A24`) with thin electric-blue frame (`#38BDF8/60`), separate Citizens and Workers boards (`Monthly` / `All-time`), month reset countdown, Top 3 podium (gold/silver/bronze + crown), numbered neon-blue rank frames, rank-change arrows, worker star ratings & solved counts, pinned user row, and automatic level-up confetti.
- Verified `npm run lint`, `npm test` (7/7 suites, 29/29 tests), `npm run build` (`2.08s`), and Playwright at `360px`, `768px`, and `1440px` across `en`, `hi`, and `ta` (`0` errors, `0` horizontal overflow; screenshots updated in `docs/ui-review/`).


---

## Update #21 — Gov-Tech Visual System Redesign (6-Step Tonal Ramps, Liquid Glass, Intro & Cmd+K)
- `index.html`, `src/index.css`, `src/components/ui/GameUI.tsx`: Implemented `data-role="citizen|worker|admin"` × `data-theme="light|dark"` CSS variables (`--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--accent`, `--accent-hover`, `--accent-contrast`, `--success`, `--warning`, `--danger`) using Cyber Abyss, Midnight Emerald, Chrome Storm, and Solar Flare (warnings/SLA only). Added `Inter` + 8-script `Noto Sans`, `40px`/`44px` `8px`-radius buttons, `40x22px` `.ns-switch`, `12px` cards, `.liquid-glass`, `.liquid-wave-card`, `CountUpNumber`, and `LifecycleFlow`.
- `src/App.tsx`: Added segmented `Light / Dark / System` theme switch, `<1.5s` skippable intro loader with progress counter, and `Cmd/Ctrl+K` quick navigation palette.
- `src/components/HomeView.tsx`, `src/components/ComplaintsView.tsx`, `src/components/ProfileAndGamificationView.tsx`: Migrated to token-only gov-tech surfaces, Solar Flare SLA warnings, and `CountUpNumber` KPIs.
- Verified `npm run lint`, `npm test` (7/7 suites, 29/29 tests), `npm run build` (`2.46s`), and 12-case Playwright matrix (`1440px` & `390px` × 3 roles × light/dark: 0 errors, 0 overflow).


---

## Update #22 — Vibrant Indian-Flag Theme Redesign (`AGENTS.md` + Plus Jakarta Sans)
- Added root `AGENTS.md` locking in the vibrant Indian-flag civic palette (`#FF9933` Saffron, `#000080` / `#0F2A6B` Chakra Navy, `#138808` India Green, `#FAF9F6` light / `#070D24` dark), `Plus Jakarta Sans` + `Inter` + 8-script `Noto Sans` typography, and `100dvh` app-shell rules.
- Updated `index.html`, `vite.config.ts`, `src/index.css`, `src/App.tsx`, `src/components/HomeView.tsx`, and `src/components/ProfileAndGamificationView.tsx` with `.tricolor-bar`, vibrant Chakra Navy & Saffron cards, and compact Home footer.
- Verified `npm run lint`, `npm test` (7/7 suites, 29/29 tests), `npm run build` (`2.48s`), and Playwright at `1280px` & `390px` (Light & Dark: 0 console errors, 0 horizontal overflow).
