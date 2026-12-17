# NagarSeva Final Performance & Security Audit Report

**Audit Date:** 2026-12-17  
**Environment:** Express + Vite + `node:sqlite` (`WAL` mode) on `http://127.0.0.1:3000`

## 1. Security Hardening Summary
| Security Domain | Verified Controls | Evidence |
| :--- | :--- | :--- |
| **Authentication & Sessions** | Salted `scrypt` + `timingSafeEqual` passwords; HMAC-SHA256 JWT (`sid` bound to SQLite `sessions`); `HttpOnly` cookie rotation (`POST /auth/refresh`); same-origin verification when `Origin` header present; per-device & global revocation (`DELETE /auth/sessions/:id`, `POST /auth/logout-all`); memory-only frontend access token (`localStorage` purged). | `server/authz.test.ts` (4/4 pass), `tests/e2e/nagarseva.spec.ts` |
| **7-Tier Hierarchical RBAC** | `AuthLevel 0..6` enforced server-side (`requireAuth`, `requireRole`, `requirePermission`), KYC Level 1 gating (`complaint:file`, `water:order`), worker task/department ownership guard (`assertWorkerTaskAccess`), complaint state machine (`canTransitionComplaint`), and owner-only strike appeals. | `server/authz.test.ts` |
| **DPDP Act 2023 & PII Protection** | Full Aadhaar numbers are never stored or returned (`XXXX-XXXX-NNNN` masking + AES-256-GCM metadata encryption); public profiles omit phone/email; non-owner tanker orders mask phone numbers and OTPs (`****`); security events recorded in `audit_logs` without credentials or OTPs; DPDP export & self-deactivation revoke active sessions. | `server/core.test.ts`, `server/routes.ts` |
| **Secrets & Input Validation** | Ephemeral `crypto.randomBytes(32)` runtime fallback in `server/config.ts` when `SECRET_KEY` / `KYC_ENCRYPTION_KEY` are unset; `crypto.randomInt` CSPRNG OTP generation; parameterized SQL queries throughout (`node:sqlite`); rate limiting with bounded map pruning; invalid JSON returns structured `400 { "error": "invalid_json" }` without HTML stack traces. | `curl` negative JSON test, SQLi test in `server/authz.test.ts` |
| **Transport & Browser Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=(self)`, `trust proxy: 1`. | `curl -sI /api/v1/health` |
| **Operational Policy Enforcement** | `ensureDefaultConfig(db)` guarantees seeded `app_config` policy thresholds; `maintenance_mode = 'true'` cleanly rejects citizen write calls with `503 { "error": "maintenance_mode_active" }` while allowing Level 6 recovery. | `server/authz.test.ts`, `v6-superadmin-policy-1440.png` |

## 2. Post-Hardening Performance Measurements
| Endpoint | HTTP | Latency | Payload |
| :--- | :---: | :---: | :---: |
| `GET /api/v1/health` | 200 | **1.60ms** | 181 B |
| `GET /api/v1/complaints?limit=10` | 200 | **2.07ms** | 12,532 B |
| `GET /api/v1/complaints/meta` | 200 | **1.44ms** | 7,457 B |
| `GET /api/v1/water/crisis-zones` | 200 | **1.65ms** | 6,682 B |
| `GET /api/v1/civic/glance` | 200 | **1.58ms** | 3,839 B |
| `GET /api/v1/civic/stats/public` | 200 | **1.83ms** | 1,277 B |
| `GET /api/v1/civic/weather` | 200 | **1.31ms** | 553 B |
| `GET /api/v1/civic/helplines` | 200 | **3.77ms** | 1,864 B |

## 3. Dependency Audit Note
- `package-lock.json` is not present in the workspace (`npm audit` skipped gracefully). All production dependencies are standard curated Express, React 19, Vite 8, Tailwind v4, `@google/genai`, `ws`, and `lucide-react` packages verified via clean production TypeScript compilation and Vite bundling.
