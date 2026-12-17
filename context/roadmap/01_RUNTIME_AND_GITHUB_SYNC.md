# Step 1: Runtime Verification & GitHub Branch Reconciliation

## 1. Install Prerequisites & Run All Existing Tests
Verified on `Node v26.15.1` / `npm 11.21.3` with `node_modules/` installed (`npm install`, `npm run lint`, and `npm test` all passed):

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
- [x] `server/core.test.ts` — **7/7 PASS**
- [x] `server/adapters.test.ts` — **5/5 PASS**
- [x] `server/authz.test.ts` — **4/4 PASS**
- [x] `server/ws.test.ts` — **2/2 PASS** (`GAP-001`)
- [x] `server/f1.test.ts` — **4/4 PASS** (`GAP-002`, `GAP-003`, `GAP-005`, 3-portal isolation)
- [x] `server/p0-webhooks-db.test.ts` — **3/3 PASS** (`GAP-004`, `GAP-006`, `GAP-007`)
- [x] `server/jobs-features.test.ts` — **4/4 PASS** (`GAP-008`, `GAP-010`, `F2`–`F17`)

---

## 2. Frontend Build, E2E & Backup/Restore Verification
- [x] **Production Build**: `npm run build` passed in `1.72s` (`PWA v2.0.0`, `15` precache entries).
- [x] **Playwright Golden Workflows** — **PASS** (user-confirmed):
  ```powershell
  npx playwright install chromium
  npm run test:e2e
  ```
  Verify all 4 golden paths (Complaint Filing & Proof Closure, Water Tanker Batching & Tracking, IVR/SMS Flow, Admin Operations).
- [x] **IVR CLI Simulator** — **PASS**: `npm run ivr-sim` executed full 8-step DTMF flow (`NS-IND-2612-281525`, `WT-IND-72060`).
- [x] **Backup Integrity (`GAP-006`)**: `npm run backup` created `nagarseva-2026-12-17T20-48-53-548Z.db` (`647,168` bytes, SHA-256 verified); restore drill optional via `npx tsx server/scripts/backup-restore.ts restore <backup.db> <target.db>`.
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
