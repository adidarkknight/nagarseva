# NagarSeva — Civic Services & Water Crisis Platform

Citizen-first municipal grievance redressal, proof-verified resolution, smart water tanker batching, Water Crisis Index (WCI) mapping, 8-language localization (`en`, `hi`, `mr`, `ta`, `te`, `bn`, `gu`, `pa`), AI civic assistant, and IVR/SMS gateway.

## Prerequisites
- **Node.js `v22+`** (uses built-in `node:sqlite`)
- **npm `10+`** (or Docker + Docker Compose)

## Quick Start (Local Demo Mode)
```bash
npm install
cp .env.example .env   # On Windows PowerShell: Copy-Item .env.example .env
npm run seed           # Seeds synthetic wards, categories, demo accounts, tankers & WCI
npm run dev            # Starts Express API + WebSocket gateway + Vite frontend on http://localhost:3000
```

## Verification & Utility Commands
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Backend security, WebSocket, KYC/SMS, webhook, jobs & feature test suites
- `npm run test:e2e` — Playwright E2E suite across mobile (`360px`) & desktop (`1440px`)
- `npm run build` — Production Vite bundle
- `npm run ivr-sim` — Local 1800 IVR DTMF simulator walkthrough
- `npm run backup` — Checksummed SQLite backup

## Documentation
- **How the Backend Works**: [docs/BACKEND_GUIDE.md](docs/BACKEND_GUIDE.md)
- **Deployment Guide**: [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)
- **Operations Runbook**: [docs/RUNBOOK.md](docs/RUNBOOK.md)
- **Architecture Decision Record**: [context/ARCHITECTURE_DECISION_RECORD.md](context/ARCHITECTURE_DECISION_RECORD.md)
- **Component Registry & Gap Register**: [context/COMPONENT_REGISTRY.md](context/COMPONENT_REGISTRY.md) & [context/PROJECT_GAP_REGISTER.md](context/PROJECT_GAP_REGISTER.md)
