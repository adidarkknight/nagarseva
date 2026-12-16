# NagarSeva: Civic Services and Water Crisis Platform

> Working name: **NagarSeva**. Rename freely. The name lives in one config constant, `APP_NAME`.
> This file is the single source of truth. The AI agent must read it fully before writing any code.
> Place it at `context/PROJECT_CONTEXT.md`.

---

## 0. HOW TO USE THIS FILE (rules for the AI agent)

1. Read this entire file, then read `context/PROGRESS.md` if it exists.
2. Break the work into tasks from Section 14. Do not skip, merge or reorder phases without a written reason in the log.
3. Work on **one task at a time**. A task is done only when its acceptance criteria pass.
4. **After every task, write a log file** at `context/logs/NNN-<task-slug>.md` (format in Section 15) and update `context/PROGRESS.md`. This is mandatory. Never start the next task until the log is saved.
5. Never hard-code secrets. Use `.env` and keep `.env.example` current.
6. Every user-facing string must come from i18n files. No hard-coded text in components.
7. Every external API sits behind an **adapter interface** with a **mock/fallback implementation**. The app must run end-to-end locally with zero paid keys.
8. If something here is ambiguous, pick the simplest sensible option, record the assumption in the log, and continue. Do not stop to ask unless blocked.
9. Do not invent API endpoints. If unsure about an external API, check its official docs and isolate the call in the adapter.

---

## 1. PRODUCT VISION

A citizen-first civic complaint platform for Indian municipal corporations (Nagar Nigam), usable on laptop and mobile. Citizens file complaints (text, photo, voice, AI-assisted). Departments assign teams with deadlines (SLA). The platform stresses **honest, proof-based closure**, **transparency**, **gamification**, and a headline feature: **water crisis management**, covering tanker ordering with smart batching and crisis-zone mapping.

**Core principles**
- No fake closures: closure needs geotagged proof plus citizen confirmation.
- Voice-first and multilingual: 8 languages across UI, AI and IVR.
- Transparent: public stats on pending, ongoing and resolved complaints.
- Simple: photo optional, quick login, few taps.
- Resource-wise: one tanker for several nearby orders.

**Languages (BCP-47)**: `en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`. The architecture must allow adding more (Kannada, Malayalam, Odia, Urdu, Assamese) by adding a JSON file plus a config entry.

---

## 2. USER ROLES

| Role | Purpose |
|---|---|
| `citizen` | Files and tracks complaints, orders tankers, earns points |
| `worker` | Field staff. Gets assigned tickets, uploads proof, has SLA countdown |
| `dept_officer` | Ward/department supervisor. Assigns and reassigns, handles escalations |
| `admin` | Platform admin (you and your tech team). Verifies users, moderates, analytics |
| `super_admin` | Manages admins, config, audit logs |

Every account has a unique **username/handle** (`@name`) and a public profile page, Instagram or X style (avatar, bio, badges, title, stats, streak). Contact details are never public.

---

## 3. TECH STACK (all free-tier friendly)

### Frontend (`/frontend`)
- **Next.js 14+ (App Router) + TypeScript**
- **Tailwind CSS + shadcn/ui** (accessible components)
- **PWA** (installable on mobile, offline shell). Optional **Capacitor** later to ship Android and iOS wrappers.
- **next-intl** for i18n with per-language JSON files
- **Zustand** for state, **TanStack Query** for server state
- **Leaflet + react-leaflet + OpenStreetMap** tiles (free, no key); `leaflet.heat` for heatmaps
- **Framer Motion** for transitions
- **MediaRecorder API** for voice notes, **Web Speech API** as a fallback for STT/TTS
- **Recharts** for charts
- **Noto Sans** font families for all Indic scripts (Devanagari, Bengali, Tamil, Telugu, Gujarati, Gurmukhi)

### Backend (`/backend`)
- **Python 3.11+, FastAPI**, async
- **SQLAlchemy 2 + Alembic** migrations
- **PostgreSQL 16 + PostGIS** (geo queries) + **pgvector** (embeddings for duplicate detection and RAG)
- **Redis** (cache, rate limit, leaderboards via sorted sets, streaks, Celery broker)
- **Celery + Celery Beat** (SLA timers, escalations, monthly leaderboard close, notification fan-out)
- **WebSockets** (FastAPI) for live tanker tracking and ticket status
- **Pydantic v2**, **python-jose** (JWT), **passlib/argon2**
- **S3-compatible object storage**: MinIO locally, Cloudflare R2 or Supabase Storage in production
- **pytest** + **httpx** for tests

### AI and language (free options, behind adapters)
| Need | Primary (free) | Fallback |
|---|---|---|
| LLM, tool-calling agent | **Google Gemini API** (Flash model, free tier) | Groq (Llama), OpenRouter free models |
| Speech to text (Indic) | **Bhashini (ULCA/Dhruva) API** (Govt. of India, free for registered users) | Gemini audio input, Web Speech API |
| Text to speech (Indic) | **Bhashini TTS** | Web Speech `speechSynthesis`, gTTS |
| Translation | **Bhashini NMT** | Gemini |
| Embeddings | Gemini embeddings | `sentence-transformers` multilingual MiniLM (local) |
| Image sanity check | Gemini vision | skip |

### Maps, geo, environment (all free)
- **OpenStreetMap tiles**, **Nominatim** (geocode and reverse geocode; respect rate limits, cache results; Photon as alternative)
- **Overpass API** for "What's near me": hospitals, police, toilets, fire stations, pharmacies, water ATMs
- **OSRM** public demo or self-hosted for routing and tanker ETA
- **Open-Meteo**: weather, forecast, and **air quality (AQI)**. No key needed.
- **data.gov.in OGD APIs**: CPCB AQI, rainfall, groundwater, soil health datasets (needs a free key)
- **ISRIC SoilGrids** (soil properties), **India-WRIS / CGWB** (groundwater) datasets for the agri module
- **Ward boundaries**: Datameet / OSM GeoJSON, or the municipal corporation's own file

