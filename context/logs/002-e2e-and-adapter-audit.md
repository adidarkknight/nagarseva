# Log 002 — Playwright E2E Test Suite & External API Adapter Audit

## Prompt / Scope
1. Set up a comprehensive Playwright test suite verifying all user flows, checking for page-level scroll violations (`scrollHeight <= innerHeight`, `scrollWidth <= innerWidth`), and validating UI rendering at `360px` (`360x800`) and `1440px` (`1440x900`) viewports.
2. Audit all external API adapters under `server/adapters/` and write unit tests guaranteeing mock fallbacks activate seamlessly when live credentials are absent from `process.env`.

## Adapter Audit & Hardening (`server/adapters/*`)
- **`server/adapters/llmAdapter.ts`**: Replaced import-time static `ai` / `audioAi` singletons and static `APP_CONFIG` provider flags with per-call `hasLiveGeminiCredentials()`, `resolveLlmProvider()`, `resolveSttProvider()`, `resolveTtsProvider()`, and `getGeminiClient()`. Fixed urgency regex to match `urgently` in addition to `urgent`.
- **`server/adapters/kycAdapter.ts`**: Added `hasLiveDigilockerCredentials()` and `resolveKycProvider()` so requesting `digilocker` without `DIGILOCKER_CLIENT_ID`/`DIGILOCKER_CLIENT_SECRET` falls back seamlessly to `digilocker_mock` (`isMockFallback: true`, `fallbackReason: 'missing_live_credentials'`) while strictly preserving `XXXX-XXXX-NNNN` masking.
- **`server/adapters/telephonySmsAdapter.ts`**: Added `hasLiveSmsCredentials()`, `resolveSmsProvider()`, `hasLiveTelephonyCredentials()`, and `resolveTelephonyProvider()` covering MSG91, Fast2SMS, Exotel, and Twilio, falling back to `console` / `mock` (`isMockFallback: true`) when credentials are missing.
- **`server/adapters/weatherAdapter.ts`**: Added `clearWeatherCache()`, `WEATHER_MOCK_MODE` flag, `isMockFallback` metadata, and `finally { clearTimeout(timer); }`.
- **`server/adapters/mapsAdapter.ts`**: Added `clearMapsCache()`, `MAPS_PROVIDER=mock` / `MAPS_MOCK_MODE=true` support, and `findNearbyCivicPlacesWithMeta()` exposing fallback status while preserving `findNearbyCivicPlaces()` backwards compatibility.
- **`server/routes.ts` & `.env.example`**: Updated `/health` and `/auth/otp/request` to query dynamic adapter resolvers; replaced short `Math.random` ranges for water tanker `order_code` and `trip_code` with 6-character `crypto.randomBytes(3)` suffixes to eliminate `UNIQUE constraint failed: tanker_trips.trip_code` collisions across repeat runs; updated `.env.example` placeholder keys.

## Test Suites Added
- **`server/adapters.test.ts`**: 5 unit tests verifying seamless fallback behavior across LLM/STT/TTS/Translation, DigiLocker KYC + Aadhaar masking, SMS/Telephony providers, Open-Meteo weather/AQI, and Overpass OSM nearby places.
- **`playwright.config.ts` & `tests/e2e/nagarseva.spec.ts`**: Automated E2E verification across `desktop-1440` (`1440x900`) and `mobile-360` (`360x800`), asserting zero page-level vertical/horizontal scroll across all routes/drawers/languages, dark mode persistence, demo auth switching, 4-step complaint wizard + AI polish + feed support/translate, Water Tanker order/batching/OTP delivery/WCI crisis & agri layer, Civic Hub charts/near-me/IVR/SMS, Worker geofence proof validation + Citizen closure verify, Admin masked KYC queue, SOS drawer, and AI Assistant drawer.

## Commands & Verification
- `npm test`: `7/7` (`server/core.test.ts`) + `5/5` (`server/adapters.test.ts`) passed.
- `npm run test:e2e`: `2/2` (`desktop-1440` & `mobile-360`) passed.
- `compile_applet` & `lint_applet`: verified clean after final edits.
