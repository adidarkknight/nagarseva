# Step 2: Remaining Code & Feature Gaps (`F1`–`F17`)

Code inspection against `context/PROJECT_GAP_REGISTER.md` and `context/COMPONENT_REGISTRY.md` shows the following items are still **partially implemented or missing** in `server/` and `src/` and should be completed after Step 1 tests pass:

---

## 1. High-Priority Feature Completions
- [ ] **F6 (`GAP-016`): Tanker Routing & Driver Delivery Proof**
  - Integrate **OSRM** (or configurable routing API) in `server/geo.ts` for real road-distance trip ordering instead of straight-line Haversine.
  - Add dedicated **Driver App View** + **QR code delivery confirmation** + **geotagged delivery photo** capture in `src/components/WaterModule.tsx`.
  - Add `adjacent-ward` clustering tolerance in `clusterTankerOrders`.
- [ ] **F7 (`GAP-017`): WCI Heatmap, PDF Export & Live Agri Sync**
  - Add Leaflet heatmap layer toggle + historical WCI trend chart in `src/components/WaterModule.tsx`.
  - Add **PDF export** alongside existing CSV export.
  - Add live periodic sync adapter for **ISRIC SoilGrids / CGWB / India-WRIS** (with source + `last_verified_at`).
- [ ] **F4 & F8 (`GAP-014`, `GAP-018`): Bhashini Voice & RAG Vector Chunks**
  - Implement **Bhashini ULCA/Dhruva** adapter for Indic STT/TTS/NMT (currently browser Web Speech + Gemini/mock fallback).
  - Add `kb_chunks` table + multilingual embedding/chunk retrieval for RAG citations (`last_verified_at`), plus multi-turn conversational slot-filling in `AiAssistantDrawer.tsx` & `server/adapters/llmAdapter.ts`.
  - Generate/cache 8-language IVR audio prompts and support real Exotel/Twilio TwiML/XML responses in `telephonySmsAdapter.ts`.
- [ ] **F13 (`GAP-023`): AI Vision Before/After Check**
  - Replace advisory placeholder in `server/adapters/llmAdapter.ts` with real Gemini Vision comparison on before/after complaint photos, while keeping geofence (`<=75m`) + timestamp (`<=20m`) + `capture="environment"` hard-enforced.

---

## 2. Medium-Priority Feature Completions
- [ ] **F1 (`GAP-011`)**: Add optional **Gmail OAuth** login flow if required for citizen onboarding.
- [ ] **F3 (`GAP-013`)**: Add Nominatim address-search autocomplete in `src/components/FileComplaintWizard.tsx` and confirm `S3 / Cloudflare R2` presigned upload path in `server/adapters/storageAdapter.ts` for multi-instance production.
- [ ] **F5 (`GAP-015`)**:
  - Conduct native-speaker review across `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa` JSON files and update `"_reviewed": true` once verified.
  - Sweep `src/components/*.tsx` for any remaining hardcoded English UI strings and localize backend error codes.
- [ ] **F12 (`GAP-022`)**: Add map/list view toggle parity, genuine OSM `opening_hours` parsing (without defaulting unknown to `'Open'`), ATM/bus-stop filters, and explicit offline-cache badge in `CivicUtilitiesView.tsx`.
- [ ] **F15 (`GAP-025`)**: Add **CPCB AQI** cross-check adapter and city/ward selector on the weather widget in `HomeView.tsx`.
- [ ] **F17 (`GAP-027`)**: Add team points sharing & monthly worker leaderboard UI tabs in `ProfileAndGamificationView.tsx`.
