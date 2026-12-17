# Step 3: Production Launch, Security, Performance & External Services

## 1. External Partner Onboarding & Live Credentials
Code adapters exist, but live production mode requires registering and configuring:
- [ ] **DigiLocker / API Setu**: `DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET`, `DIGILOCKER_REDIRECT_URI` (test live OAuth + callback).
- [ ] **MSG91 / Fast2SMS + DLT**: `SMS_PROVIDER`, `MSG91_AUTH_KEY` / `FAST2SMS_API_KEY`, Entity ID, and 6 DLT-registered templates (`DLT_TEMPLATE_*`).
- [ ] **Exotel / Twilio**: Toll-free 1800 number, `TELEPHONY_PROVIDER`, `TELEPHONY_WEBHOOK_SECRET` (verify signed live webhooks + outbound calls).
- [ ] **Google Gemini & Bhashini**: `GEMINI_API_KEY`, `BHASHINI_USER_ID`, `BHASHINI_API_KEY`.
- [ ] **Cloud Object Storage & Email/Push**: S3/MinIO/R2 credentials (`STORAGE_PROVIDER=s3`), SMTP/Resend for localized emails, and VAPID keys for PWA push.

---

## 2. Security, Performance & Accessibility Verification (`PROJECT_CONTEXT` Targets)
- [ ] **Backend Test Coverage**: Measure and achieve **>= 70%** service coverage.
- [ ] **OWASP & Security Audit**: Run SQLi, XSS, CSRF, IDOR, broken-access-control, and secrets-scanning (`gitleaks` / GitHub Secret Scanning) checks against live running endpoints.
- [ ] **Performance Targets**:
  - Initial load `< 3s` on simulated 4G
  - List API p95 `< 400ms` (run load/concurrency benchmark)
  - `CLS <= 0.1` and `INP <= 200ms`
  - `~60 FPS` animations with `prefers-reduced-motion` respected
- [ ] **Accessibility & Responsive Sweep**:
  - Run **Lighthouse** & **axe** accessibility audits.
  - Capture and inspect screenshots across **360px, 390px, 768px, 1024px, 1440px** in all **8 languages** verifying zero unintended page-level scrolling (`100dvh` app-shell rule) and zero console errors.

---

## 3. Production Infrastructure & Operations
- [ ] **Secrets**: Generate unique 64-char hex `SECRET_KEY` and `KYC_ENCRYPTION_KEY`; set `NODE_ENV=production` and `AUTO_SEED=false`.
- [ ] **Hosting & Persistent Storage**: Deploy to Docker / Render / Railway / Fly.io with `/app/data` persistent volume, HTTPS, restricted `CORS_ORIGINS`, and `/api/v1/ready` health checks.
- [ ] **Monitoring & Backups**: Configure Sentry error tracking, uptime monitoring on `/api/v1/health` & `/api/v1/ready`, scheduled backups (`npm run backup`), and periodic restore drills (`docs/RUNBOOK.md`).
- [ ] **Legal / DPDP Compliance**: Publish verified Privacy Policy, Terms of Service, and DPDP consent notices before public municipal launch.
