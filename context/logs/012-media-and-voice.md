# Task T-012: Media and voice
- Date/time (IST): 2026-12-16 22:45 IST
- Status: completed
- Phase: Phase 2: Complaints Core

## 1. Prompt / instruction executed
```text
Continue. Re-read context/PROGRESS.md and the relevant section of context/PROJECT_CONTEXT.md.
Execute the next incomplete task (T-012) following all the rules, run the tests, write its log in context/logs/, update context/PROGRESS.md, and give me a short summary.

T-012 requirements:
- Use two buckets: a public one (nagarseva-media) for complaint images and avatars, and a private one (nagarseva-private) for KYC documents and voice notes, served only through short-lived signed URLs.
- Enforce a maximum of 5 images per complaint, allowed image types only, a file size limit, client-side image compression, and a 2 minute limit for voice notes.
- Build the voice recorder component and the upload flow behind the STORAGE_PROVIDER adapter, with a mock fallback.
- All UI text must come from the i18n files for all 8 languages.
- No page-level scrolling, and it must work at 360px and 1440px width.
```

## 2. Plan
1. Add two-bucket & media limit settings (`STORAGE_PUBLIC_BUCKET=nagarseva-media`, `STORAGE_PRIVATE_BUCKET=nagarseva-private`, `MEDIA_SIGNED_URL_TTL_SECONDS=300`, `MEDIA_MAX_IMAGES_PER_COMPLAINT=5`, `MEDIA_MAX_IMAGE_BYTES=5MB`, `MEDIA_MAX_VOICE_SECONDS=120`) to `backend/app/core/config.py`, `.env.example`, and exclude `.media_store/` in `.gitignore`.
2. Implement `StorageProvider` adapter (`backend/app/adapters/storage.py`) supporting `SupabaseStorageProvider`, `S3StorageProvider` (`r2`/`minio`), and `LocalMockStorageProvider` fallback with HMAC short-lived signed tokens (`create_signed_storage_token` / `verify_signed_storage_token`).
3. Implement pure-Python EXIF GPS extraction (`extract_exif_gps`) and JPEG/PNG/WebP metadata stripping (`strip_image_metadata`) in `backend/app/services/exif.py`.
4. Extend `ComplaintMedia` (`complaint_id` nullable for draft uploads + `bucket`, `purpose`, `exif_lat`, `exif_lng`) with Alembic migration `53eb4eb75096`, build `/api/v1/media` (`presign`, `upload`, `{id}/signed-url`, `DELETE /{id}`, `direct-upload`, `public/{key}`, `private/{key}`), link draft `media_ids` in `services/complaints.py`, and mirror encrypted KYC uploads into `nagarseva-private` in `api/v1/kyc.py`.
5. Add client-side image compressor & validator (`frontend/src/lib/media-utils.ts` + Vitest specs), extend `frontend/src/lib/api.ts`, add 23 `media.*` keys across all 8 locales (`318` total keys each), and build `VoiceRecorder.tsx` (MediaRecorder + 120s auto-stop + audio attach fallback + signed playback) & `MediaUploadPanel.tsx` on `/[locale]/file` inside the `100dvh` no-scroll shell.
6. Run `ruff`, full 46-test `pytest`, `check_i18n.py`, `vitest`, `next lint`, `next build`, and live browser E2E checks at `1440x900` and `360x740`.

## 3. What changed
### Files created
- `backend/app/adapters/storage.py`: `StorageProvider` interface, `LocalMockStorageProvider`, `SupabaseStorageProvider`, `S3StorageProvider` (`r2`/`minio`), two-bucket router (`resolve_bucket_for_purpose`), and short-lived HMAC signed token helpers.
- `backend/app/services/exif.py`: Pure-Python JPEG APP1 EXIF GPS parser & JPEG/PNG/WebP EXIF/metadata stripper.
- `backend/app/schemas/media.py`: Pydantic schemas for presign, upload, and signed playback URLs.
- `backend/app/api/v1/media.py`: `/api/v1/media` endpoints enforcing max 5 images, allowed MIME types, size limits, 120s voice limit, EXIF stripping, and private signed URL access.
- `backend/alembic/versions/53eb4eb75096_extend_complaint_media_for_draft_and_.py`: Alembic migration adding `bucket`, `purpose`, `exif_lat`, `exif_lng` and making `complaint_id` nullable on `complaint_media`.
- `backend/tests/test_media.py`: 4 unit & integration tests verifying bucket routing, adapter fallbacks, EXIF GPS extraction/stripping, max 5 images, >120s voice rejection, and private signed URL enforcement.
- `frontend/src/lib/media-utils.ts`: Canvas client-side image compressor (`maxDim=1600`, `quality=0.82`) and file/duration validators.
- `frontend/src/lib/media-utils.test.ts`: 2 Vitest unit tests covering MIME/size limits, max 5 images, and 120s duration cap.
- `frontend/src/components/media/VoiceRecorder.tsx`: Browser `MediaRecorder` with 2-minute countdown & hard auto-stop, audio attach fallback, and signed private audio player.
- `frontend/src/components/media/MediaUploadPanel.tsx`: Up-to-5 compressed image uploader (`KB -> KB` badge + `EXIF stripped` + `nagarseva-media (public)`) + `VoiceRecorder` inside `100dvh` scroll container.
- `context/logs/012-media-and-voice.md`: This task log.

