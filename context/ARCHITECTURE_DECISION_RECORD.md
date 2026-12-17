# Architecture Decision Record (ADR-001): NagarSeva Stack & Production Path

- **Date**: 2026-12-17
- **Status**: Approved (`Option A+`: React 19 + Vite 8 + Express 4 + TypeScript, hardened per component) — Confirmed via `CONTINUE COMPONENT` execution.
- **Context Sources**: `public/assets/aistudio/PROJECT_CONTEXT_b5b65dc6.md` vs actual workspace codebase (`server.ts`, `server/`, `src/`, `package.json`)

---

## 1. Architectural Divergence Observed

| Layer | Original `PROJECT_CONTEXT` Spec | Current Actual Implementation |
|---|---|---|
| **Frontend** | Next.js 14+ (App Router), TypeScript, Tailwind, shadcn/ui, `next-intl`, Zustand, TanStack Query | React 19 + Vite 8, TypeScript, Tailwind CSS v4, custom `src/i18n` (`228` keys x 8 langs), React state + `apiFetch`, Leaflet, Recharts, `vite-plugin-pwa` |
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 | Node.js (v22+ `node:sqlite`), Express 4, TypeScript (`tsx`), `ws`, `@google/genai` |
| **Database** | PostgreSQL 16 | SQLite (`node:sqlite` WAL mode, 34 tables in `server/db.ts`) |
| **Geo / Vector** | PostGIS + `pgvector` | Pure TypeScript ray-casting (`pointInPolygon`), Haversine, greedy radius clustering (`server/geo.ts`), token-bigram cosine (`textSimilarity`) |
| **Cache / Queue / Jobs** | Redis + Celery + Celery Beat | In-memory Maps (`rateBuckets`, `weatherCache`, `nearbyCache`, `wsTickets`); **no scheduled job runner yet** |
| **Media Storage** | S3 / MinIO / Cloudflare R2 / Supabase Storage | Base64 data URLs in SQLite `complaint_media` / `proofs` |
| **DevOps** | `Makefile` (12 targets) + `docker-compose.yml` | No `Makefile` or `docker-compose.yml`; POSIX-style `npm` scripts in `package.json` |

---

## 2. Option Comparison Across 12 Engineering Criteria

