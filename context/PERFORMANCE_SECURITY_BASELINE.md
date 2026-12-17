# NagarSeva Performance & Security Baseline

Captured prior to final hardening and visual refinement (`2026-12-17`).

## 1. Baseline Server & API Measurements (`http://127.0.0.1:3000/api/v1`)
| Endpoint | HTTP | Baseline Latency | Payload |
| :--- | :---: | :---: | :---: |
| `GET /health` | 200 | 2.34ms | 181 B |
| `GET /complaints?limit=10` | 200 | 2.65ms | 12,532 B |
| `GET /complaints/meta` | 200 | 2.42ms | 7,457 B |
| `GET /water/crisis-zones` | 200 | 2.45ms | 6,682 B |
| `GET /civic/glance` | 200 | 2.06ms | 3,839 B |
| `GET /civic/stats/public` | 200 | 1.93ms | 1,274 B |
| `GET /civic/weather` | 200 | 1.58ms | 553 B |
| `GET /civic/helplines` | 200 | 2.06ms | 1,864 B |
| `GET /water/orders` (unauthenticated) | 401 | — | Auth required |
| `GET /admin/overview` (unauthenticated) | 401 | — | Auth required |

## 2. Security & Reliability Gaps Discovered in Audit
1. **High — Express Default HTML Error Handler Leaks Stack Traces on Malformed JSON**:
   - Observed: `POST /api/v1/auth/login` with malformed JSON returned `<!DOCTYPE html>...<pre>SyntaxError ... /app/applet/node_modules/body-parser/...</pre>`.
   - Planned Fix: Add centralized Express error-handling middleware in `server.ts` returning JSON (`400 { error: 'invalid_json' }` for JSON parse errors, `413 { error: 'payload_too_large' }` for oversized bodies, `500 { error: 'internal_error' }` without stack traces) and wrap `async` routes in `server/routes.ts` with `asyncHandler`.
2. **Medium — Unchecked `Math.random()` for OTP Generation & Empty `STATUS` SMS Query**:
   - Planned Fix: Replace `Math.random()` OTP generation with `crypto.randomInt()` (`100000..999999` and `1000..9999`), validate non-empty ticket reference in `POST /sms/inbound`, validate lat/lng/categoryId in `POST /complaints/nearby-duplicates`, prune `rateBuckets` map cleanly, and enforce `maintenance_mode` policy on non-admin write routes.
3. **Medium — Frontend Resiliency & Error Boundary**:
   - Observed: Workspace `<main>` in `src/App.tsx` lacks a React `ErrorBoundary`, and `apiFetch` in `src/lib/api.ts` has no request timeout (`AbortController`).
   - Planned Fix: Add localized React `ErrorBoundary` around `<main>` and add 15s `AbortController` timeout + error normalization in `apiFetch`.
4. **Medium — Missing `Permissions-Policy` & `app.set('trust proxy', 1)`**:
   - Planned Fix: Configure `trust proxy` and add `Permissions-Policy: camera=(self), geolocation=(self), microphone=(self)` in `server.ts`.
5. **Verified Clean Baseline Items**:
   - Zero hardcoded API keys (`AIza...`, `sk-...`, `ghp_...`).
   - Zero `// TAG` or `>_` AI-slop markers across `src/components`.
   - Exact 8-language i18n parity: 227/227 keys across `en, hi, mr, ta, te, bn, gu, pa`.
   - No `dangerouslySetInnerHTML` / `innerHTML` sinks in app components.
   - `Municipal Policy Controls` cleanly populated via `ensureDefaultConfig(db)` (verified in `.playwright-cli/v6-superadmin-policy-1440.png`).
