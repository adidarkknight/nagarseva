# NagarSeva — Render Deployment Audit (`DEPLOY_AUDIT.md`)

- **Date**: 2026-12-18
- **Target Repository**: `https://github.com/anshikachouhan321/Nagar-seva-.git` (`main`)

---

## 1. Actual Stack Observed
- **Frontend**: React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + Leaflet + Recharts + `vite-plugin-pwa` (builds static SPA to `dist/`).
- **Backend**: Node.js (`>=22.0.0`, built-in `node:sqlite`) + Express 4 + TypeScript (`tsx`) + `ws` (WebSockets) + `@google/genai`, entry point `server.ts`.
- **Database**: Currently `node:sqlite` (`WAL` mode, 40+ tables) at `DATABASE_PATH` (`./data/nagarseva.db`). Render PostgreSQL (`DATABASE_URL`) is added for health checks, `database/schema.sql`, `database/seed.sql`, `db:migrate`, and `db:seed`.

---

## 2. How to Run Locally
```powershell
npm install
copy .env.example .env
npm run seed
npm run dev
```
Open `http://localhost:3000`.

---

## 3. Environment Variables Read by the Code
- **Core & Security**: `NODE_ENV`, `ENV`, `PORT`, `APP_NAME`, `APP_URL`, `CLIENT_URL`, `CORS_ORIGIN`, `SECRET_KEY`, `KYC_ENCRYPTION_KEY`, `KYC_ENCRYPTION_KEY_ID`, `KYC_PREVIOUS_KEYS`, `KYC_DOC_RETENTION_DAYS`, `AUTO_SEED`, `ENABLE_JOB_SCHEDULER`.
- **Database & Storage**: `DATABASE_PATH`, `DATABASE_URL`, `STORAGE_PROVIDER`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`.
- **Frontend Build**: `VITE_API_URL`.
- **AI, Voice & Civic**: `LLM_PROVIDER`, `STT_PROVIDER`, `TTS_PROVIDER`, `GEMINI_API_KEY`, `BHASHINI_USER_ID`, `BHASHINI_API_KEY`, `MAPS_PROVIDER`, `MAPS_MOCK_MODE`, `WEATHER_MOCK_MODE`, `CPCB_API_KEY`, `OSRM_ENABLED`, `OSRM_URL`, `AGRI_LIVE_SYNC`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **Telephony, SMS & KYC**: `KYC_PROVIDER`, `SMS_PROVIDER`, `TELEPHONY_PROVIDER`, `MSG91_AUTH_KEY`, `FAST2SMS_API_KEY`, `FAST2SMS_SENDER_ID`, `DLT_ENTITY_ID`, `DLT_TEMPLATE_OTP`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `EXOTEL_API_KEY`, `DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET`, `DIGILOCKER_REDIRECT_URI`, `TELEPHONY_WEBHOOK_SECRET`, `ALLOW_DEV_IVR_SIMULATOR`.

---

## 4. Hardcoded Paths, Gaps & Render Blockers Found
1. **No CORS middleware in `server.ts`**: Separate Render Static Site (`nagarseva-web.onrender.com`) cannot send `credentials: 'include'` requests to `nagarseva-api.onrender.com` without `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true` + `OPTIONS` preflight handling.
2. **Relative `/api/v1` and `window.location.host` WebSocket URLs in `src/lib/api.ts` and `src/components/WaterModule.tsx`**: Static Site hosting requires `VITE_API_URL` prefixing for REST, WebSocket (`wss://`), and CSV export links.
3. **WebSocket Origin Check (`server/ws.ts`)**: Rejects cross-origin upgrades unless `CORS_ORIGIN` / `CLIENT_URL` is explicitly allowlisted.
4. **Missing Root `GET /health`**: Render Blueprint `healthCheckPath: /health` expects `/health` at root (currently only `/api/v1/health` and `/api/v1/ready` exist).
5. **Missing `engines.node` in `package.json`**: Render defaults to Node 18/20 unless `"node": ">=22.0.0"` is pinned (`node:sqlite` requires Node 22+).
6. **PostgreSQL Artifacts (`database/schema.sql`, `database/seed.sql`, `db:migrate`, `db:seed`)**: Missing Render Postgres schema, seed, and `DATABASE_URL` SSL connection check. *(Note: Synchronous `node:sqlite` remains the runtime query driver for local/demo routes; on Render free tier without a persistent disk, SQLite uses ephemeral `/tmp` or container disk, while `DATABASE_URL` Postgres is wired for `/health`, `db:migrate`, and `db:seed`.)*
7. **Missing Render Blueprint & Checklists**: Missing `render.yaml` and `DEPLOYMENT_CHECKLIST.md`.

---

## 5. Fix Plan
1. Add `CORS_ORIGIN` / `CLIENT_URL` middleware in `server.ts` and allowlist in `server/ws.ts`.
2. Add root `GET /health` with SQLite + `DATABASE_URL` Postgres (`pg` Pool + SSL + retry) check and global error handling.
3. Update `src/lib/api.ts` and `src/components/WaterModule.tsx` to use `import.meta.env.VITE_API_URL`.
4. Pin `engines.node >= 22.0.0` in `package.json`, install `pg` + `@types/pg`, and add `database/schema.sql`, `database/seed.sql`, `db:migrate`, and `db:seed`.
5. Create `render.yaml`, `DEPLOYMENT_CHECKLIST.md`, update `.env.example` & `README.md`, verify `npm run lint`, `npm test`, `npm run build`, and push to `https://github.com/anshikachouhan321/Nagar-seva-.git` (`main`).
