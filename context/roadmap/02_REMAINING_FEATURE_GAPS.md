# Step 2: Remaining Code & Feature Gaps (`F1`–`F17`)

Code inspection against `context/PROJECT_GAP_REGISTER.md` and `context/COMPONENT_REGISTRY.md` shows the following items are still **partially implemented or missing** in `server/` and `src/` and should be completed after Step 1 tests pass:

---

## 1. High-Priority Feature Completions
- [x] **F6 (`GAP-016`): Tanker Routing & Driver Delivery Proof** *(Code implemented; pending Node.js runtime test)*
  - [x] Integrated **OSRM** (`optimizeTripWithOsrm` in `server/geo.ts`) with 3.5s timeout fallback to 2-opt Haversine.
  - [x] Added **QR code delivery confirmation** (`delivery_qr_token` + dual OTP/QR check) + **geotagged delivery photo** capture (`capture="environment"`) in `server/routes.ts` & `src/components/WaterModule.tsx`.
  - [x] Added `adjacentWardMap` clustering support in `batchWaterTankerOrders`.
  - [ ] Dedicated standalone Driver App tab/view (optional UX enhancement).
- [x] **F7 (`GAP-017`): WCI Heatmap, PDF Export & Live Agri Sync** *(Heatmap, WCI trend & PDF/Print implemented; live external SoilGrids/CGWB sync pending)*
  - [x] Leaflet heatmap layer toggle + historical WCI trend strip (`/water/wci-history`) in `src/components/WaterModule.tsx`.
  - [x] **PDF / Print export** alongside existing CSV export.
  - [ ] Live periodic sync adapter for **ISRIC SoilGrids / CGWB / India-WRIS** (with source + `last_verified_at`).
- [x] **F4 & F8 (`GAP-014`, `GAP-018`): Bhashini Voice & RAG Vector Chunks** *(Code implemented; pending Node.js runtime test & live credentials)*
  - [x] Implemented **Bhashini ULCA/Dhruva** adapter (`server/adapters/bhashiniAdapter.ts`) for Indic STT/TTS/NMT and wired into `llmAdapter.ts`.
  - [x] Added `kb_chunks` table (`server/db.ts`) and chunk-first RAG retrieval (`searchKnowledgeBase` in `llmAdapter.ts`).
  - [x] Multi-turn conversational slot-filling UI polish in `AiAssistantDrawer.tsx` (passes `history` and prompts for missing ward/location or tanker quantity with quick-reply chips); pre-generated 8-language IVR audio cache (`telephonySmsAdapter.ts`) remains open.
- [x] **F13 (`GAP-023`): AI Vision Before/After Check** *(Implemented in `server/adapters/llmAdapter.ts` & wired into `/operations/worker/proof`)*
  - [x] Added `compareBeforeAfterPhotos` using Gemini multimodal Vision (when `GEMINI_API_KEY` is configured) with advisory fallback, while keeping geofence (`<=75m`), timestamp (`<=20m`), and `capture="environment"` hard-enforced.

---

## 2. Medium-Priority Feature Completions
- [ ] **F1 (`GAP-011`)**: Add optional **Gmail OAuth** login flow if required for citizen onboarding.
- [ ] **F3 (`GAP-013`)**: Add Nominatim address-search autocomplete in `src/components/FileComplaintWizard.tsx` and confirm `S3 / Cloudflare R2` presigned upload path in `server/adapters/storageAdapter.ts` for multi-instance production.
- [ ] **F5 (`GAP-015`)**:
  - Conduct native-speaker review across `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa` JSON files and update `"_reviewed": true` once verified.
  - Sweep `src/components/*.tsx` for any remaining hardcoded English UI strings and localize backend error codes.
- [x] **F12 (`GAP-022`)**: Genuine OSM `opening_hours` parsing (`parseOsmOpeningHours`), `bus_stop` support, map/list/split view toggle, and `water_atm`/`bus_stop` filter chips implemented in `server/adapters/mapsAdapter.ts` & `src/components/CivicUtilitiesView.tsx`.
- [x] **F15 (`GAP-025`)**: **CPCB AQI** cross-check adapter (`fetchCpcbAqiCrossCheck`) and city/ward weather selector implemented in `server/adapters/weatherAdapter.ts`, `server/routes.ts`, & `src/components/HomeView.tsx`.
- [ ] **F17 (`GAP-027`)**: Add team points sharing & monthly worker leaderboard UI tabs in `ProfileAndGamificationView.tsx`.
