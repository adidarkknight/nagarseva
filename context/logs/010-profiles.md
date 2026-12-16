# Task T-010: Profiles
- Date/time (IST): 2026-12-16 20:46 IST
- Status: completed
- Phase: Phase 1: Identity

## 1. Prompt / instruction executed
```text
continue
(Executing T-010 Profiles from context/PROJECT_CONTEXT.md Section 14, following Instagram/X-style @username public profile specs, zero private PII leakage, localized titles & badges readiness, and private bio/avatar/emergency contact customization.)
```

## 2. Plan
1. Extend `UserMeResponse` with `avatar_url` and add strict zero-PII `PublicProfileResponse` (`extra="forbid"`), `PrivateProfileDetail`, and safe `UpdateProfilePayload` schemas in `backend/app/schemas/auth.py` and `backend/app/api/v1/auth.py`.
2. Implement `GET /api/v1/users/profile/{username}`, `GET /api/v1/users/me/profile`, and `PATCH /api/v1/users/me/profile` in `backend/app/api/v1/users.py` (with safe avatar URL validation, `404` on unknown/deactivated handles, and localized title lookup via `titles.*`).
3. Write integration tests (`backend/tests/test_profiles.py`) proving zero PII leakage (`phone`, `email`, `employee_id`, `saved_addresses`, `emergency_contact_*` absent), localized title rendering, unsafe avatar URL rejection (`422`), and live bio/avatar persistence.
4. Add 36 `publicProfile.*` keys across all 8 frontend locale JSONs (`283` total keys each), extend `frontend/src/lib/auth-store.ts` & `frontend/src/lib/api.ts`, build `AvatarCircle`, `PublicProfileView`, `/[locale]/u/[username]/page.tsx`, `ProfileEditCard`, and wire `Public Profile` CTA + `Edit Profile` tab into `/[locale]/profile`.
5. Verify `ruff`, full `pytest` (38/38), `check_i18n.py`, `vitest` (4/4), `next lint`, `next build` (67 static + `[username]` dynamic route), and live browser E2E at `1440x900` and `360x740`.

## 3. What changed
### Files created
- `backend/tests/test_profiles.py`: Integration tests proving zero PII exposure on `/users/profile/{username}`, localized title lookup, 404 handling, unsafe avatar rejection, and bio/avatar updates.
- `frontend/src/components/profile/AvatarCircle.tsx`: Civic avatar component rendering initials, civic icon presets (`water-steward`, `green-city`, `town-guard`), or safe URLs.
- `frontend/src/components/profile/PublicProfileView.tsx`: Public `@username` profile card with verified badge, localized title, stats grid, badge showcase, and copy link CTA inside non-scrolling `100dvh` app-shell.
- `frontend/src/app/[locale]/u/[username]/page.tsx`: Localized dynamic route `/[locale]/u/[username]`.
- `frontend/src/components/profile/ProfileEditCard.tsx`: Editable personal bio, display name, avatar preset, and private SOS emergency contact card.
- `context/logs/010-profiles.md`: This task log.

### Files modified
- `backend/app/schemas/auth.py`: Added `avatar_url` to `UserMeResponse`; added `PublicProfileResponse`, `PrivateProfileDetail`, and `UpdateProfilePayload`.
- `backend/app/api/v1/auth.py`: Populated `avatar_url` in `build_user_me_response`.
- `backend/app/api/v1/users.py`: Added `GET /users/profile/{username}`, `GET /users/me/profile`, and `PATCH /users/me/profile`.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 36 `publicProfile.*` keys across all 8 locales (`283` total keys each).
- `frontend/src/lib/auth-store.ts`: Added optional `avatar_url` field to `UserMe`.
- `frontend/src/lib/api.ts`: Added `PublicProfileResponse`, `PrivateProfileDetail`, `fetchPublicProfile`, `fetchMyPrivateProfile`, and `updateMyProfile`.
- `frontend/src/app/[locale]/profile/page.tsx`: Added `AvatarCircle` header display, `Public Profile` CTA link (`/u/[username]`), and `Edit Profile` tab (`ProfileEditCard`).
- `context/PROGRESS.md`: Marked `T-010` as `completed`.

### Dependencies added
- None.

### Migrations / DB changes
- None (uses `users`, `user_profiles`, `roles`, `cities`, `wards`, `departments` from T-005).

### Config / env changes
- None.

## 4. Commands run
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (283 keys each)` and `[OK] backend/app/core/locales: 8 locales verified (39 keys each)` (exit 0).
- `npm test` (inside `frontend`): `4 passed` (exit 0).
- `npm run lint` (inside `frontend`): `✔ No ESLint warnings or errors` (exit 0).
- `npm run build` (inside `frontend`): `67/67` static pages + dynamic `/[locale]/u/[username]` built (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `38 passed in 325.92s` (exit 0).
- Live full-stack E2E browser verification against `127.0.0.1:8000` & `http://localhost:3005`: verified `/en/u/ind_citizen_1` signed-out/public view (`1440x900` zero scroll, 4 badge cards, zero phone/email PII), `/en/u/unknown_handle_404` `404` card, `/en/profile` Edit Profile bio + preset avatar + emergency contact update, public visibility of updated bio without leaking emergency contact, and mobile `360x740` `/en/u/ind_citizen_1` layout (`html` & `body` `360x740`, zero scroll/overlap).

## 5. Results
- Acceptance criteria:
  - Public `@username` endpoint (`/api/v1/users/profile/{username}`) returns avatar, bio, title, badges, stats, streak with zero private PII leakage: **PASS**.
  - `/[locale]/u/[username]` public profile and `/[locale]/profile` edit controls verified cleanly at `360x740` and `1440x900`: **PASS**.
- Tests: `38/38` backend `pytest`, `4/4` frontend `vitest`, `ruff`, `next lint`, `next build`, and `check_i18n.py` all passing after final edits.
- Screenshots: `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/878a73e9-18e4-45a5-85c3-22a1ab927d08/final_step_12.png` (inspected; mobile `360x740` `@ind_citizen_1` public profile with water-steward avatar preset, verified badge, civic bio, stats grid, badge cards, and 5-tab bottom bar).

## 6. Decisions and assumptions
- Emergency contact details edited in `/profile` are persisted privately on `user_profiles` for SOS (`T-036`) and strictly excluded from `PublicProfileResponse`.
- Complaint count & verified-badge milestone numbers on `/users/profile/{username}` currently expose `0` / locked track skeletons and will populate dynamically when complaints (`T-011`) and the gamification rules engine (`T-039`/`T-040`) are implemented.

## 7. Problems, risks, TODOs
- Seeded demo account `ind_citizen_1` profile was restored cleanly after browser E2E testing.
- Phase 1 (Identity) is now complete (`T-005` through `T-010`).

## 8. Next task
- **T-011: Complaint model and APIs** — Phase 2 start: `complaints`, `complaint_media`, `complaint_events`, and `complaint_links` tables with `city_id`, unique `NS-<CITYCODE>-<YYMM>-<6 chars>` ticket IDs, PostGIS point-in-polygon ward resolution, category -> department & SLA assignment, and `/api/v1/complaints` (`create`, `list`, `get`, `categories`, `track`).
