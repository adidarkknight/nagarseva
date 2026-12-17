# NagarSeva Backend & Database Architecture

## 1. Multi-Level Authentication & Authorization Model (`server/authz.ts`)
NagarSeva enforces a 7-tier hierarchical capability model across every API endpoint:

| Level | Tier Name | Mapping | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **0** | `PUBLIC` | Unauthenticated | Read public complaint feed (masked PII), public transparency stats, crisis zones, helplines, civic glance, weather, AI general chat |
| **1** | `AUTHENTICATED_UNVERIFIED` | Signed-in (`account_state = 'pending_verification'`) | Read/update own profile, submit eKYC (`POST /kyc/submit`), set language, view/revoke own sessions, DPDP export/delete, view own notifications |
| **2** | `VERIFIED_CITIZEN` | `citizen` + `approved` | Level 1 + file complaints, +1 support open complaints, book water tankers, confirm/reopen own complaints (`citizen_verification`), verify own tanker delivery, appeal own strikes |
| **3** | `FIELD_WORKER` | `worker` + `approved` | Level 2 + view assigned/dept tasks, upload geofenced proof (`<= 75m`, `<= 20m` fresh) ONLY for assigned or matching-dept tickets, update active tanker GPS step |
| **4** | `DEPT_OFFICER` | `dept_officer` + `approved` | Level 3 + triage officer queue, assign/reassign workers, pause SLA with mandatory reason, merge duplicates, run smart tanker batching, flag fake complaints |
| **5** | `ADMIN` | `admin` + `approved` | Level 4 + approve/reject KYC (`kyc_records` + `users`), suspend/restore accounts, decide strike appeals, create verified helplines |
| **6** | `SUPER_ADMIN` | `super_admin` + `approved` | Level 5 + assign user roles (`PATCH /admin/user-role`), read/update live system policy (`GET`/`PATCH /admin/config`), inspect full security audit stream |

## 2. Session Lifecycle & Token Security
- **Access Token**: HMAC-SHA256 signed JWT (`sub`, `role`, `username`, `sid`, `iat`, `exp`) stored **exclusively in browser memory** (`src/lib/api.ts`), never persisted in `localStorage`.
- **Refresh Cookie & Revocation**: Login (`/auth/login`, `/auth/demo-login`, `/auth/register`, `/auth/otp/verify`) inserts a hashed refresh token row in SQLite `sessions` with `id` (`sid`) matching the JWT `sid` claim and sets an `HttpOnly` cookie (`nagarseva_refresh`) scoped to `/api/v1/auth` (`SameSite=Lax` on local HTTP, `SameSite=None; Secure` on HTTPS).
- **Revocation Enforcement**: `optionalAuth` verifies both the JWT signature/expiry AND confirms the backing `sessions` row is not revoked (`revoked = 0`) and not expired, allowing immediate per-device logout (`DELETE /auth/sessions/:id`) and global logout (`POST /auth/logout-all`).

## 3. Atomic Transactions & State Machines
- Multi-table writes (complaint creation + media + events + points + badges, worker closure proof + status + event + notification, citizen verification + ratings + points + strikes, KYC approval, fake complaint strike issuance, smart tanker batching, DPDP deletion) execute inside `withTransaction(db, fn)` (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`).
- State transitions (`canTransitionComplaint`) explicitly enforce valid civic workflow edges and forbid mutating terminal states (`resolved`, `merged`, `fake_rejected`).
