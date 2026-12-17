# NagarSeva — Future Steps & Completion Roadmap (`context/roadmap/`)

- **Last Reconciled**: 2026-12-18
- **Purpose**: Track every remaining engineering, testing, GitHub, and production-launch step required to bring NagarSeva from its current `Partial (Blocked on Runtime)` state to **100% Demo-Mode Complete** and **100% Production-Ready**.

---

## 1. Current Code vs. GitHub vs. `context/` Comparison

| Dimension | Local Workspace (`HEAD`) | GitHub (`origin/feature/fullstack-p0-f17-hardening`) | GitHub (`origin/main`) | Authoritative `context/` (`PROJECT_CONTEXT` + `ADR-001`) |
|---|---|---|---|---|
| **Commit / State** | Clean working tree at `2ca0198` | Synced with local (`2ca0198`, 103 files) | Collaborator branch at `5fc96c8` (Phase 3 / `T-020`) | `ADR-001` approved **Option A+**; `GAP-001`–`GAP-010` marked `Partial` pending runtime tests |
| **Stack** | React 19 + Vite 8 + Express 4 + TS + SQLite (`node:sqlite`) | Identical to local (`2ca0198`) | FastAPI + Next.js skeleton (`backend/`, `frontend/`, `scripts/`) | `ADR-001` formally adopted React + Vite + Express + TS + SQLite (`Option A+`) |
| **P0 Security (`GAP-001`–`GAP-007`)** | Implemented in `server/ws.ts`, `config.ts`, `crypto.ts`, `kycAdapter.ts`, `telephonySmsAdapter.ts`, `seed.ts`, `routes.ts` | Pushed cleanly (no `.env`, no `data/*.db*`) | Only partial Phase 3 ops/SLA in `backend/` | Requires runtime execution of `ws.test.ts`, `f1.test.ts`, `p0-webhooks-db.test.ts` |
| **11 Scheduled Jobs (`GAP-008`)** | Implemented in `server/jobs/scheduler.ts` + `job_runs` / `job_dead_letters` | Pushed cleanly | Not present in `origin/main` | Requires runtime execution of `server/jobs-features.test.ts` |
| **DevOps & Docs (`GAP-009`)** | `Makefile`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `docs/` | Pushed cleanly | Separate `Makefile` / `docker-compose.yml` for FastAPI | Needs `docker compose up --build` & CI run verification |
| **8-Language i18n (`F5`)** | `240` matching keys across all 8 JSON files (`_reviewed: false` on 7 non-EN) | Pushed cleanly | Separate frontend | Needs native-speaker review (`_reviewed: true`) & hardcoded-string sweep |

---

## 2. Roadmap Documents in This Folder

1. **[01_RUNTIME_AND_GITHUB_SYNC.md](file:///c:/Users/swast/Downloads/nagarseva/context/roadmap/01_RUNTIME_AND_GITHUB_SYNC.md)** — **Immediate Blockers**: Install Node.js `v22+`, run all 7 test suites + TypeScript + Vite build + Playwright E2E, verify backup/restore, and decide how to merge/reconcile `feature/fullstack-p0-f17-hardening` with `origin/main`.
2. **[02_REMAINING_FEATURE_GAPS.md](file:///c:/Users/swast/Downloads/nagarseva/context/roadmap/02_REMAINING_FEATURE_GAPS.md)** — **Code & Feature Completion (`F1`–`F17`)**: Remaining unbuilt items found when comparing current `server/` + `src/` against `PROJECT_GAP_REGISTER.md` (`OSRM`, `Bhashini`, `kb_chunks`, `CPCB`, WCI heatmap/PDF, QR delivery proof, Gmail OAuth, 8-lang native review).
3. **[03_PRODUCTION_LAUNCH_AND_QA.md](file:///c:/Users/swast/Downloads/nagarseva/context/roadmap/03_PRODUCTION_LAUNCH_AND_QA.md)** — **Production Launch Gate**: External partner onboarding (DigiLocker, DLT SMS, Exotel/Twilio, Bhashini, Gemini, S3/R2), OWASP/performance/accessibility targets (`>=70%` coverage, `CLS <= 0.1`, `INP <= 200ms`), and deployment/monitoring checklist.

---

## 3. Master Execution Order

- [ ] **Step 1 (Unblock Runtime)**: Install Node.js `v22+` and run `npm install`, `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e`.
- [ ] **Step 2 (Close Verified Evidence)**: Update `context/PROJECT_GAP_REGISTER.md`, `context/COMPONENT_REGISTRY.md`, and `context/PROGRESS.md` from `Partial` -> `Completed (Demo)` **only** for items backed by passing test output.
- [ ] **Step 3 (Reconcile GitHub)**: Open a PR or align `origin/main` with the approved `ADR-001` branch (`feature/fullstack-p0-f17-hardening`).
- [ ] **Step 4 (Finish Remaining `F1`–`F17` Code Gaps)**: Complete items in `02_REMAINING_FEATURE_GAPS.md`.
- [ ] **Step 5 (QA, Performance & External Onboarding)**: Complete `03_PRODUCTION_LAUNCH_AND_QA.md` before public municipal launch.
