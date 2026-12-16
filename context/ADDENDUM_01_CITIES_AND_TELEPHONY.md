# Addendum 01: Demo Cities and Placeholder Telephony

> Place at `context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`.
> This addendum **overrides** `PROJECT_CONTEXT.md` wherever they conflict (mainly Sections 3, 6-F8 and 14-T-005, T-032, T-047).

---

## 1. Prototype scope: four demo cities

The prototype is **multi-city from day one**. Every city-specific record carries a `city_id`. Adding a city later means adding seed data and a config entry, with no code changes.

| city_code | City | Civic body | State | Default language | Map centre (lat, lng) |
|---|---|---|---|---|---|
| `IND` | Indore | Indore Municipal Corporation (IMC) | Madhya Pradesh | hi | 22.7196, 75.8577 |
| `BPL` | Bhopal | Bhopal Municipal Corporation (BMC) | Madhya Pradesh | hi | 23.2599, 77.4126 |
| `MUM` | Mumbai | Brihanmumbai Municipal Corporation (BMC / MCGM) | Maharashtra | mr | 19.0760, 72.8777 |
| `DEL` | Delhi | Municipal Corporation of Delhi (MCD); NDMC and Delhi Jal Board where relevant | Delhi (NCT) | hi | 28.6139, 77.2090 |

Default city for the prototype: `IND` (configurable via `DEFAULT_CITY`). Set the default city's language as the initial language for first-time visitors, and let the user override it.

### Requirements
1. **City selector** in onboarding and in the top bar. The user's city comes from GPS (nearest city centre within 60 km) or from a manual pick. All feeds, maps, stats, helplines, weather, news and leaderboards are filtered by city. Add a "All cities" option on the public transparency dashboard.
2. **Ticket and order IDs** use the city code: `NS-IND-2612-A1B2C3`, `WT-DEL-2612-X9Y8Z7`.
3. **Per-city seed** in `backend/seed/cities/<city_code>/`:
   - `city.json`: name, civic body, state, centre, default language, timezone, bounding box
   - `departments.json`: realistic departments for that city, with water supply handled differently per city (for example, Delhi: Delhi Jal Board; Mumbai: BMC Hydraulic Engineer Department; Indore and Bhopal: the municipal water supply wing)
   - `wards.geojson`: ward or zone polygons (see rule 4)
   - `helplines.json`: city-specific control rooms and water/electricity numbers (placeholders, marked `verified: false`)
   - `water_context.json`: the main water sources and known stress themes, shown as informational text with a source and date field
   - `tankers.json`: demo tanker fleet and depots
   - `demo_complaints.json`: 40-60 sample complaints with realistic spread across wards and categories
4. **Ward boundaries**: try real open data first (Datameet / OSM / the city's open data portal) and keep the license and source in `seed/cities/<code>/SOURCES.md`. If a file cannot be obtained during the build, **generate synthetic demo wards** (a grid or Voronoi around the city centre) named `Demo Ward 1..N`, and mark the city `data_quality: "synthetic"`. Show a small "Demo data" badge in the UI whenever synthetic data is used. Never present synthetic data as real.
5. **Water Crisis Index** and the heatmap must work per city using the seeded complaints and tanker orders. For the prototype, rainfall, groundwater and soil layers may use sample or open data, with a clear "sample data" label.
6. **Weather and AQI**: query Open-Meteo with the selected city's coordinates (or the user's GPS).
7. **Local news and schemes**: filter by city and state, with national items shown for everyone. Seed a few curated items per city, labelled as sample content.
8. **Leaderboards** are per city and per ward, with the all-India view optional.
9. **Test data accounts** (created by `make seed`): for each city, one admin, one ward officer, three workers, five citizens, and one tanker driver, plus one super admin overall. Print the demo credentials table in the console after seeding, and put it in `docs/DEMO_ACCOUNTS.md`. Use OTP `123456` in demo mode only (`DEMO_MODE=true`).

---

## 2. Placeholder toll-free and SMS (prototype telephony)

No real telecom number is needed for the prototype.

### Configuration
```
IVR_TOLLFREE_DISPLAY=1800-XXX-XXXX     # placeholder shown in the app and docs
SMS_SHORTCODE_DISPLAY=XXXXXX           # placeholder shown in the app and docs
TELEPHONY_PROVIDER=mock                # mock | twilio | exotel
SMS_PROVIDER=console                   # console | msg91 | fast2sms
DEMO_MODE=true
```
- The placeholders must be **clearly fake** (letters like `XXX`, not a plausible real number), and everything that shows them reads them from config so they can be swapped in one place.
- Every screen that shows the toll-free number must show it from `IVR_TOLLFREE_DISPLAY`, and the tap-to-call link must be disabled in demo mode, with a tooltip "Demo number".

### Built-in simulators (these make the IVR and SMS demonstrable without a real number)
1. **IVR phone simulator** (a web page at `/[locale]/demo/ivr`, visible only when `DEMO_MODE=true`):
   - A phone-style dial pad UI. The user enters a caller number, presses "Call", hears the prompts (TTS in the selected language, played in the browser), and presses digits that the page sends to the **same webhook endpoints** the real provider would call.
   - A microphone button to "record a voice message" for the file-complaint branch.
   - A log panel showing each webhook request and response (for debugging and for the demo).
2. **SMS simulator** (`/[locale]/demo/sms`): an inbox view showing every outbound SMS (OTP, ticket ID, status updates) per phone number, and an input to send inbound keyword commands (`STATUS <id>`, `COMPLAINT`, `TANKER`).
3. **CLI**: `make ivr-sim` runs a terminal version of the call flow for tests.
4. The IVR menu, language memory per phone number, the 8 languages, and the outbound "Is it fixed?" verification call must all work in the simulator exactly as in the spec (F8 and F13).
5. The `TelephonyProvider` interface must be written so that switching to Twilio or Exotel needs **only** a new adapter class and env values. Write `docs/GO_LIVE_TELEPHONY.md` explaining: how to get a toll-free number from an Indian provider, DLT registration for SMS templates, what to put in the webhook URL fields, and a checklist to test.

---

## 3. Changes to the execution plan

Add or modify these tasks (keep numbering, add `a` suffixes where needed):

- **T-005 (modified)**: the data model includes `cities` and a `city_id` on all city-scoped tables. The seeder loads the four cities from `backend/seed/cities/`.
- **T-005a**: the city selector UI and city-aware API middleware (`X-City` header or the user's city).
- **T-032 (modified)**: build the telephony mock provider and the webhook layer first.
- **T-034a**: the **IVR phone simulator** and **SMS simulator** pages, the `make ivr-sim` command, and `docs/GO_LIVE_TELEPHONY.md`.
- **T-047 (modified)**: `make seed` must produce the full multi-city demo (accounts, complaints, tanker trips, leaderboards), and the README must include a **5-minute demo script** that walks through the best features in order:
  1. Switch the language to Hindi.
  2. File a complaint by voice.
  3. Show the duplicate detection and the +1 raising its priority.
  4. Show the worker closing it with proof, and the citizen verification.
  5. Order a tanker with 3 nearby orders merging into one trip.
  6. Show the crisis map.
  7. Show the leaderboard and the points.
  8. Show the IVR simulator.

---

## 4. Acceptance criteria for this addendum

- `make seed` loads all four cities with no errors, and the city switcher changes the data on every screen.
- With no external keys beyond the optional Gemini key, the whole demo works, including voice prompts through browser TTS.
- Synthetic data is always labelled. The placeholder numbers are always read from config.
- The IVR simulator and the SMS simulator reproduce every branch of the IVR menu in all 8 languages.