### News, schemes, budgets
- News: **GNews / NewsData.io** free tier and/or **RSS** feeds (PIB, city news). Cache 30 min in Redis.
- Schemes and budgets: curated seed JSON in `backend/seed/schemes/` (MyScheme has no official public API). Add an admin editor. Keep a `last_verified_at` on each item.

### Telephony (IVR, SMS, OTP)
- **IVR and toll-free**: Indian toll-free (1800) numbers need an Indian telecom partner (**Exotel, Ozonetel, Knowlarity, Servetel**). For development use **Twilio trial** with `ngrok`. Hide this behind a `TelephonyProvider` interface with the same webhook contract.
- **SMS and OTP**: **MSG91 / Fast2SMS** (India needs **DLT registration** for SMS templates). Dev fallback: log OTP to the console.
- **Email**: Resend or Brevo free tier.
- **Push**: Web Push (VAPID) via PWA, optionally Firebase Cloud Messaging.

### eKYC / verification
- **DigiLocker via API Setu** (needs partner onboarding). Build the adapter and a **mock provider** now.
- PAN, Driving License and Aadhaar verification through an aggregator (Sandbox.co.in, Surepass, etc.) as a later adapter.
- **Manual fallback**: the user uploads a document image, and the admin dashboard approves or rejects it.

### DevOps
- Docker + docker-compose, GitHub Actions CI
- Deploy: frontend on **Vercel**, backend on **Render / Railway / Fly.io**, DB on **Neon or Supabase**, Redis on **Upstash**
- Error tracking: Sentry free tier. Logging: structlog (JSON).

---

## 4. REPOSITORY STRUCTURE

```
nagarseva/
├── Makefile
├── README.md
├── docker-compose.yml
├── .env.example
├── context/
│   ├── PROJECT_CONTEXT.md        <- this file
│   ├── PROGRESS.md               <- index of completed tasks (agent maintains)
│   └── logs/                     <- one log per executed task (agent writes)
├── frontend/
│   ├── src/app/[locale]/...      <- routes
│   ├── src/components/
│   ├── src/lib/ (api client, i18n, hooks)
│   ├── messages/{en,hi,mr,ta,te,bn,gu,pa}.json
│   └── public/ (icons, manifest, service worker)
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── core/ (config, security, i18n, logging)
│   │   ├── db/ (session, models/, migrations via alembic)
│   │   ├── api/v1/ (routers)
│   │   ├── services/ (business logic)
│   │   ├── adapters/ (llm, stt, tts, translate, maps, weather, kyc, sms, telephony, storage)
│   │   ├── workers/ (celery tasks)
│   │   ├── ivr/ (flows, prompts)
│   │   └── schemas/
│   ├── seed/ (departments, wards, categories, schemes, helplines)
│   ├── tests/
│   └── alembic/
└── docs/ (API docs, architecture diagram, IVR flow, runbook)
```

### Makefile (required targets)
```
make setup      # install frontend + backend deps, copy .env.example
make infra      # docker compose up -d (postgres+postgis, redis, minio)
make backend    # run FastAPI with reload (uvicorn)
make frontend   # run Next.js dev server
make worker     # run celery worker + beat
make dev        # infra + backend + worker + frontend together
make migrate    # alembic upgrade head
make seed       # load departments, categories, wards, helplines, schemes, demo users
make test       # backend pytest + frontend tests
make lint       # ruff/black + eslint/prettier
make build      # production builds
make clean
```
`make frontend` and `make backend` must work independently.

---

## 5. UI / UX RULES

1. **No page-level scrolling.** The app is an **app-shell** of exactly `100dvh`.
   - Mobile: top bar, content area, bottom tab bar (Home, Complaints, **+ File**, Water, Profile).
   - Desktop: left sidebar, main area, optional right panel.
   - Content is split into **tabs, carousels, swipe cards, paginated lists, bottom sheets, and modals**. If a list is long, paginate it or place it inside a fixed-height internal panel. Never let `body` scroll. Use `overflow: hidden` on html and body.
   - Forms use **multi-step wizards**, one concept per screen.
2. Mobile-first, responsive down to 360px width, thumb-reachable primary actions.
3. A **language switcher** is always one tap away (top bar globe icon). It changes UI, AI chat language, TTS voice, notifications and IVR preference. Persist it in the user profile, local storage and a cookie.
4. A floating **SOS button** is visible on every screen.
5. A global **AI assistant** button is visible on every screen.
6. Accessibility: WCAG AA contrast, large touch targets, screen-reader labels, voice input alongside text everywhere it makes sense, a low-literacy mode (icons plus voice).
7. Light and dark themes. Civic palette: deep blue, water teal, green for resolved, amber for pending, red for danger.
8. Skeleton loaders. Offline banner. Draft complaints are saved locally and synced later (PWA).

---

## 6. FEATURE SPECIFICATIONS

### F1. Authentication and onboarding
- **Citizen signup**: name, mobile number (OTP) or Gmail (OTP/OAuth), choose a unique `@username`, language, ward/area (auto-detect or manual).
- **Identity verification** (one required): Aadhaar, PAN or Driving Licence, via **DigiLocker eKYC** or manual upload.
  - **Compliance, strict**: never store the full Aadhaar number. Store only the last 4 digits, a verification reference or token, and the provider response status. Encrypt any uploaded document at rest, restrict admin access, auto-delete document images after the decision plus N days. Follow the **DPDP Act 2023** (consent screen, purpose limitation, delete-my-data flow).