| Criterion | Option A: Adopt & Harden Current Stack (React + Vite + Express + TS) | Option B: Full Migration to Spec Stack (Next.js + FastAPI + Postgres/PostGIS/pgvector + Redis + Celery) |
|---|---|---|
| **1. Existing Implementation** | Preserves 100% of working UI (`7` views + `2` drawers), `60+` REST endpoints, `7`-tier RBAC (`server/authz.ts`), `34` SQLite tables, WebSocket gateway (`server/ws.ts`), and `5` adapters (`server/adapters/*`). | Discards or rewrites virtually 100% of frontend routing/i18n and 100% of backend (`server/`). |
| **2. Migration Risk** | **Low**. Incremental hardening per component (`GAP-001`..`GAP-027`) with zero regression cliff. | **Very High**. Multi-week full rewrite; high risk of breaking working workflows, i18n parity, and 100dvh app-shell behavior. |
| **3. Developer Complexity** | **Low**. Single language (TypeScript) across frontend, backend, shared domain logic, and Playwright/Node tests. | **High**. Dual runtime (TypeScript + Python), Alembic + SQLAlchemy async + Celery workers + Next.js SSR/client boundaries. |
| **4. Geospatial Requirements** | Pure-TS ray-casting + Haversine + DBSCAN/greedy clustering handles municipal ward polygons & 500m batching accurately at city scale; can add PostGIS later behind a repository layer if multi-city scale exceeds SQLite. | Native PostGIS (`ST_Contains`, `ST_DWithin`, GiST indexes) & `pgvector` HNSW indexes out of the box. |
| **5. Background-Job Requirements** | Needs a reliable Node scheduler (`node-cron` / SQLite-backed durable job table locally, or BullMQ + Redis in multi-instance prod) for the 11 scheduled jobs (`GAP-008`). | Native Celery + Celery Beat + Redis broker with dead-letter queues. |
| **6. Database Scalability** | SQLite WAL handles single-node municipal demos and small deployments cleanly, **but** lacks concurrent multi-instance write scaling and native vector/GIS indexes. Upgrading Express repositories to PostgreSQL (`pg`/Drizzle/Prisma) is feasible incrementally. | PostgreSQL 16 + PostGIS + `pgvector` scales horizontally with read replicas and managed providers (Neon/Supabase). |
| **7. External Integrations** | All 5 adapters (`llmAdapter`, `kycAdapter`, `telephonySmsAdapter`, `weatherAdapter`, `mapsAdapter`) already exist in TypeScript; need real HTTP calls, webhook HMAC verification, and S3/R2 storage adapter. | Requires rewriting all 5 adapters in Python (`httpx`). |
| **8. Performance** | Local Vite + Express + SQLite achieves `<5ms` API responses and fast SPA transitions (`100dvh` shell already verified). | FastAPI + Postgres also fast, plus Redis caching, but requires SSR/hydration tuning for `100dvh` app-shell and CLS targets. |
| **9. Security** | 7-tier RBAC, `scrypt`, `HttpOnly` refresh rotation, Aadhaar masking, AES-256-GCM, and `GAP-001` WS auth already exist in TS. Needs P0 fixes (`GAP-002`..`GAP-006`). | Must re-implement RBAC, JWT/session revocation, WS auth, and encryption from scratch in FastAPI. |
| **10. Deployment** | Single Node container / Render / Railway / Fly.io + Docker Compose (`app` + optional `postgres` + `redis` + `minio`). | 4+ services required immediately (`frontend`, `api`, `worker`, `beat`, `postgres`, `redis`, `minio`). |
| **11. Maintenance** | Unified TypeScript toolchain, single `package.json`, shared types between `src/lib/types.ts` and `server/`. | Two dependency ecosystems (`npm` + `pip/uv`), two linters, two test runners (`vitest`/`playwright` + `pytest`). |
| **12. Development Cost** | **1x (Fastest path to 100% working demo + production hardening)**. | **4x–6x** engineering effort before reaching feature parity with current codebase. |

---

## 3. Recommendation

**Adopt Option A+ (Official React + Vite + Express + TypeScript Architecture, Incrementally Hardened for Production)**:

1. **Retain** React 19 + Vite 8 (`100dvh` app-shell, 8-language i18n, Leaflet, Recharts, PWA) and Express 4 + TypeScript (`server.ts`, `server/routes.ts`, `server/authz.ts`, `server/ws.ts`, `server/adapters/*`).
2. **Add** a durable, idempotent **Node.js Job Scheduler (`server/jobs/`)** backed by SQLite `job_runs` / `job_dead_letters` (upgradeable to Redis + BullMQ in multi-replica deployments) to satisfy all 11 scheduled jobs in `GAP-008`.
3. **Add** a `StorageProvider` adapter (`local` encrypted disk for dev/demo + S3/MinIO/R2 presigned support for production) so media & KYC documents are not stored as large base64 strings in SQLite rows.
4. **Add** `Makefile` and `docker-compose.yml` (Express/Vite app + optional Postgres/Redis/MinIO profiles) + Windows-compatible `package.json` scripts.
5. **Defer Option B** (FastAPI + Next.js rewrite) unless multi-city concurrency (>100k concurrent citizens) or strict mandate for Python/PostGIS/pgvector is explicitly approved. Keep SQL queries behind clean repository/service boundaries so SQLite -> PostgreSQL/PostGIS migration remains straightforward later.

---

## 4. Authorization Required

Please confirm:
- **Approve Option A+** (Recommended: keep React + Vite + Express + TypeScript, harden P0 security, add durable jobs, storage adapter, Makefile/Docker, and finish F1–F17), **OR**
- **Authorize Option B** (Full rewrite to Next.js + FastAPI + PostgreSQL/PostGIS/pgvector + Redis + Celery).
