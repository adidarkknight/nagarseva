# NagarSeva — Render Deployment Checklist

## 1. Pre-Deploy (GitHub & Blueprint)
- [ ] Latest changes pushed to `https://github.com/anshikachouhan321/Nagar-seva-.git` (`main`).
- [ ] `.env`, `data/*.db*`, and `node_modules/` are NOT committed in Git.
- [ ] `render.yaml` is present at the repository root.

## 2. Render Dashboard Setup
- [ ] **Blueprint Method**: In Render Dashboard -> **New +** -> **Blueprint** -> select `anshikachouhan321/Nagar-seva-` (`main`) -> **Apply**.
- [ ] **Verify Cross-Origin URLs**:
  - On `nagarseva-api` -> **Environment**: Confirm `CORS_ORIGIN` and `CLIENT_URL` match the exact `https://<your-frontend>.onrender.com` URL.
  - On `nagarseva-web` -> **Environment**: Confirm `VITE_API_URL` matches `https://<your-backend>.onrender.com` (no trailing slash), then trigger **Manual Deploy -> Clear build cache & deploy** if updated.
- [ ] **Database Migration & Seed** (in `nagarseva-api` Render **Shell**):
  ```bash
  npm run db:migrate
  npm run db:seed
  ```
- [ ] **Optional Live API Keys** (`nagarseva-api` -> **Environment**):
  - `GEMINI_API_KEY` (AI Assistant / Vision)
  - `DIGILOCKER_CLIENT_ID` / `DIGILOCKER_CLIENT_SECRET` (`KYC_PROVIDER=digilocker` or `manual`)
  - `MSG91_AUTH_KEY` / `FAST2SMS_API_KEY` + `DLT_ENTITY_ID` (`SMS_PROVIDER=msg91|fast2sms`)

## 3. Post-Deploy Verification
- [ ] `GET https://<your-backend>.onrender.com/health` returns `200 {"status":"ok","sqlite":"ok","postgres":"ok"}`.
- [ ] `GET https://<your-backend>.onrender.com/api/v1/ready` returns `200`.
- [ ] Open `https://<your-frontend>.onrender.com` -> deep-link reload (e.g. `/complaints`) serves `index.html` without 404.
- [ ] Sign in across all 3 portals (`aarav_civic`, `ramesh_water`, `admin_vikram` / `NagarSeva@2026`), file a test complaint, and verify WebSocket updates connect (`wss://`).