- **Account states**: `pending_verification -> approved | rejected | suspended | deactivated`. A user can browse while pending but can file complaints only after approval. Make this a config flag so you can relax it for demos.
- **Worker signup**: same details plus **department** and employee ID, with the admin or officer verifying employment. The worker account is not active until approved.
- Three login entry points: Citizen, Worker and Admin/Officer, with a single backend and role-based routing.
- Login: OTP, with optional password, refresh tokens, device sessions list, and rate limiting.

### F2. Admin dashboard (verification and control)
- Queue of pending users and workers with their documents and eKYC result. Approve or reject with a reason (the reason is sent to the user in their language).
- Search and filter users. Suspend, restore or deactivate. View the strike history.
- Department, ward, category and SLA configuration. Tanker fleet management. Content management (schemes, news pins, helplines).
- Fake-complaint review queue. Audit log of all admin actions.
- Analytics: complaints by category, ward and status, SLA breach rate, worker performance, crisis map.

### F3. File a complaint
Fields: **title (tagline)**, **description**, **category and sub-category**, **up to 5 images (optional)**, **voice note (optional, max 2 min)**, **location** (live GPS pin, map-drag, address search or ward pick), anonymous-to-public toggle (identity is always visible to admins).
- Voice-only filing is allowed. The voice note is transcribed (STT), then the AI extracts category, location hints and a title. The user reviews and confirms.
- Image handling: compress client-side, validate type and size, strip EXIF from the public copy (keep GPS in a private field), optional AI check.
- Resilient: works offline as a draft.
- On submit: generate a **unique ticket ID** (format `NS-<CITYCODE>-<YYMM>-<6 chars>`), run **duplicate detection** (F11), compute the **ward** via a PostGIS point-in-polygon query, set the **department** by category, set the **SLA deadline**, and notify.

**Categories (seed, extendable)**
- **Sanitation and Garbage**: uncollected door-to-door waste, overflowing dustbins, open garbage dumps, dirty public toilets, dead animals, burning waste, mosquito and fogging requests
- **Water and Drainage**: irregular or low supply, contamination, leaks, blocked or overflowing drains, sewer backup, open manholes, waterlogging
- **Roads and Streetlights**: potholes, damaged roads, broken footpaths, non-working streetlights, missing signage, damaged dividers
- **Encroachments and Land Use**: road or footpath encroachment, illegal construction, building permission, town planning queries, illegal hoardings
- **Public Spaces and Safety**: parks and gardens upkeep, night shelters, fire services, crematoriums, public toilets, stray animals, tree fall or trimming
- **Electricity** (coordination or forward to the DISCOM): power cuts, damaged poles, hanging wires
- **Health and Sanitation Drives**: stagnant water, vector control, vaccination camps
- **Property Tax, Licences and Certificates**: queries and grievances
- **Traffic and Parking**, **Noise and Pollution**, **Other**

Each category maps to a department, a default priority weight, an SLA in hours, and a base point value (see F17).

### F4. AI agent (in-app assistant)
- Chat plus voice input, in the user's language. Replies are also spoken (TTS) when voice mode is on.
- **Capabilities (tool-calling)**:
  1. **Describe**: the user explains the problem in their own words, and the agent drafts a clean title and description with a "copy" button.
  2. **File directly**: collects the missing fields conversationally, shows a **confirmation card**, then files on the user's confirmation only. Never auto-file without explicit confirmation.
  3. **Quick templates** (chips): power cut, potholes, garbage and cleanliness, water shortage, water contamination, streetlight, drain overflow, order tanker, and so on.
  4. **Order a water tanker** (F6) conversationally.
  5. **Track a complaint** by ID or "my latest".
  6. **Policy and scheme Q&A** using **RAG** over curated government scheme and municipal rules documents (pgvector). It must cite its source and show `last_verified_at`. If it does not know, it says so and does not invent.
  7. **Nearby services** and emergency numbers.
- Tools exposed to the LLM: `create_complaint_draft`, `submit_complaint`, `find_duplicates`, `track_complaint`, `create_tanker_order`, `search_knowledge`, `nearby_places`, `get_helplines`.
- Safety: refuse abuse, detect fake or abusive complaint text, never reveal other users' data, rate limit, log tool calls, never claim a government decision it cannot source.
- Language: a `lang` parameter is injected into the system prompt and into STT/TTS on every request. Switching language mid-chat switches immediately.

### F5. Multilingual system
- Locale routing `/{locale}/...`. Language JSON per locale (`messages/*.json`). Keys are structured by feature.
- Dynamic content (complaint text written by users) is **not** translated by default. Offer a "Translate" button using the adapter. Cache translations.
- **Everything localises**: UI, validation errors, notifications (SMS, push, email), AI replies, TTS voice, IVR prompts, gamification titles and badges, category names, dates, numbers (use `Intl`).
- Backend sends **message keys plus params**, and clients or templates render the text. Server-generated texts (SMS, IVR) use backend locale files in `backend/app/core/locales/`.
- CI check: every key in `en.json` must exist in the other 7 files. The build fails otherwise.
- Provide initial translations with the AI, and mark them `"_reviewed": false` for a native-speaker review before launch.

### F6. Water tanker module (the USP, in its own section/tab "Water")
**Sub-sections**: Order Tanker, Track Order, My Orders, Crisis Zones (map and list), Water Tips and Conservation, Tanker Schedule.

