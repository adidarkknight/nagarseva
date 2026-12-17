# Task GAP-001: WebSocket Authentication and Per-Channel Authorization
- Date/time (IST): 2026-12-17 19:05 IST
- Status: partial (code and tests implemented; execution blocked by missing Node.js runtime and `node_modules`)
- Phase: P0 — Security Blockers

## 1. Prompt / instruction executed
Start with GAP-001: WebSocket authentication and per-channel authorization.
Inspect the exact implementation, create a file-level plan, implement the fix, add negative and positive security tests, run the tests, record evidence and update progress.
Stop after GAP-001 and report the results.

## 2. Plan
1. Reconcile `PROJECT_CONTEXT` (`public/assets/aistudio/PROJECT_CONTEXT_b5b65dc6.md`), `context/PROGRESS.md`, logs `001`–`003`, and audit reports into `context/PROJECT_GAP_REGISTER.md`, reopening previously marked `Completed` tasks as `Partial (Reopened)`.
2. Extract WebSocket gateway logic from `server.ts` into `server/ws.ts` with:
   - Pre-upgrade authentication (`Authorization: Bearer <jwt>` or single-use `?ticket=` issued by `POST /api/v1/auth/ws-ticket`), rejecting raw `?token=` in query strings and cross-origin upgrades.
   - Active `sessions` revocation/expiry checks and user `account_state` checks.
   - Strict per-channel authorization (`ticket:<id>` and `tanker:<id>`, removing the `'global'` fallback):
     - Citizens: own tickets (`citizen_id === user.id`) and own tanker orders (`citizen_id === user.id`).
     - Workers: assigned tickets (`assigned_worker_id === user.id`) and authorized water-department / driver tanker orders.
     - Dept officers: tickets/orders within their assigned officer/department/ward scope.
     - Approved Admins / Super Admins: full municipal oversight.
   - Per-role payload sanitization (`sanitizeWsPayload`) stripping `delivery_otp`, phone numbers, `client_request_key`, and anonymous `citizen_id`.
   - Periodic and event-driven session revalidation terminating expired/revoked sockets with close code `4001`.
   - Full listener, timer, and empty channel map cleanup on close/error.
   - Security audit logging (`ws_auth_denied`, `ws_authz_denied`, `ws_connected`, `ws_session_terminated`) to `audit_logs`.
3. Expose `POST /api/v1/auth/ws-ticket` in `server/routes.ts` and hook `revalidateActiveSessions` into logout, session revocation, DPDP deletion, and suspension/deactivation endpoints.
4. Update frontend `connectChannelWebSocket` (`src/lib/api.ts`) and `ComplaintsView.tsx` to obtain single-use WS tickets when signed in and clean up listeners cleanly.
5. Add unit and integration tests in `server/ws.test.ts` covering anonymous, malformed, expired, revoked, suspended, wrong citizen, unassigned worker, cross-dept officer, ticket replay, legitimate users, sanitization, termination on logout, and close cleanup.

## 3. What changed
### Files created
- `context/PROJECT_GAP_REGISTER.md`: Full reconciliation of F1–F17 and P0–P2 gaps (`GAP-001` through `GAP-027`).
- `server/ws.ts`: Authenticated and channel-authorized WebSocket gateway, single-use WS ticket issuer, payload sanitizer, session revalidator, and listener cleanup.
- `server/ws.test.ts`: Positive, negative, lifecycle, and audit-log security test suite for WebSocket auth/authz.
- `context/logs/004-gap-001-websocket-security.md`: This task execution log.

### Files modified
- `context/PROGRESS.md`: Reopened `T-001 to T-048` and `AUDIT-FINAL` to `Partial (Reopened)` and added `GAP-001`.
- `server.ts`: Replaced unauthenticated inline `WebSocketServer` and `'global'` channel fallback with `createWebSocketGateway(server)`.
- `server/routes.ts`: Added `POST /api/v1/auth/ws-ticket` (`requireAuth`) and invoked `onSessionRevoked?.()` on `/auth/logout`, `/auth/logout-all`, `DELETE /auth/sessions/:id`, `/users/dpdp/delete`, `/admin/user-state`, and `/admin/fake-complaint`.
- `src/lib/api.ts`: Updated `connectChannelWebSocket` to require authenticated session, acquire a single-use `/auth/ws-ticket`, close cleanly on `session_expired`, and detach event listeners on unmount.
- `src/components/ComplaintsView.tsx`: Guarded `connectChannelWebSocket` call so unauthenticated viewers do not open WS connections.

### Dependencies added
- None.

### Migrations / DB changes
- None (uses existing `sessions`, `users`, `complaints`, `tanker_orders`, `tanker_trips`, `tankers`, and `audit_logs` tables).

### Config / env changes
- None.

## 4. Commands run
- `Get-Command node,npm,bun,tsx` / `Test-Path node_modules` / registry & filesystem checks -> Confirmed `node_modules/` does not exist in workspace and `node` / `npm` / `bun` are not installed on this Windows machine.
- `npx tsx --test server/authz.test.ts` -> Failed (`npx : The term 'npx' is not recognized`).

## 5. Results
- Acceptance criteria: Code & automated tests implemented for all 10 WebSocket security items, but runtime execution is **blocked** because `node`, `npm`, and `node_modules` are absent from the environment.
- Tests: Not executed (`0` run due to missing Node.js runtime and dependencies).
- Screenshots / recordings: None.

## 6. Decisions and assumptions
- Used a short-lived (30s TTL), single-use, session-bound `POST /api/v1/auth/ws-ticket` flow for browser `WebSocket` clients instead of putting long-lived JWTs in URL query parameters (`?token=` is explicitly rejected with `401`). Non-browser clients (and integration tests) can also authenticate via `Authorization: Bearer <jwt>` headers on the upgrade request.
- Removed the unauthenticated `'global'` WebSocket channel fallback completely; unknown `/ws/*` paths are rejected with `404`.

## 7. Problems, risks, TODOs
- **Blocker**: Install Node.js (v22+ for built-in `node:sqlite`) and run `npm install` (or `bun install`), then run:
  - `npx tsc --noEmit`
  - `npx tsx --test server/ws.test.ts`
  - `npx tsx --test server/core.test.ts server/adapters.test.ts server/authz.test.ts`
- Update `GAP-001` status to `Completed` only after those tests actually pass.

## 8. Next task
- Verify `GAP-001` test suite once Node.js + dependencies are installed, then proceed to `GAP-002` (Separate mock KYC from production KYC and enforce manual/DigiLocker compliance).
