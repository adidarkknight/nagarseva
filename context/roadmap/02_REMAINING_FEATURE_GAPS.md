# Step 2: Remaining Code & Feature Gaps (`F1`–`F17`)

Code inspection against `context/PROJECT_GAP_REGISTER.md` and `context/COMPONENT_REGISTRY.md` shows the following items are still **partially implemented or missing** in `server/` and `src/` and should be completed after Step 1 tests pass:

---

## 1. High-Priority Feature Completions
- [x] **F6 (`GAP-016`): Tanker Routing & Driver Delivery Proof**
  - [x] Integrated **OSRM** (`optimizeTripWithOsrm` in `server/geo.ts`) with 3.5s timeout fallback to 2-opt Haversine.
  - [x] Added **QR code delivery confirmation** (`delivery_qr_token` + dual OTP/QR check) + **geotagged delivery photo** capture (`capture="environment"`) in `server/routes.ts` & `src/components/WaterModule.tsx`.
  - [x] Added `adjacentWardMap` clustering support in `batchWaterTankerOrders`.
  - [x] Added standalone **Driver Console** tab (`subTab === 'driver'`) in `src/components/WaterModule.tsx`.
- [x] **F7 (`GAP-017`): WCI Heatmap, PDF Export & Live Agri Sync**
  - [x] Leaflet heatmap layer toggle + historical WCI trend strip (`/water/wci-history`) in `src/components/WaterModule.tsx`.
  - [x] **PDF / Print export** alongside existing CSV export.
  - [x] Live periodic sync adapter for **ISRIC SoilGrids / CGWB** (`AGRI_LIVE_SYNC=true` in `wci_nightly` job in `server/jobs/scheduler.ts`).
- [x] **F4 & F8 (`GAP-014`, `GAP-018`): Bhashini Voice & RAG Vector Chunks**
  - [x] Implemented **Bhashini ULCA/Dhruva** adapter (`server/adapters/bhashiniAdapter.ts`) for Indic STT/TTS/NMT and wired into `llmAdapter.ts`.
  - [x] Added `kb_chunks` table (`server/db.ts`) and chunk-first RAG retrieval (`searchKnowledgeBase` in `llmAdapter.ts`).
  - [x] Multi-turn conversational slot-filling UI polish in `AiAssistantDrawer.tsx` and 8-language IVR audio cache pre-generation script (`npm run ivr-audio`, `server/scripts/pregen-ivr-audio.ts`).
- [x] **F13 (`GAP-023`): AI Vision Before/After Check** *(Implemented in `server/adapters/llmAdapter.ts` & wired into `/operations/worker/proof`)*
  - [x] Added `compareBeforeAfterPhotos` using Gemini multimodal Vision (when `GEMINI_API_KEY` is configured) with advisory fallback, while keeping geofence (`<=75m`), timestamp (`<=20m`), and `capture="environment"` hard-enforced.

---

## 2. Medium-Priority Feature Completions
- [x] **F1 (`GAP-011`)**: Added optional **Google/Gmail OAuth** start endpoint (`/auth/google/start`) and button in `ProfileAndGamificationView.tsx` (requires `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` in `.env` for live sign-in).
- [x] **F3 (`GAP-013`)**: Added Nominatim address-search autocomplete in `src/components/FileComplaintWizard.tsx` and `createPresignedUploadTarget` + `POST /api/v1/media/presign` in `server/adapters/storageAdapter.ts` & `server/routes.ts`.
- [ ] **F5 (`GAP-015`)**: *(Code sweep done; human native review remaining)*
  - [ ] Conduct human native-speaker review across `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa` JSON files (`245` keys each, currently `"_reviewed": false`) and update `"_reviewed": true` once verified.
  - [x] Swept recent UI additions into all 8 locale JSONs (`245` matching keys).
- [x] **F12 (`GAP-022`)**: Genuine OSM `opening_hours` parsing (`parseOsmOpeningHours`), `bus_stop` support, map/list/split view toggle, and `water_atm`/`bus_stop` filter chips implemented in `server/adapters/mapsAdapter.ts` & `src/components/CivicUtilitiesView.tsx`.
- [x] **F15 (`GAP-025`)**: **CPCB AQI** cross-check adapter (`fetchCpcbAqiCrossCheck`) and city/ward weather selector implemented in `server/adapters/weatherAdapter.ts`, `server/routes.ts`, & `src/components/HomeView.tsx`.
- [x] **F17 (`GAP-027`)**: Added `type=team` department leaderboard endpoint (`server/routes.ts`) and **Teams** leaderboard UI tab (`src/components/ProfileAndGamificationView.tsx`).