**Order flow**
1. Choose quantity (for example 1000 / 5000 / 10000 L), purpose (drinking, domestic, emergency, construction), urgency (normal, urgent, emergency) and preferred slot.
2. **Details prefill** from the account: name, phone, saved addresses. The user can edit.
3. **Location**: live GPS, drag-pin map, search, or saved addresses (like Zomato or Flipkart). Add a landmark and floor/flat notes.
4. Confirm. The order gets an ID `WT-...`. Payment is configurable: free (municipal), subsidised, or paid (stub for UPI/Razorpay test mode).
5. Notifications and live tracking: `placed -> accepted -> scheduled -> dispatched -> arriving -> delivered -> confirmed_by_citizen`. Driver location is streamed via WebSocket. Delivery needs a geotagged photo and an OTP or QR confirmation by the citizen.

**Smart batching (resource efficiency)**
- A scheduler (Celery, every N minutes) groups pending orders where: same or adjacent ward, within **R metres (default 500 m)**, within a **time window (default 2 hours)**, and the combined quantity is within tanker capacity.
- Algorithm: DBSCAN or a greedy radius clustering on PostGIS points, then a capacity-aware bin pack, then route order by OSRM (nearest-neighbour then 2-opt).
- When 2 or more orders merge, create a **TankerTrip** with multiple `stops`. Notify every citizen ("Your order is combined with N neighbours, ETA ..."). Emergency orders are never delayed by batching.
- Admin dashboard: fleet, trips, capacity use, litres saved by batching (a headline metric).

**Crisis Zones (F7)**: see below.

### F7. Water crisis and agricultural stress map
- **Water Crisis Index (WCI)** per ward, computed nightly:
  `WCI = w1*complaints_density(water, 30d) + w2*tanker_demand_density + w3*recurrence(same area repeat) + w4*rainfall_deficit + w5*groundwater_depletion + w6*avg_resolution_delay`
  Weights live in config. Normalise to 0-100. Levels: `safe < 30`, `watch 30-60`, `high 60-80`, `critical > 80`.
- A map with ward polygons coloured by WCI, plus a heatmap toggle. Click a ward for details: counts, trend, top issues, tanker demand.
- A **ranked list** (name, state/city, WCI, trend arrow). A city and state filter. Export CSV/PDF for **policy makers** (a "Government Insights" tab, admin-only).
- **Agriculture module**: soil fertility and infertility zones (SoilGrids and Soil Health Card datasets), rainfall deficit, groundwater level, district-level overlay. Present as a separate map layer toggle. Label the data source and date for every layer. Do not present modelled data as fact.
- Public view is aggregated only. No personal data.

### F8. IVR and SMS service
- A **toll-free number** (provider-dependent) plus SMS keywords.
- **Webhook-driven** (`/api/v1/ivr/*`) behind the `TelephonyProvider` adapter. Prompts are pre-generated audio per language (TTS) and cached, with a fallback to provider TTS.
- Language is stored by caller phone number, so returning callers hear their language immediately.
- **Main menu (DTMF)**:
  - `1` Change language (1 Hindi, 2 English, 3 Marathi, 4 Tamil, 5 Telugu, 6 Bengali, 7 Gujarati, 8 Punjabi)
  - `2` File a complaint (record a voice message, then STT, AI categorise, confirm with `1` or re-record with `2`, then read the ticket ID aloud and SMS it)
  - `3` Track a complaint (enter the ticket ID or last 6 digits, or use the caller number)
  - `4` Order a water tanker (confirm the saved address or record the address)
  - `5` Emergency numbers
  - `6` Complaint statistics for my ward
  - `7` Repeat the menu
  - `8` Other, either a callback request or a voicemail for the helpdesk
  - `9` Speak with the AI assistant (optional)
- Closure verification call: the system **calls the citizen** ("Is your problem fixed? Press 1 for yes, 2 for no"). `2` reopens and escalates (F13).
- **SMS**: ticket confirmations, status updates, OTP, and keyword commands (`STATUS <id>`, `COMPLAINT`, `TANKER`), sent in the user's language. Respect DLT templates and opt-out.
- Language changes must apply across the call, the SMS, and later the app (shared `preferred_language` on the user or phone record).

### F9. Emergency SOS and helplines
- A floating **SOS** button opens a sheet with one-tap call buttons. Seed list (**verify every number against official sources before launch and keep them editable in the admin panel**):
  112 (Unified Emergency), 100 (Police), 101 (Fire), 102 and 108 (Ambulance), 1091 and 181 (Women helpline), 1098 (Childline), 1930 (Cyber crime), 14567 (Elderline), 1070 and 1078 (Disaster management), 1033 (Highways), plus city-specific numbers (water board, electricity DISCOM, municipal control room).
- Optional "Share my live location to my emergency contact" via SMS or WhatsApp link. Offline-cached list. Works without login.
- **Transparency dashboard (public)**: totals for submitted, pending, ongoing and resolved, with filters by category, ward and period, plus SLA compliance and average resolution time. Aggregated, no personal data.

### F10. Complaint feed, priority and +1
- **Feed** for citizens (public complaints in their area) and a **list view for admins/officers**, with filters: category, ward, status, priority, date, and "near me". Sort: **Priority (default)**, Most supported, Newest, Oldest-pending.
- **+1 / Support / Repost**: a citizen supports an existing complaint with one tap. One support per user per complaint. Supports raise the priority score and move it up the list. The supporter gets notifications for updates.
- **Priority score** (config-driven):
  `P = base_category_weight + a*log2(1+supporters) + b*unique_nearby_reports + c*age_days_overdue + d*severity_flag(safety, health) + e*vulnerable_area_flag + f*sla_breach`
  Priority bands: `low / medium / high / critical`. Recompute on every support, event, and on an hourly Celery job.

