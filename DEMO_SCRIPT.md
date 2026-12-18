# NagarSeva — 3-Minute Hackathon Demo Script

> **Theme:** Red & Orange Civic Command Engine (`#DC2626` / `#EA580C` / `#FF9933`)  
> **Live Stack:** React 19 + Vite 8 + Express 4 + SQLite (`node:sqlite`) / PostgreSQL (`pg`) + WebSockets & SSE

---

## 0:00 – 0:20 | Boot & Command Center
1. Open the app — show the **1.2s skippable boot splash** (`NagarSeva // Smart City Engine`).
2. Highlight the **Live Civic Resolution Topology** pipeline on `HomeView` (`Reported → Auto-Routed → Proof Verified → Resolved`).
3. Press **`Ctrl+K` / `Cmd+K`** to open the Command Palette and jump straight to any module, or click the **System Health (`GET /health`)** pill to show live DB & latency telemetry.
4. Toggle **8-Language Dynamic Switch** (`en, hi, mr, ta, te, bn, gu, pa`) and show the entire UI & gamification tags update live.

## 0:20 – 1:10 | Citizen Complaint Filing & AI Assistant
1. Log in as **Citizen** (`citizen@nagarseva.in`) or use the Instagram-style **Profile Switcher**.
2. Open **File Complaint** → pick category, GPS/drag-pin map (auto-assigns ward & department), attach photo/voice note, and submit.
3. Show the generated ticket ID (`NS-IND-YYMM-XXXXXX`), **duplicate detection**, and **`+1` Priority Boost** in the Community Feed.
4. Open the **AI Assistant** drawer → describe an issue in Hindi/English or tap a quick template → confirm the structured card to file or track a ticket.

## 1:10 – 1:50 | No Fake Closures (Worker Proof → Citizen Verification)
1. Switch to **Field Worker** (`worker@nagarseva.in`) via the Profile Account Switcher.
2. Open the assigned ticket → upload **geotagged/timestamped "After" photo proof** (validated within 75m radius + Gemini Vision advisory check; DB trigger enforces proof row).
3. Switch back to **Citizen** → verify **"Is it fixed?"** (`Yes` resolves + awards SLA/gamification points; `No` reopens with shorter SLA + escalates to officer + worker strike).

## 1:50 – 2:30 | Water Tanker Pooling & Water Crisis Index (USP)
1. Open **Water** → submit a tanker request (1,000 / 5,000 / 10,000 L) with GPS pin.
2. Trigger/show **Smart Batching** clustering nearby ward orders into one tanker trip (with litres saved) while **Emergency** orders bypass batching.
3. Show the **Water Crisis Index (WCI) & Agriculture Danger Zones** ward map and **Driver** delivery OTP/QR confirmation.

## 2:30 – 3:00 | IVR / SMS Simulator, Admin & Public Tracking
1. Open **IVR & SMS** → place a simulated toll-free call (`Press 1` language, `Press 2` voice complaint) or send `STATUS <id>` / `TANKER` via SMS chat.
2. Switch to **Admin/Officer** (`admin@nagarseva.in`) → show live Ward/Department/Status filters, KYC verification queue, SLA escalation alerts, and audit logs.
3. Mention public tracking endpoint `GET /api/v1/complaints/track/:trackingCode`, SSE `/api/v1/events`, and OpenAPI `/api/v1/api-docs`.
