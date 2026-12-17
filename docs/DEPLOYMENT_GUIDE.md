# NagarSeva — Deployment & Operations Guide

## 1. Local Setup (Under 15 Minutes)
**Prerequisites**: Node.js `v22+` (required for built-in `node:sqlite`), npm `10+`.

```bash
# 1. Install dependencies and create .env
npm install
cp .env.example .env

# 2. Initialize schema and seed synthetic demo data
npm run seed

# 3. Run typecheck, unit/integration tests, and dev server
npm run lint
npm test
npm run dev
```
Open `http://localhost:3000`.

---

## 2. Production Environment Checklist (Mandatory)
Before setting `NODE_ENV=production` / `ENV=production`:
1. **Secrets (`GAP-005`)**: Generate strong 64-char hex keys for `SECRET_KEY` and `KYC_ENCRYPTION_KEY`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Startup will **fail intentionally** if these are missing, `< 32` chars, or `.env.example` placeholders.
2. **KYC (`GAP-002`)**: Set `KYC_PROVIDER=digilocker` (with `DIGILOCKER_CLIENT_ID` & `DIGILOCKER_CLIENT_SECRET`) or `KYC_PROVIDER=manual`. `mock` is blocked in production.
3. **SMS & IVR (`GAP-003`, `GAP-004`)**: Set `SMS_PROVIDER=msg91` (or `fast2sms`/`twilio`), DLT template IDs, `TELEPHONY_PROVIDER=exotel|twilio`, and `TELEPHONY_WEBHOOK_SECRET`.
4. **Database (`GAP-006`)**: Never commit `data/*.db*` or `.env`. Set `DATABASE_PATH` on a persistent volume (e.g. `/app/data/nagarseva.db`) and keep `AUTO_SEED=false` in production.

---

## 3. Docker Deployment (`Dockerfile` + `docker-compose.yml`)
```bash
# Build and launch production app container with persistent data & backup volumes
docker compose up -d --build

# Check health & readiness
curl http://localhost:3000/api/v1/health
curl http://localhost:3000/api/v1/ready

# Optional infrastructure services (PostGIS, Redis, MinIO)
docker compose --profile infra up -d
```

---

## 4. Cloud Hosting Options (Free-Tier Friendly)
- **Single-Service Container (Render / Railway / Fly.io)**:
  - Connect GitHub repo `https://github.com/adidarkknight/nagarseva.git`.
  - Build command: `npm install && npm run build`
  - Start command: `npm start`
  - Attach a persistent disk mounted at `/app/data` and set `DATABASE_PATH=/app/data/nagarseva.db`.
  - Configure health check path: `/api/v1/ready`.
- **Backup & Restore Verification**:
  ```bash
  # Create SHA-256 checksummed SQLite backup
  npm run backup

  # Verify integrity & restore to target DB path
  npx tsx server/scripts/backup-restore.ts restore ./backups/<file>.db ./data/nagarseva-restored.db
  ```

---

## 5. External Registrations Required for Live India Launch
- **DigiLocker / API Setu**: Partner onboarding for live eKYC (`DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET`).
- **DLT + MSG91 / Fast2SMS**: Register Entity ID & 6 SMS templates (`DLT_TEMPLATE_*`).
- **Exotel / Knowlarity / Twilio**: Toll-free 1800 number & webhook secret (`TELEPHONY_WEBHOOK_SECRET`).
- **Google Gemini API** (`GEMINI_API_KEY`) & **Bhashini ULCA/Dhruva** (`BHASHINI_*`).