### F11. Ticket ID, tracking and duplicate detection
- Unique ticket ID per complaint (see F3). A **Track** screen has a timeline: `submitted -> verified -> assigned -> in_progress -> proof_uploaded -> citizen_verification -> resolved` (or `reopened -> escalated`).
- Tracking shows: **assigned worker's name and contact number** (via a masked or proxy call option if possible), current stage, SLA countdown, and **the reason for any delay** (the officer must select a delay reason, which is shown publicly).
- **Duplicate detection**: before saving, search for open complaints within **100 m (configurable)**, in the same category, created in the last N days, and score text similarity with embeddings (pgvector cosine). If a match exceeds the threshold, show "Similar issue exists, support it instead?". If the user insists, file it and link it, and the officer can **merge**. A merged ticket keeps one master with N supporters, and the child tickets mirror the master's status.

### F12. What's Near Me
- A map with filter chips: hospitals, police stations, fire stations, public toilets, pharmacies, water ATMs/RO points, ATMs, bus stops, shelters, municipal offices.
- Data from **Overpass API**, cached by tile for 24h. List and map toggle. A "Navigate" button opens Google Maps or OSM directions via deep link. Show distance (Haversine) and "open now" if tagged.

### F13. No fake closures (proof-based closure)
1. The worker marks the work done in the **in-app camera only** (no gallery upload) and uploads an **"after" photo**. The server records GPS, timestamp and device info, and verifies the location is within **R m (default 75 m)** of the complaint. Reject a photo whose capture time is stale or whose location is far away.
2. Optionally compare it with the "before" photo (Gemini vision check "same place, issue visibly fixed?"). Treat this as advisory, not final.
3. The system notifies the citizen (push, SMS, **and an IVR call** if enabled): "Is it fixed?" The supporters are also asked.
4. **Yes** -> `resolved`, points are awarded, and a rating and feedback prompt appears. **No** -> `reopened`, the SLA resets with a shorter deadline, the ticket goes to a **senior officer**, and the worker takes a strike. **No response in 72 h** -> auto-resolved with the flag `unconfirmed`, and the admin can sample-audit these.
5. Repeated reopen rates feed into the worker's and department's score.

### F14. Smart assignment and SLA
- **Routing**: category -> department; location -> ward -> zone team. Choose the worker by availability, current workload, skill tag and proximity. Officers can reassign manually.
- **SLA** per category and priority. The **countdown timer** is visible to the worker, officer and citizen.
- **Escalation ladder** (Celery Beat): at 50% of time, a reminder to the worker; at 100% (breach), escalate to the ward officer; at 150%, to the department head; at 200%, to the Commissioner/Admin. Every escalation is logged and notified.
- Pausing the SLA needs an approved reason (for example, awaiting material, the citizen unreachable), and the reason is visible.

### F15. Weather, AQI and environment
- A home widget: temperature, feels-like, humidity, rain chance, a 5-day forecast, **AQI with category and health advice** (Open-Meteo; CPCB as a cross-check). Weather alerts (heat wave, heavy rain) generated from thresholds. Localised and cached for 15 min.

### F16. Govt schemes, budgets, taxes and news
- A **"Glance" tab**: swipeable cards for local news, municipal notices, central and state schemes (eligibility, how to apply, official link), the city budget summary (for example, the sector-wise split), tax due dates, and tips. Each card shows its source and date. Filters by topic and language. Admin-curated and pinned items.
- A daily "city briefing" is generated by the AI from the cached items, in the user's language.

### F17. Gamification
**Citizen**
- **Titles** (by total complaints filed that were **valid**): 5 -> **Town Guard**, 10 -> **Nayak**, 25 -> **Nagar Rakshak** (the agent may add higher tiers at 50, 100 and 250: *Jan Sevak, Nagar Pratinidhi, Civic Champion*). Titles are localised (see the table below).
- **Badges** (Bronze, Silver, Gold, Diamond) per track: *Reporter* (complaints filed), *Supporter* (+1s given), *Streak*, *Water Warrior* (water complaints), *Clean City*, *Verifier* (confirmations given). Show progress bars.
- **Points**: awarded when a complaint is **raised (small)** and **resolved (large)**, and they vary by category. Example base values (config): water crisis 30, sanitation 20, roads 20, safety 30, encroachment 25, others 15. Resolved = 2x base. +1 given = 2 pts (capped per day). Confirmation given = 5. First complaint = bonus.
- **Streaks**: a daily app-open streak (counted once per day per timezone, an IST day). Streak freeze (1 per month). Milestones at 3, 7, 30 and 100 days give bonus points and a badge. The streak also drives a daily "local news and issues" card.
- **Monthly leaderboard**: top **20**, reset on the 1st (Celery job archives to `leaderboard_snapshots`). **Top 3 get special titles** for the month (for example, *Nagar Ratna, Nagar Shreshth, Nagar Mitra*; localised) plus a profile flair. Filters: city, ward and all-time.
- **Fake complaint policy** (admin or officer flags a complaint as fake, with a reason, and the citizen can appeal):
  - Each fake flag: **-100 points**, a rank drop, and a `strike`.
  - **2 strikes**: a warning and a filing restriction (for example, 7 days). **3 strikes**: a suspension (for example, 30 days). **5 or more strikes: the account is deactivated**.
  - All thresholds and durations are config values. The appeals flow goes to the admin. Strikes decay after 12 months without a new one (configurable).
  - Anti-abuse: rate limits, a duplicate-spam penalty, and a per-day complaint cap for new accounts.

