# NagarSeva — Incident & Operations Runbook

## 1. Health & Readiness Checks
- `GET /api/v1/health` — Returns DB status and active provider modes (`llm`, `kyc`, `sms`, `telephony`).
- `GET /api/v1/ready` — Returns `200 { ready: true }` when SQLite accepts queries, or `503` if unavailable.

## 2. Scheduled Jobs & Dead-Letter Recovery
- View job history and unresolved dead letters (Admin/Super Admin):
  `GET /api/v1/admin/jobs`
- Manually trigger any job (`wci_nightly`, `sla_escalation`, `citizen_verification_72h`, `tanker_smart_batching`, `priority_recompute`, `leaderboard_snapshot`, `streak_maintenance`, `strike_decay`, `daily_ai_briefing`, `notification_retry`, `data_retention_cleanup`):
  `POST /api/v1/admin/jobs/:name/run`

## 3. Secret & Encryption Key Rotation
1. Generate a new 32+ char key for `KYC_ENCRYPTION_KEY` and assign a new `KYC_ENCRYPTION_KEY_ID` (e.g., `k2`).
2. Append the prior key to `KYC_PREVIOUS_KEYS` (e.g., `k1=<old_key>`).
3. Restart the service; `decryptPii()` transparently reads both `k1` and `k2` ciphertexts while new records encrypt under `k2`.

## 4. Emergency Maintenance Mode
- Super Admin can enable maintenance mode via `PATCH /api/v1/admin/config` with `{"updates": {"maintenance_mode": "true"}}` (blocks non-admin writes with `503 maintenance_mode_active` while preserving Super Admin recovery access).