### Files modified
- `.env.example` & `.gitignore`: Added `STORAGE_PUBLIC_BUCKET`, `STORAGE_PRIVATE_BUCKET`, `MEDIA_SIGNED_URL_TTL_SECONDS`, and excluded `.media_store/`.
- `backend/app/core/config.py`: Added two-bucket and media limit configuration fields.
- `backend/app/db/models/complaint.py`: Updated `ComplaintMedia` schema for draft uploads and bucket/EXIF tracking.
- `backend/app/schemas/complaints.py` & `backend/app/services/complaints.py`: Added `media_ids` draft attachment, max-5 validation, private EXIF GPS copying, and signed private media URLs on `ComplaintDetailResponse`.
- `backend/app/api/v1/kyc.py`: Mirrored encrypted KYC upload bytes to `nagarseva-private` via `get_storage_provider()`.
- `backend/app/api/v1/router.py`: Mounted `media_router`.
- `frontend/messages/{en,hi,mr,ta,te,bn,gu,pa}.json`: Added 23 `media.*` keys (`318` total keys per locale).
- `frontend/src/lib/api.ts`: Added presign, upload, signed-url, and delete media API helpers.
- `frontend/src/app/[locale]/file/page.tsx`: Wired `MediaUploadPanel` inside the `100dvh` app-shell.
- `context/PROGRESS.md`: Marked `T-012` as `completed`.

### Dependencies added
- None (`boto3`, `httpx`, `cryptography` already installed; EXIF parsing/stripping implemented in pure Python).

### Migrations / DB changes
- Generated & applied `53eb4eb75096_extend_complaint_media_for_draft_and_.py` (`09ce2b1e8160 -> 53eb4eb75096`) on Supabase Postgres.

### Config / env changes
- Added `STORAGE_PUBLIC_BUCKET=nagarseva-media`, `STORAGE_PRIVATE_BUCKET=nagarseva-private`, `MEDIA_SIGNED_URL_TTL_SECONDS=300` to `.env.example`.

## 4. Commands run
- `backend\.venv\Scripts\alembic.exe upgrade head`: applied `53eb4eb75096` (exit 0).
- `python scripts/check_i18n.py`: `[OK] frontend/messages: 8 locales verified (318 keys each)` and `[OK] backend/app/core/locales: 8 locales verified (39 keys each)` (exit 0).
- `npm test` (inside `frontend`): `2 test files passed, 6 tests passed, 0 failed` (exit 0).
- `npm run lint` (inside `frontend`): `✔ No ESLint warnings or errors` (exit 0).
- `npm run build` (inside `frontend`): `75/75` static pages + dynamic route built (exit 0).
- `backend\.venv\Scripts\ruff.exe check app tests seed`: `All checks passed!` (exit 0).
- `backend\.venv\Scripts\python.exe -m pytest -v`: `46 passed, 0 failed in 463.99s` (exit 0).
- Live full-stack E2E browser verification against `127.0.0.1:8000` & `http://localhost:3005`: verified signed-out prompt, `@ind_citizen_1` login -> `/en/file` (`1440x900`), PNG upload (`EXIF stripped`, `nagarseva-media (public)`), WAV voice upload (`nagarseva-private (signed URL)`, `<audio src=".../api/v1/media/private/...?token=...">`), `/hi/file` & `/ta/file` at `360x740`, and final `/en/file` mobile `360x740` layout (`html` & `body` `360x740`, zero page scroll). Cleaned up 4 temporary draft `ComplaintMedia` records and `.media_store` files afterward.

## 5. Results
- Acceptance criteria & test counts:
  - Backend `pytest`: **46 passed, 0 failed** (including 4 new tests in `tests/test_media.py`).
  - Frontend `vitest`: **6 passed, 0 failed** (`media-utils.test.ts` + `store.test.ts`).
  - `check_i18n.py`: **8/8** locales verified (`318` FE / `39` BE keys).
  - `next lint` & `next build`: **0 errors, 75/75 static pages + dynamic route**.
  - Live Browser E2E (`1440x900` & `360x740` across `en`, `hi`, `ta`): **PASS**; final mobile screenshot inspected at `C:/Users/win10_win11/.gemini/antigravity/brain/5597867c-f8ee-4842-ab24-ec2578e77e33/browser_evidence/b3a9d8ee-2c72-49ff-886c-ee57506da0a5/final_step_27.png`.

## 6. Decisions and assumptions
- Implemented pure-Python JPEG/PNG/WebP EXIF GPS extraction & metadata stripping (`app/services/exif.py`) alongside HTML5 Canvas compression (`frontend/src/lib/media-utils.ts`) without adding native C binary dependencies.
- Made `complaint_media.complaint_id` nullable so citizens can upload and preview photos/voice notes prior to submitting the full complaint form in `T-013`.

## 7. Problems, risks, TODOs
- Live mic capture depends on hardware/permissions in user browsers; an explicit audio file upload control sits alongside `MediaRecorder` so devices without microphones and automated tests can attach voice notes cleanly.
- If `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` lack Storage REST permissions or buckets (`nagarseva-media` / `nagarseva-private`) are not provisioned in Supabase yet, `SupabaseStorageProvider` logs a warning and falls back seamlessly to `LocalMockStorageProvider`.

## 8. Next task
- **T-013: File-complaint wizard UI** — Full multi-step offline-capable filing wizard (Category -> Details + voice note + anonymous toggle -> Media up to 5 photos -> Location GPS/Leaflet drag-pin/Nominatim/ward picker -> Review & Submit with IndexedDB/localStorage offline draft sync banner).