**Worker / team**
- **Points**: for completing within the SLA, with **equal points shared across team members**. **Early-completion bonus**: finish in **at most 50% of the allotted time**, and get extra points (a fraction of this applies to before-deadline completions). Citizen **rating (1-5) and feedback** modify the points. Reopened tickets and fake closures subtract points.
- **Worker titles** (localised): **The Problem Solver, The Clean (Swachh Yoddha), The Fixer, Jal Rakshak** (water), **Roshan Saathi** (lights), plus any the agent adds.
- **Worker dashboard**: assigned tasks with SLA countdown, problems solved, average rating, on-time %, earned points, streak, rank, and the badges. **Monthly worker leaderboard** by points and by tickets solved. Team leaderboard.
- Ratings: after resolution, the citizen rates 1-5 with optional tags (Quick, Polite, Clean work, Needs improvement) and a comment.

**Localised title table (seed in `messages/*.json`; the agent fills all 8 languages and flags them for native review)**
| Key | en | hi | mr |
|---|---|---|---|
| title.town_guard | Town Guard | नगर रक्षक | नगर रक्षक |
| title.nayak | Nayak | नायक | नायक |
| title.nagar_rakshak | City Protector | नगर संरक्षक | नगर संरक्षक |
| worker.problem_solver | The Problem Solver | समस्या समाधानकर्ता | समस्या निवारक |
| worker.clean | The Clean | स्वच्छ योद्धा | स्वच्छ योद्धा |
| worker.fixer | The Fixer | सुधारक | दुरुस्तकर्ता |

---

## 7. DATA MODEL (PostgreSQL + PostGIS + pgvector)

Core tables (the agent finalises columns and indexes):
`users`, `user_profiles`, `kyc_records`, `sessions`, `otp_codes`, `roles`, `departments`, `wards` (geometry polygon), `zones`, `categories`, `subcategories`, `complaints` (geometry point, ward_id, dept_id, status, priority_score, sla_due_at, embedding vector), `complaint_media`, `complaint_supports`, `complaint_events` (timeline), `complaint_links` (duplicate or merge), `assignments`, `proofs` (after photo, gps, captured_at), `verifications` (citizen confirm), `escalations`, `ratings`, `workers`, `teams`, `team_members`, `tankers`, `tanker_orders`, `tanker_trips`, `trip_stops`, `driver_locations`, `water_crisis_scores`, `agri_layers`, `points_ledger`, `badges`, `user_badges`, `streaks`, `strikes`, `appeals`, `leaderboard_snapshots`, `notifications`, `ivr_calls`, `ivr_sessions`, `sms_logs`, `helplines`, `schemes`, `news_items`, `kb_documents`, `kb_chunks` (embedding), `audit_logs`, `app_config`.

Notes: UUID primary keys, `created_at/updated_at`, soft delete where relevant, GiST indexes on geometry, an `ivfflat/hnsw` index on embeddings, and a **points ledger (append-only)** so scores are auditable and recomputable.

---

## 8. API SURFACE (REST under `/api/v1`, documented via OpenAPI)

`/auth` (otp/request, otp/verify, refresh, logout), `/users` (me, profile, username check, language), `/kyc` (start, digilocker callback, upload, status), `/admin` (users queue, approve, reject, config, audit), `/complaints` (create, list, get, support, merge, track, categories, nearby-duplicates), `/media` (presigned upload), `/assignments`, `/proofs`, `/verifications`, `/ratings`, `/workers` (dashboard, tasks), `/officers` (queue, reassign, escalations), `/water` (orders, track, trips, crisis-zones, agri-layers), `/ai` (chat, stt, tts, describe, quick-templates), `/ivr` (webhooks: voice, menu, record, status), `/sms` (inbound), `/near-me`, `/weather`, `/aqi`, `/glance` (news, schemes, budgets), `/helplines`, `/stats/public`, `/leaderboard`, `/gamification` (me, badges), `/notifications`, `/health`.
WebSockets: `/ws/tanker/{order_id}`, `/ws/ticket/{id}`.

---

## 9. ADAPTER PATTERN (key requirement)

Each external service has an interface plus a real and a mock implementation, selected by env var (`LLM_PROVIDER=gemini|groq|mock`, `STT_PROVIDER=bhashini|gemini|webspeech|mock`, `TTS_PROVIDER=...`, `KYC_PROVIDER=digilocker|manual|mock`, `SMS_PROVIDER=msg91|fast2sms|console`, `TELEPHONY_PROVIDER=exotel|twilio|mock`, `STORAGE_PROVIDER=minio|r2|supabase`, `MAPS_PROVIDER=osm`).
**Language propagation**: every adapter method takes a `lang` argument, and a `LanguageContext` is resolved per request in this order: explicit param -> user profile -> phone record (IVR) -> `Accept-Language` -> `en`.
Add retries, timeouts, a circuit breaker, caching, and graceful degradation. For example, if the AI is down, show the manual form.

---

## 10. ENVIRONMENT VARIABLES (`.env.example` must list all)

`APP_NAME, ENV, SECRET_KEY, JWT_*, DATABASE_URL, REDIS_URL, S3_*, GEMINI_API_KEY, GROQ_API_KEY, BHASHINI_USER_ID, BHASHINI_API_KEY, BHASHINI_INFERENCE_KEY, DATA_GOV_IN_API_KEY, NEWS_API_KEY, MSG91_*, FAST2SMS_KEY, TWILIO_* / EXOTEL_*, DIGILOCKER_CLIENT_ID/SECRET, VAPID_*, SENTRY_DSN, DEFAULT_CITY, DEFAULT_LANG, *_PROVIDER switches, and every configurable threshold in Section 6 (SLA, radius, strikes, weights)`.

---

## 11. SECURITY AND COMPLIANCE CHECKLIST

