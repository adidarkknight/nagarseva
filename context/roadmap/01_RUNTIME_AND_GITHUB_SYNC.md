# Step 1: Runtime Verification & GitHub Branch Reconciliation

## 1. Install Prerequisites & Run All Existing Tests
Node.js (`v22+` for built-in `node:sqlite`) and `node_modules/` are not present on the current Windows host. Complete these commands first:

```powershell
# 1. Verify Node.js v22+ is installed
node -v

# 2. Install dependencies & initialize .env + synthetic DB
npm install
copy .env.example .env
npm run seed

# 3. TypeScript & test suite verification
npm run lint
npm test
```

### Expected Test Suites Covered by `npm test` (`server/scripts/run-tests.mjs`)
- [ ] `server/core.test.ts` — Core complaint filing, geo ray-casting, priority, gamification
- [ ] `server/adapters.test.ts` — Adapter fallbacks (LLM, Weather, Maps, KYC, SMS)
- [ ] `server/authz.test.ts` — 7-tier RBAC authorization boundaries
- [ ] `server/ws.test.ts` — `GAP-001` WebSocket auth, per-channel authz, revocation (`4001`), sanitization
- [ ] `server/f1.test.ts` — `GAP-002`, `GAP-003`, `GAP-005`, 3-portal isolation, password reset
- [ ] `server/p0-webhooks-db.test.ts` — `GAP-004` HMAC/timestamp/nonce, `GAP-006` prod non-seed, `GAP-007` isolation
- [ ] `server/jobs-features.test.ts` — `GAP-008` 11 scheduled jobs + `GAP-010` storage + `F2`–`F17` APIs

---

## 2. Frontend Build, E2E & Backup/Restore Verification
- [ ] **Production Build**: Run `npm run build` and verify zero Vite/Rollup errors.
- [ ] **Playwright Golden Workflows**:
  ```powershell
  npx playwright install chromium
  npm run test:e2e
  ```
  Verify all 4 golden paths (Complaint Filing & Proof Closure, Water Tanker Batching & Tracking, IVR/SMS Flow, Admin Operations).
- [ ] **IVR CLI Simulator**: Run `npm run ivr-sim` and verify complete 8-language IVR journey.
- [ ] **Backup & Restore Integrity (`GAP-006`)**:
  ```powershell
  npm run backup
  npx tsx server/scripts/backup-restore.ts restore ./backups/<latest>.db ./data/nagarseva-restored.db
  ```
- [ ] **Docker Smoke Test (`GAP-009`)**:
  ```powershell
  docker compose up -d --build
  curl http://localhost:3000/api/v1/health
  curl http://localhost:3000/api/v1/ready
  ```

---

## 3. GitHub Branch Reconciliation (`origin/main` vs `feature/fullstack-p0-f17-hardening`)
Current GitHub state:
- `origin/feature/fullstack-p0-f17-hardening` (`2ca0198`) = Complete React + Vite + Express + SQLite (`ADR-001` Option A+) implementation.
- `origin/main` (`5fc96c8`) = Older collaborator FastAPI + Next.js branch (`T-020`).

### Decision Required
- [ ] **Option 1 (Recommended per `ADR-001`)**: Archive `origin/main` as `archive/fastapi-phase3` on GitHub, then open & merge a PR from `feature/fullstack-p0-f17-hardening` into `main` so `main` reflects the active Option A+ codebase.
- [ ] **Option 2**: Keep `feature/fullstack-p0-f17-hardening` as the active development branch and set it as the default branch in GitHub repository settings.
