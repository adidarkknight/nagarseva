# NagarSeva — Brand & UI Rules

## Brand Palette (Vibrant Indian-Flag Civic Theme)
- **Saffron Accent:** `#FF9933` (deepened `#C25E00` / `#D97706` when used as text or border on light surfaces for WCAG AA 4.5:1 contrast)
- **Chakra Navy Primary:** `#000080` / `#0F2A6B`
- **India Green Success:** `#138808`
- **Light Surfaces:** Canvas `#FAF9F6`, Surface `#FFFFFF`, Elevated `#F2F4F8`, Border `#D6DCE5`, Text `#0B132B`, Muted `#4A5568`
- **Dark Surfaces:** Canvas `#070D24`, Surface `#0F1B3D`, Elevated `#192A56`, Border `rgba(255, 255, 255, 0.14)`, Text `#F8FAFC`, Muted `#CBD5E1`

## Typography
- **Headings:** `Plus Jakarta Sans`
- **Body & UI:** `Inter` with `Noto Sans` fallbacks for all 8 Indian scripts (`Devanagari`, `Bengali`, `Tamil`, `Telugu`, `Gujarati`, `Gurmukhi`)
- **Numbers & Counters:** `tabular-nums`

## Layout & Component Constraints
- **App Shell:** Fixed `100dvh` viewport with zero page-level scroll (`overflow: hidden` root, internal `.panel-scroll` panes).
- **Controls:** `40px` height (`44px` on mobile), `8px` radius, `12px` card radius, `1px` borders.
- **Accessibility:** WCAG AA `>= 4.5:1` contrast, keyboard focus rings, and `prefers-reduced-motion` support.
- **Scope:** Use CSS variables (`--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--accent`, `--success`, `--warning`, `--danger`) across components; never modify backend schemas or invent dummy endpoints.