- HTTPS only, secure and HttpOnly cookies, CSRF protection, CORS allowlist, rate limits (Redis), input validation, file-type and size checks, and virus-scan hook for uploads.
- RBAC enforced in the backend, not only in the UI. Row-level checks (a citizen sees only their own private data).
- PII encryption at rest for KYC. Aadhaar is never stored in full. Mask phone numbers in public views. Full audit log.
- DPDP Act: consent, data export and delete flows, a retention policy, a privacy policy page in all languages.
- Prompt-injection defence for the AI (treat user text as data; tools are permission-checked server-side).
- OWASP top 10 review. Dependency scanning in CI.

---

## 12. SKILLS REQUIRED (for planning and execution)

**Engineering**: Next.js/React/TypeScript, Tailwind and responsive app-shell design, PWA and service workers, FastAPI and async Python, PostgreSQL, PostGIS, pgvector, SQLAlchemy and Alembic, Redis, Celery, WebSockets, REST and OpenAPI design, JWT/OTP auth and RBAC, Docker, GitHub Actions CI/CD, testing (pytest, Playwright, Vitest).
**AI and language**: LLM tool-calling and agent design, RAG, prompt engineering with guardrails, multilingual NLP, Indic STT/TTS/translation (Bhashini), embeddings and similarity search, vision checks.
**Geo**: Leaflet and OSM, Nominatim, Overpass, OSRM, GeoJSON, spatial clustering (DBSCAN), routing and bin-packing basics.
**Domain**: municipal workflows and SLAs, eKYC and Indian identity rules (DigiLocker, Aadhaar Act, DPDP), IVR design (DTMF, webhooks), telecom constraints (DLT, toll-free), water-resource data (CGWB, India-WRIS), civic-tech UX for low-literacy users.
**Product**: gamification and behavioural design, anti-abuse and trust-and-safety, accessibility and localisation, data privacy.
**Process**: write structured logs, keep migrations reversible, write acceptance tests per feature, write clear docs.

---

## 13. NON-FUNCTIONAL REQUIREMENTS

- Performance: first load under 3s on 4G, an API p95 under 400 ms for list endpoints, and image compression. Paginate everything (this also respects the no-scroll rule).
- Reliability: idempotent writes (a client request key for complaint creation), retries, and a background-job dead-letter queue.
- Observability: structured logs, request IDs, Sentry, a `/health` and `/ready` endpoint.
- Scalability: stateless API, horizontal scaling, a CDN for static assets and media.
- Quality: at least 70% backend test coverage on services, e2e tests for the golden paths (file complaint, close with proof, order tanker, IVR flow simulation).
- Demo mode: `make seed` creates a demo city, wards, departments, sample complaints, tankers, workers, users with every role, and a leaderboard, so the product can be shown without real data.

---

## 14. EXECUTION PLAN (tasks in order; each ends with a log file)

> Tasks are numbered `T-NNN`. The agent may split a task into sub-tasks but must keep the order. Every task has: **Goal, Deliverables, Acceptance**.

### Phase 0: Foundation
- **T-001 Scaffold**: create the repo structure (Section 4), `Makefile`, `docker-compose.yml` (postgis, redis, minio), `.env.example`, `README`, `context/` and `context/logs/`, `context/PROGRESS.md`. *Accept*: `make infra` starts the services; `make setup` succeeds.
- **T-002 Backend skeleton**: FastAPI app, config, logging, `/health`, Alembic init, the test setup. *Accept*: `make backend` serves `/docs`; `make test` runs.
- **T-003 Frontend skeleton**: Next.js, Tailwind, shadcn, the **no-scroll app-shell** (mobile tabs and desktop sidebar), theme, PWA manifest. *Accept*: `make frontend` shows the shell, with no body scroll at 360px and 1440px.
- **T-004 i18n framework**: next-intl, 8 locale files with the shell strings, the language switcher, Noto fonts, the CI key-parity check, backend locale files, and `LanguageContext`. *Accept*: switching language changes the whole shell and persists.

### Phase 1: Identity
- **T-005 Data model v1**: users, profiles, roles, departments, wards, categories, with migrations and seeds.
- **T-006 Auth**: OTP (console and SMS adapter), JWT and refresh, username availability, role guards, sessions.
- **T-007 Signup/login UI**: the three entry points (citizen, worker, admin), the onboarding wizard, and language selection.
- **T-008 KYC**: the `KycProvider` interface plus mock and manual upload, the DigiLocker adapter skeleton, and the consent screen and masking rules.
- **T-009 Admin verification dashboard**: queue, approve and reject with reasons (localised notifications), search, suspend, and the audit log.
- **T-010 Profiles**: the public profile page (`@username`), avatar, and bio.

### Phase 2: Complaints core
- **T-011 Complaint model and APIs**: complaints, media, events, ticket ID, ward resolution via PostGIS, and the SLA assignment.
- **T-012 Media and voice**: presigned uploads, an image limit of 5, compression, a voice recorder, and storage adapters.
- **T-013 File-complaint wizard UI**: category, details, media, location picker (GPS, drag, search), review, and submit. Includes offline drafts.
- **T-014 Feed and priority**: the list view, filters, the priority score engine, and sorting.
- **T-015 +1 / support** and duplicate detection (the geo and embedding search, the "similar issue exists" prompt, and the merge tool).
- **T-016 Tracking**: the timeline, the ticket detail page, and the WebSocket status feed.

### Phase 3: Operations
- **T-017 Assignment and teams**: the routing engine, worker tasks, and the officer console with reassign.
- **T-018 SLA and escalation**: Celery Beat jobs, the ladder, delay reasons, and the pause rules.
- **T-019 Worker app**: dashboard, SLA countdown, in-app camera and geotagged **after** proof, and server-side location and time validation.
- **T-020 Citizen verification and reopen**: push, SMS and the in-app prompt, the confirm or reopen flow, the senior-officer routing, the 72h auto-rule, and ratings and feedback.

