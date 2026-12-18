# NagarSeva — Civic Services & Water Crisis Platform

NagarSeva is an 8-language civic governance, complaint resolution, proof-based closure, and smart water tanker pooling platform.

## Tech Stack
- **Frontend**: React 19, Vite 8, TypeScript, Tailwind CSS v4, Leaflet, Recharts, `vite-plugin-pwa`
- **Backend**: Node.js (`>=22.0.0`), Express 4, TypeScript (`tsx`), `ws` (WebSockets), `@google/genai`
- **Database**: SQLite (`node:sqlite` WAL mode) + PostgreSQL (`pg`, `database/schema.sql`, `database/seed.sql`)

---

## Local Setup (Under 5 Minutes)

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```
Open `http://localhost:3000`.

### Test Logins (Prototype Seed)
- **Citizen**: `aarav_civic` / `NagarSeva@2026`
- **Field Worker**: `ramesh_water` / `NagarSeva@2026`
- **Admin / Officer**: `admin_vikram` / `NagarSeva@2026`

---

## Key Environment Variables

| Variable | Required in Prod | Description |
|---|---|---|
| `NODE_ENV` / `ENV` | Yes (`production`) | Enables production security gates & secure cookies |
| `PORT` | Render-managed | Port bound on `0.0.0.0` (default `3000`) |
| `SECRET_KEY` | Yes (`>=32` chars) | JWT signing secret (auto-generated in `render.yaml`) |
| `KYC_ENCRYPTION_KEY` | Yes (`>=32` chars) | AES-256-GCM PII/KYC key (auto-generated in `render.yaml`) |
| `DATABASE_URL` | Render Postgres | PostgreSQL connection string (SSL auto-enabled on Render) |
| `CORS_ORIGIN` / `CLIENT_URL` | Yes | Deployed frontend origin (e.g. `https://nagarseva-web.onrender.com`) |
| `VITE_API_URL` | Yes (Static Site) | Deployed backend origin (e.g. `https://nagarseva-api.onrender.com`) |
| `AUTO_SEED` | `false` in prod | Disables demo auto-seed on startup |

See [`.env.example`](.env.example) for optional adapters (`GEMINI_API_KEY`, `OSRM_URL`, `DIGILOCKER_*`, `MSG91_AUTH_KEY`, `S3_*`).

---

## Deploy on Render

### Option A: Render Blueprint (Recommended)
1. Push this repository to GitHub (`main`).
2. In Render Dashboard, click **New + -> Blueprint**, select `anshikachouhan321/Nagar-seva-`, and click **Apply**.
3. Render provisions `nagarseva-db` (Postgres), `nagarseva-api` (Node Web Service with `/health`), and `nagarseva-web` (Static Site with `/* -> /index.html` SPA rewrite).
4. Once `nagarseva-api` is live, open its **Shell** and run:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Verify `CORS_ORIGIN` / `CLIENT_URL` on `nagarseva-api` and `VITE_API_URL` on `nagarseva-web` match the live `.onrender.com` URLs.

### Option B: Manual Render Setup
1. **PostgreSQL**: Create a free Render PostgreSQL instance and copy its Internal Database URL.
2. **Backend Web Service**: Runtime `Node`, Build `npm ci && npm run build`, Start `npm start`, Health Check `/health`, set `NODE_ENV=production`, `DATABASE_URL`, `SECRET_KEY`, `KYC_ENCRYPTION_KEY`, `CORS_ORIGIN`, `CLIENT_URL`, `AUTO_SEED=false`.
3. **Frontend Static Site**: Build `npm ci && npm run build`, Publish Directory `dist`, Rewrite `/* -> /index.html`, set `VITE_API_URL` to your backend URL.

---

## Verification & Scripts
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Backend security, RBAC, WebSocket, jobs & API integration suite
- `npm run build` — Production Vite SPA + PWA build
- `npm run db:migrate` / `npm run db:seed` — Idempotent DB schema & seed
