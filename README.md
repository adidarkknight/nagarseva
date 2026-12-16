# NagarSeva

**Civic Services and Water Crisis Platform** for Indian Municipal Corporations (Nagar Nigam).

> Single source of truth: [`context/PROJECT_CONTEXT.md`](context/PROJECT_CONTEXT.md)  
> Application name is configurable via `APP_NAME` in `.env`.

## Highlights
- **Proof-based complaint lifecycle**: Voice/text/photo filing, PostGIS ward routing, SLA escalation ladder, geotagged in-app closure proof, and citizen confirmation.
- **Water Tanker USP**: Smart spatial-temporal batching (`TankerTrip`), live WebSocket tracking, OTP/QR delivery verification, and ward-level Water Crisis Index (WCI).
- **Multilingual & Voice-first**: 8 Indian languages (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`) across web UI, AI assistant, TTS/STT, SMS, and IVR.
- **Zero-key local dev mode**: Every external API sits behind an adapter with a mock/console fallback.

## Prerequisites
- **Docker & Docker Compose** (PostgreSQL 16 + PostGIS + pgvector, Redis 7, MinIO)
- **Python 3.11+**
- **Node.js 20+** and **npm**
- **GNU Make**

## 15-Minute Quickstart

1. **Bootstrap environment and dependencies**:
   ```bash
   make setup
   ```
   This copies `.env.example` to `.env`, creates `backend/.venv`, installs Python packages, and runs `npm install` in `frontend/`.

2. **Start infrastructure services**:
   ```bash
   make infra
   ```
   Starts:
   - PostgreSQL 16 + PostGIS + pgvector (`localhost:5432`)
   - Redis 7 (`localhost:6379`)
   - MinIO S3 API (`localhost:9000`) and Console (`localhost:9001`)

3. **Run database migrations & seed demo data**:
   ```bash
   make migrate
   make seed
   ```

4. **Start backend & frontend** (independently or together):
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
├── docker-compose.yml
├── .env.example
├── context/          # Project spec, PROGRESS.md, and per-task execution logs
├── frontend/         # Next.js App Router PWA + next-intl (8 languages)
├── backend/          # FastAPI async API, Celery workers, adapters, Alembic, seeds
└── docs/             # Architecture, API, IVR flow, and operator runbooks
```

## Makefile Targets
| Target | Description |
|---|---|
| `make setup` | Copy `.env.example` to `.env` and install backend + frontend deps |
| `make infra` | Start Postgres (PostGIS + pgvector), Redis, and MinIO via Docker Compose |
| `make infra-down` | Stop local Docker infrastructure |
| `make backend` | Run FastAPI dev server with reload |
| `make frontend` | Run Next.js dev server |
| `make worker` | Run Celery worker + beat scheduler |
| `make dev` | Start infra, backend, worker, and frontend together |
| `make migrate` | Apply Alembic database migrations |
| `make seed` | Load demo city, wards, departments, categories, schemes, helplines, and users |
| `make test` | Run backend pytest and frontend test suites |
| `make lint` | Run ruff (backend) and eslint (frontend) |
| `make build` | Build production frontend bundle |
| `make clean` | Remove virtualenv, build outputs, and caches |