### Phase 4: Water USP
- **T-021 Tanker data model, fleet and admin**.
- **T-022 Order flow UI**: the Water section, details prefill, saved addresses, map location, and confirm.
- **T-023 Smart batching engine**: the clustering, capacity and routing, the trips, the notifications, and the litres-saved metric, with unit tests on synthetic data.
- **T-024 Tracking**: driver app view, live location over WebSockets, and OTP delivery proof.
- **T-025 Crisis index**: the nightly WCI job, the ward map, the ranked list, the trends, and CSV/PDF export for the government tab.
- **T-026 Agri layers**: soil, rainfall and groundwater layers with source attribution.

### Phase 5: AI and voice
- **T-027 LLM adapter and agent core**: tool-calling, the guardrails, and the quick-template chips.
- **T-028 Describe and file via AI**: the draft card, the copy button, and the confirm-then-submit flow.
- **T-029 STT/TTS (Bhashini plus fallbacks)**: the voice notes, the voice filing, and the language-aware voices.
- **T-030 RAG knowledge base**: ingest the scheme and municipal documents, with citations and the `last_verified_at` display.
- **T-031 AI tanker ordering and tracking** through chat.

### Phase 6: Telephony
- **T-032 Telephony adapter and IVR webhooks**: the menu tree, the language memory per phone number, and prompt generation in 8 languages.
- **T-033 IVR flows**: file by voice, track, tanker, emergency, stats, and other.
- **T-034 Verification outbound call and SMS commands**, with a simulator script for local testing (`make ivr-sim`).

### Phase 7: Civic utilities
- **T-035 Near me** (Overpass), **SOS and helplines**, and the **offline cache**.
- **T-036 Weather and AQI widget** plus alerts.
- **T-037 Glance tab**: news, schemes, budgets, taxes, the admin CMS, and the AI daily briefing.
- **T-038 Public transparency dashboard** and the category breakdowns.

### Phase 8: Gamification
- **T-039 Points ledger and rules engine**.
- **T-040 Titles, badges and the profile stats**, all localised.
- **T-041 Streaks**, **monthly leaderboards** (top 20 and the top-3 titles), and the snapshot job.
- **T-042 Fake-complaint flow**: the flag, the -100 points, the strikes and restrictions, the appeals, and the deactivation rules.
- **T-043 Worker points**, the early bonus, the rating influence, and the worker leaderboard and titles.

### Phase 9: Hardening
- **T-044 Security pass** (Section 11), the rate limits, and the DPDP pages.
- **T-045 Testing**: unit, integration, and Playwright e2e for the golden paths, plus the **language sweep** (every screen in all 8 languages, with no overflow or clipping and no scrolling).
- **T-046 Performance and accessibility** audit (Lighthouse and axe).
- **T-047 Seed and demo mode**, the docs (`docs/`), the runbook, and the deployment guide (Vercel, Render, Neon and Upstash).
- **T-048 Final review**: reconcile every feature F1-F17 against the code, list gaps in `context/logs/999-final-gap-report.md`.

---

## 15. LOGGING PROTOCOL (mandatory after EVERY task)

Create `context/logs/NNN-<task-slug>.md` (NNN = zero-padded sequence, for example `007-auth.md`) with exactly this structure:

```markdown
# Task T-0XX: <title>
- Date/time (IST):
- Status: completed | partial | blocked
- Phase:

## 1. Prompt / instruction executed
<the exact prompt or instruction you worked from, verbatim>

## 2. Plan
<the steps you intended to take>

## 3. What changed
### Files created
- path: one-line purpose
### Files modified
- path: what changed and why
### Dependencies added
- name@version: reason
### Migrations / DB changes
- ...
### Config / env changes
- ...

## 4. Commands run
<commands and a short outcome for each>

## 5. Results
- Acceptance criteria: each one pass/fail with evidence (test output, screenshot path, curl output)
- Tests: counts passed/failed
- Screenshots / recordings: paths

## 6. Decisions and assumptions
- ...

## 7. Problems, risks, TODOs
- ...

## 8. Next task
- T-0XX: ...
```

Then update `context/PROGRESS.md`, a table with the columns: `Task | Title | Status | Log file | Date | Notes`.
**If a task fails or is partial, still write the log with the exact error**, and do not mark the task completed.

---

## 16. DEFINITION OF DONE (project level)

- All of F1-F17 work end-to-end in demo mode with `make dev`.
- All 8 languages complete across UI, AI, voice, IVR and notifications.
- No page-level scroll anywhere. The app works on 360px mobile and on desktop.
- A proof-based closure cannot be bypassed.
- The tanker batching is demonstrably reducing trips in the seeded scenario.
- Every task has a log, and `PROGRESS.md` is complete.
- The README lets a new developer run the project in 15 minutes.

---

## 17. KNOWN EXTERNAL DEPENDENCIES (honest notes)

- **Toll-free 1800 number, DLT-registered SMS, DigiLocker partner access, and Bhashini credentials** all require registration and approval outside the code. Build everything against the mock and sandbox adapters first, and apply for these in parallel.
- Public Nominatim, Overpass and OSRM servers have fair-use limits. Cache aggressively, and self-host for production.
- The free LLM tiers have rate limits. Keep the fallbacks and the cache enabled.
- Helpline numbers, scheme details and budget figures change over time. Everything must carry a source and a verified date and be admin-editable.
- Machine translations of the 8 languages need native-speaker review before a public launch.
