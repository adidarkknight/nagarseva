# NagarSeva

**Civic Services and Water Crisis Platform** for Indian Municipal Corporations (Nagar Nigam).

> Single source of truth: [`context/PROJECT_CONTEXT.md`](context/PROJECT_CONTEXT.md) and [`context/ADDENDUM_01_CITIES_AND_TELEPHONY.md`](context/ADDENDUM_01_CITIES_AND_TELEPHONY.md).  
> Application name is configurable via `APP_NAME` in `.env`.

## Highlights
- **Multi-city from day one**: Indore (`IND`), Bhopal (`BPL`), Mumbai (`MUM`), Delhi (`DEL`).
- **Proof-based complaint lifecycle**: Voice/text/photo filing, PostGIS ward routing, SLA escalation ladder, geotagged in-app closure proof, and citizen confirmation.
- **Water Tanker USP**: Smart spatial-temporal batching (`TankerTrip`), live WebSocket tracking, OTP/QR delivery verification, and ward-level Water Crisis Index (WCI).
- **Multilingual & Voice-first**: 8 Indian languages (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`) across web UI, AI assistant, STT/TTS (`gemini` / `webspeech` / `sarvam` / `bhashini`), SMS, and IVR simulators.
- **Zero-Docker hosted infra**: Works directly against hosted PostgreSQL (with PostGIS + pgvector), hosted Redis, and S3-compatible / Supabase Storage (`docker-compose.yml` is kept strictly optional).

## Prerequisites
- **Hosted PostgreSQL 16+** with `postgis` and `vector` (`pgvector`) extensions enabled (e.g., Neon or Supabase)
- **Hosted Redis** (e.g., Upstash)
- **Object Storage** (`supabase` / `r2` / `minio` / `local` via `STORAGE_PROVIDER`)
- **Python 3.11+**
- **Node.js 20+** and **npm**
- **GNU Make** (optional on Windows; all targets map directly to single commands below)

## 15-Minute Quickstart

1. **Bootstrap environment and dependencies**:
   ```bash
   make setup
   ```
   Copies `.env.example` to `.env`, creates `backend/.venv`, installs Python packages, and runs `npm install` in `frontend/`.

2. **Configure `.env`**:
   Set `DATABASE_URL` (Postgres with PostGIS + pgvector), `REDIS_URL`, and `STORAGE_PROVIDER` (`supabase` or `r2` + S3/Supabase keys).

3. **Verify hosted infrastructure**:
   ```bash
   make infra
   ```
   Runs `backend/scripts/check_infra.py` to verify Postgres (+ `postgis` & `vector`), Redis `PING`, and Storage configuration without printing secrets.
   *(Optional: if you prefer local containers and have Docker installed, `docker compose up -d` uses the optional `docker-compose.yml`.)*

4. **Run database migrations & seed demo data**:
   ```bash
   make migrate
   make seed
   ```

5. **Start backend & frontend** (independently or together):
   ```bash
   make backend    # FastAPI on http://localhost:8000 (/docs for OpenAPI)
   make frontend   # Next.js on http://localhost:3000
   make worker     # Celery worker + beat
   ```
   Or launch the full stack with:
   ```bash
   make dev
   ```

## Repository Structure
```text
nagarseva/
├── Makefile
├── docker-compose.yml   # Optional local container fallback (not required)
├── .env.example
├── context/             # Project spec, addenda, PROGRESS.md, and per-task logs
├── frontend/            # Next.js App Router PWA + next-intl (8 languages)
├── backend/             # FastAPI async API, Celery workers, adapters, Alembic, seeds
└── docs/                # Architecture, API, IVR flow, demo accounts, go-live guides
```

## Makefile Targets
| Target | Description |
|---|---|
| `make setup` | Copy `.env.example` to `.env` and install backend + frontend deps |
| `make infra` | Verify connectivity to hosted Postgres (PostGIS + pgvector), Redis, and Storage |
| `make backend` | Run FastAPI dev server with reload |
| `make frontend` | Run Next.js dev server |
| `make worker` | Run Celery worker + beat scheduler |
| `make dev` | Verify infra and start backend, worker, and frontend together |
| `make migrate` | Apply Alembic database migrations |
| `make seed` | Load 4 demo cities, wards, departments, categories, schemes, helplines, and accounts |
| `make ivr-sim` | Run interactive CLI IVR call-flow simulator |
| `make test` | Run backend pytest and frontend test suites |
| `make lint` | Run ruff (backend) and eslint (frontend) |
| `make build` | Build production frontend bundle |
| `make clean` | Remove virtualenv, build outputs, and caches |
