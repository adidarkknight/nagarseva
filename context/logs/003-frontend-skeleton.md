# Task T-003: Frontend skeleton
- Date/time (IST): 2026-12-16 18:54 IST
- Status: completed
- Phase: Phase 0: Foundation

## 1. Prompt / instruction executed
```text
continue
(Executing T-003 Frontend skeleton from context/PROJECT_CONTEXT.md Section 14, enforcing Section 5 UI/UX rules.)
```

## 2. Plan
1. Configure TypeScript, Next.js 14 App Router, Tailwind CSS, PostCSS, ESLint, shadcn/ui config, and `globals.css` with strict `100dvh` / `overflow: hidden` on `html, body` and civic light/dark theme tokens.
2. Add Zustand shell state, TanStack Query provider, theme/offline/service-worker registration, PWA `manifest.json` + SVG icon + `sw.js`, and accessible shadcn/ui-style primitives (`Button`, `Card`, `Badge`, `Skeleton`, `Sheet`).
3. Build `AppShell` (desktop left sidebar + top bar + main viewport + right "City Pulse" panel; mobile top bar + content viewport + 5-tab bottom bar; persistent floating SOS and AI Assistant triggers + dialog sheets) and initial routes (`/`, `/complaints`, `/file`, `/water`, `/profile`) using centralized strings in `frontend/messages/en.json`.
4. Run `npm run lint`, `npm test`, and `npm run build`, then verify the live UI in the browser at `1440x900` and `360x740` for zero body scroll and interactive shell controls.
5. Write this log, update `context/PROGRESS.md`, commit `"T-003: Frontend skeleton"`, and push to `origin main`.

## 3. What changed
### Files created
- `frontend/tsconfig.json`, `frontend/next.config.mjs`, `frontend/postcss.config.mjs`, `frontend/tailwind.config.ts`, `frontend/.eslintrc.json`, `frontend/components.json`: Next.js + Tailwind + shadcn/ui + TypeScript configuration.
- `frontend/src/app/globals.css`: Civic light/dark CSS variables (deep blue, water teal, resolved green, pending amber, danger red) and `html, body { height: 100dvh; max-height: 100dvh; overflow: hidden; }`.
- `frontend/messages/en.json` & `frontend/src/lib/shell-strings.ts`: Centralized shell strings ready for T-004 `next-intl` expansion across 8 languages.
- `frontend/src/lib/utils.ts` & `frontend/src/lib/store.ts`: `cn()` utility and Zustand `useShellStore` (theme, offline banner state, SOS/AI/language sheets, skeleton preview toggle).
- `frontend/src/components/providers.tsx`: React Query provider, theme class persistence (`localStorage`), online/offline listeners, and `/sw.js` service worker registration.
- `frontend/public/manifest.json`, `frontend/public/sw.js`, `frontend/public/icons/icon.svg`: Installable PWA manifest, shell service worker, and civic emblem SVG.
- `frontend/src/components/ui/{button,card,badge,skeleton,sheet}.tsx`: Accessible UI primitives with >=44px touch targets and keyboard/backdrop-dismissible modal sheets.
- `frontend/src/components/shell/AppShell.tsx`: Responsive `100dvh` no-scroll shell with desktop sidebar + right panel, mobile 5-tab bottom bar (`Home`, `Complaints`, `+ File`, `Water`, `Profile`), top bar globe/theme controls, offline banner, and floating SOS + AI triggers.
- `frontend/src/app/{layout,page}.tsx` and `frontend/src/app/{complaints,file,water,profile}/page.tsx`: Root shell layout, tabbed Home overview with skeleton preview toggle, and route stubs.
- `frontend/vitest.config.ts` & `frontend/src/lib/store.test.ts`: Vitest configuration and 2 unit tests for theme toggle and shell strings.

### Files modified
- None outside `frontend/`.

### Dependencies added
- Restored missing `@types/prop-types` into `frontend/node_modules` (`npm install --no-save @types/prop-types`) so TypeScript compilation in `next build` succeeds.

### Migrations / DB changes
- None.

### Config / env changes
- None.

## 4. Commands run
- `npx tsc --noEmit` (in `frontend/`): Exited 0 after restoring `@types/prop-types`.
- `npm run lint` (in `frontend/`): `✔ No ESLint warnings or errors` (exit 0).
- `npm test` (in `frontend/`): `1 passed (1)`, `2 passed (2)` (`src/lib/store.test.ts`, exit 0).
- `npm run build` (in `frontend/`): `✓ Compiled successfully`, generated 8/8 static pages (`/`, `/_not-found`, `/complaints`, `/file`, `/profile`, `/water`), exit 0.
- `npx next start -H 127.0.0.1 -p 3000` + browser subagent verification at `http://127.0.0.1:3000` (`1440x900` and `360x740`).

## 5. Results
- Acceptance criteria:
  - Next.js, Tailwind, shadcn/ui primitives, light/dark themes, PWA manifest & SW: **PASS**.
  - Strict `100dvh` no-page-level-scroll app-shell at `1440x900` and `360x740`: **PASS** (bounding-box checks confirmed `html` & `body` match viewport `1440x900` and `360x740` exactly on `/`, `/water`, and `/complaints`; floating SOS and AI buttons sit cleanly inside the viewport above the mobile bottom tab bar; SOS, AI, and dark-mode toggles verified).
- Tests: `2 passed, 0 failed` (`vitest`), `next lint` clean, `next build` exit 0.
- Screenshots / recordings (host-verified):
  - `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/57cf398a-1786-4d61-b743-37dc48a35032/final_step_12.png` (1440x900 desktop AppShell verified via `read_file`).

## 6. Decisions and assumptions
- Placed floating SOS and AI triggers inside `<main className="relative ...">` so they automatically clear the mobile bottom tab bar (`64px`) and never overlap the desktop left sidebar (`256px`) or right panel (`320px`).
- Kept shell strings in `frontend/messages/en.json` wrapped by `getShellMessages()` so T-004 (`next-intl`) can wire all 8 locales without refactoring component markup.

## 7. Problems, risks, TODOs
- Initial `next build` failed due to an empty `node_modules/@types/prop-types` folder left from an interrupted earlier install; resolved by reinstalling `@types/prop-types --no-save`.
- `webview_browser` blocks `page.evaluate` on `window`/`document`, so root dimensions were verified via `viewportSize()` + `html`/`body`/`main`/`nav` bounding boxes and visual screenshot inspection.

## 8. Next task
- **T-004: i18n framework** — `next-intl` with `/{locale}/...` routing, all 8 locale files (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`), top-bar globe language switcher, Noto Sans Indic fonts, key-parity check script, backend locale files, and `LanguageContext`.
