# Frontend Reference Analysis

Inspected live via Playwright CLI (`1440x900` desktop viewport) prior to frontend engineering updates.

## Reference 1: `https://aditya2438.github.io/PortFolio/`
- **Capture**: DOM snapshot + desktop/scrolled screenshots (`.playwright-cli/ref1-desktop.png`, `.playwright-cli/ref1-scroll.png`).
- **Observed Visual Patterns**:
  - Deep obsidian canvas (`rgb(7, 7, 10)`) paired with low-contrast architectural hairline grid (`1px` subtle borders `rgba(255,255,255,0.08)`), muted indigo/cyan ambient radial depth behind the hero, and high-contrast bone-white display type.
  - Compact top navigation bar with clean spacing, search/command affordance, and focused section links.
  - Asymmetric hero balance pairing clear typography, concise status metadata, and a compact interactive visual/telemetry module on the right without overflowing the viewport.
  - Clean card surfaces with `1px` borders, crisp `tabular-nums` numerical readouts, pipeline step diagrams, and tabbed code/API preview blocks.
- **Explicit Anti-Patterns Rejected for NagarSeva**:
  - Rejected `// COMMENT_TAG` section prefixes, `>_` terminal markers, fake engine version strings (`v4.8`), and blinking dot indicators — NagarSeva uses authentic municipal-civic prose, clean icons, and natural typography without code-comment aesthetics.

## Reference 2: `https://port-folio-gold-eight-66.vercel.app/`
- **Capture**: Full DOM accessibility snapshot (`.playwright-cli/page-2026-12-17T12-30-22-757Z.yml`). *Limitation*: `playwright-cli screenshot` timed out at `20000ms` / `15000ms` waiting on continuous intro/canvas font stability on Vercel; layout structure was verified directly from the DOM tree.
- **Observed Architectural & Layout Patterns**:
  - Editorial hero featuring interactive audience/role toggles and an immediate 4-column summary KPI strip beneath the hero.
  - Single-row category filter tabs, concise horizontal process flow strips (`→` arrows), and calm bordered row lists separated by thin dividers without noisy badge clutter.
  - Crisp footer cadence and dual-theme readiness.

## Reference 3: `https://aditya-chouhan.vercel.app/`
- **Capture**: Inspected live via Playwright CLI (`.playwright-cli/ref3-desktop.png`).
- **Observed Status**: Returned HTTP **404 (`DEPLOYMENT_NOT_FOUND`)**. Recorded cleanly as unavailable; zero assumptions invented.

## Transfer Matrix Applied to NagarSeva
1. **Surface Depth & Contrast**: Refined light (`#F8FAFC` / `#FFFFFF`) and dark (`#090D16` / `#101826`) obsidian-tinted civic surfaces with crisp `1px` hairline borders and restrained `#0F3D5E` / `#14B8A6` civic-teal accents.
2. **Typography & Tabular Discipline**: `Plus Jakarta Sans` + `DM Sans` + `JetBrains Mono` (`tabular-nums`) with clean `clamp()` display scale, zero `//` comment prefixes, and zero pill-badge clutter.
3. **Motion System**: CSS compositor-only (`transform`, `opacity`) fade-rise stagger, subtle card lift (`translateY(-1px)`), active tab indicators, and strict `@media (prefers-reduced-motion: reduce)` respect.
4. **App-Shell Compliance**: Preserves `100dvh` zero page-level scroll (`overflow: hidden` root with internal `.panel-scroll` panes) across `360px` and `1440px` viewports.
