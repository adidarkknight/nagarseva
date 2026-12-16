"""Two-bucket StorageProvider adapter (supabase | r2 | minio | local/mock) with signed URLs."""

from __future__ import annotations

import hashlib
import hmac
import logging
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Literal
from urllib.parse import quote

import boto3
import httpx
from botocore.config import Config as BotoConfig
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import _BACKEND_ROOT, settings

logger = logging.getLogger(__name__)

MediaPurpose = Literal["complaint_image", "avatar", "voice_note", "kyc_document"]


@dataclass(slots=True)
class StoredObject:
    """Result of uploading bytes to object storage."""

    bucket: str
    key: str
    public_url: str | None
    provider: str
    fallback_used: bool = False


@dataclass(slots=True)
class PresignedUploadTarget:
    """Presigned upload destination issued by the configured storage provider."""

    bucket: str
    key: str
    upload_url: str
    method: str
    expires_in: int
    provider: str
    fallback_used: bool = False


def resolve_bucket_for_purpose(purpose: MediaPurpose) -> tuple[str, bool]:
    """Return `(bucket_name, is_public)` per T-012 two-bucket policy."""
    if purpose in ("complaint_image", "avatar"):
        return settings.STORAGE_PUBLIC_BUCKET, True
    return settings.STORAGE_PRIVATE_BUCKET, False


def _sanitize_key(key: str) -> str:
    cleaned = key.strip().lstrip("/").replace("\\", "/")
    parts = [p for p in cleaned.split("/") if p and p not in (".", "..")]
    if not parts:
        raise ValueError("Invalid object storage key.")
    return "/".join(parts)


def create_signed_storage_token(bucket: str, key: str, expires_in: int = 300) -> str:
    """Create a short-lived HMAC-SHA256 signature binding `(bucket, key, exp)`."""
    exp = int(time.time()) + max(1, int(expires_in))
    clean_key = _sanitize_key(key)
    msg = f"{bucket}:{clean_key}:{exp}".encode()
    sig = hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def verify_signed_storage_token(bucket: str, key: str, token: str) -> bool:
    """Verify HMAC signature and expiry for a private-bucket signed URL."""
    if not token or "." not in token:
        return False
    exp_str, sig = token.split(".", 1)
    try:
        exp = int(exp_str)
    except ValueError:
        return False
    if exp < int(time.time()):
        return False
    try:
        clean_key = _sanitize_key(key)
    except ValueError:
        return False
    msg = f"{bucket}:{clean_key}:{exp}".encode()
    expected = hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected)


def _local_store_root() -> Path:
    cfg = Path(settings.MEDIA_STORE_DIR)
    root = cfg if cfg.is_absolute() else (_BACKEND_ROOT / cfg)
    root.mkdir(parents=True, exist_ok=True)
    return root


class StorageProvider(ABC):
    """Abstract two-bucket object storage adapter."""

    name: str = "base"

    @abstractmethod
    async def upload_bytes(
        self,
        *,
        bucket: str,
        key: str,
        data: bytes,
        content_type: str,
        public: bool = False,
        lang: str = "en",
    ) -> StoredObject:
        """Persist raw bytes into `bucket/key`."""

    @abstractmethod
    async def download_bytes(
        self,
        *,
        bucket: str,
        key: str,
        lang: str = "en",
    ) -> bytes:
        """Download bytes from `bucket/key`."""

    @abstractmethod
    async def delete_object(
        self,
        *,
        bucket: str,
        key: str,
        lang: str = "en",
    ) -> bool:
        """Delete object from `bucket/key`."""

    @abstractmethod
    async def create_presigned_upload_url(
        self,
        *,
        bucket: str,
        key: str,
        content_type: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> PresignedUploadTarget:
        """Issue a short-lived upload URL."""

    @abstractmethod
    async def create_signed_download_url(
        self,
        *,
        bucket: str,
        key: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> str:
        """Issue a short-lived download URL for private objects."""


class LocalMockStorageProvider(StorageProvider):
    """Disk-backed storage provider with local public/private signed-URL routing."""

    name = "local"

    def _resolve_path(self, bucket: str, key: str) -> Path:
        root = _local_store_root().resolve()
        clean_key = _sanitize_key(key)
        candidate = (root / bucket / clean_key).resolve()
        if not str(candidate).startswith(str(root)):
            raise ValueError("Storage path escapes root.")
        return candidate

    async def upload_bytes(
        self,
        *,
        bucket: str,
        key: str,
        data: bytes,
        content_type: str,
        public: bool = False,
        lang: str = "en",
    ) -> StoredObject:
        clean_key = _sanitize_key(key)
        target = self._resolve_path(bucket, clean_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        public_url = (
            f"{settings.BACKEND_URL.rstrip('/')}/api/v1/media/public/{quote(clean_key)}"
            if public
            else None
        )
        return StoredObject(
            bucket=bucket,
            key=clean_key,
            public_url=public_url,
            provider=self.name,
            fallback_used=False,
        )

    async def download_bytes(self, *, bucket: str, key: str, lang: str = "en") -> bytes:
        target = self._resolve_path(bucket, key)
        if not target.exists():
            raise FileNotFoundError(f"Object {bucket}/{key} not found.")
        return target.read_bytes()

    async def delete_object(self, *, bucket: str, key: str, lang: str = "en") -> bool:
        target = self._resolve_path(bucket, key)
        if target.exists():
            target.unlink()
            return True
        return False

    async def create_presigned_upload_url(
        self,
        *,
        bucket: str,
        key: str,
        content_type: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> PresignedUploadTarget:
        clean_key = _sanitize_key(key)
        token = create_signed_storage_token(bucket, clean_key, expires_in=expires_in)
        base = settings.BACKEND_URL.rstrip("/")
        upload_url = (
            f"{base}/api/v1/media/direct-upload?bucket={quote(bucket)}"
            f"&key={quote(clean_key)}&token={quote(token)}"
        )
        return PresignedUploadTarget(
            bucket=bucket,
            key=clean_key,
            upload_url=upload_url,
            method="PUT",
            expires_in=expires_in,
            provider=self.name,
            fallback_used=False,
        )

    async def create_signed_download_url(
        self,
        *,
        bucket: str,
        key: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> str:
        clean_key = _sanitize_key(key)
        token = create_signed_storage_token(bucket, clean_key, expires_in=expires_in)
        base = settings.BACKEND_URL.rstrip("/")
        return f"{base}/api/v1/media/private/{quote(clean_key)}?token={quote(token)}"


class SupabaseStorageProvider(StorageProvider):
    """Supabase Storage REST v1 adapter with graceful fallback to local mock storage."""

    name = "supabase"

    def __init__(self) -> None:
        self._fallback = LocalMockStorageProvider()

    @property
    def is_configured(self) -> bool:
        return bool(settings.SUPABASE_URL.strip() and settings.SUPABASE_SERVICE_ROLE_KEY.strip())

    def _headers(self, content_type: str | None = None) -> dict[str, str]:
        key = settings.SUPABASE_SERVICE_ROLE_KEY.strip()
        hdrs = {
            "Authorization": f"Bearer {key}",
            "apikey": key,
        }
        if content_type:
            hdrs["Content-Type"] = content_type
        return hdrs

    async def upload_bytes(
        self,
        *,
        bucket: str,
        key: str,
        data: bytes,
        content_type: str,
        public: bool = False,
        lang: str = "en",
    ) -> StoredObject:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            logger.warning("Supabase Storage credentials missing; falling back to local mock")
            res = await self._fallback.upload_bytes(
                bucket=bucket,
                key=clean_key,
                data=data,
                content_type=content_type,
                public=public,
                lang=lang,
            )
            res.fallback_used = True
            return res

        base = settings.SUPABASE_URL.rstrip("/")
        url = f"{base}/storage/v1/object/{quote(bucket)}/{quote(clean_key)}"
        headers = self._headers(content_type)
        headers["x-upsert"] = "true"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, content=data, headers=headers)
                resp.raise_for_status()
            public_url = (
                f"{base}/storage/v1/object/public/{quote(bucket)}/{quote(clean_key)}"
                if public
                else None
            )
            return StoredObject(
                bucket=bucket,
                key=clean_key,
                public_url=public_url,
                provider=self.name,
                fallback_used=False,
            )
        except Exception as exc:
            logger.warning("Supabase upload failed (%s); falling back to local mock", exc)
            res = await self._fallback.upload_bytes(
                bucket=bucket,
                key=clean_key,
                data=data,
                content_type=content_type,
                public=public,
                lang=lang,
            )
            res.fallback_used = True
            return res

    async def download_bytes(self, *, bucket: str, key: str, lang: str = "en") -> bytes:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            return await self._fallback.download_bytes(bucket=bucket, key=clean_key, lang=lang)
        base = settings.SUPABASE_URL.rstrip("/")
        url = f"{base}/storage/v1/object/{quote(bucket)}/{quote(clean_key)}"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(url, headers=self._headers())
                resp.raise_for_status()
                return resp.content
        except Exception:
            return await self._fallback.download_bytes(bucket=bucket, key=clean_key, lang=lang)

    async def delete_object(self, *, bucket: str, key: str, lang: str = "en") -> bool:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            return await self._fallback.delete_object(bucket=bucket, key=clean_key, lang=lang)
        base = settings.SUPABASE_URL.rstrip("/")
        url = f"{base}/storage/v1/object/{quote(bucket)}/{quote(clean_key)}"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.delete(url, headers=self._headers())
                return resp.is_success
        except Exception:
            return await self._fallback.delete_object(bucket=bucket, key=clean_key, lang=lang)

    async def create_presigned_upload_url(
        self,
        *,
        bucket: str,
        key: str,
        content_type: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> PresignedUploadTarget:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            res = await self._fallback.create_presigned_upload_url(
                bucket=bucket,
                key=clean_key,
                content_type=content_type,
                expires_in=expires_in,
                lang=lang,
            )
            res.fallback_used = True
            return res

        base = settings.SUPABASE_URL.rstrip("/")
        url = f"{base}/storage/v1/object/upload/sign/{quote(bucket)}/{quote(clean_key)}"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(url, headers=self._headers("application/json"), json={})
                resp.raise_for_status()
                data = resp.json()
            rel = str(data.get("url") or "")
            full_url = rel if rel.startswith("http") else f"{base}/storage/v1{rel}"
            return PresignedUploadTarget(
                bucket=bucket,
                key=clean_key,
                upload_url=full_url,
                method="PUT",
                expires_in=expires_in,
                provider=self.name,
                fallback_used=False,
            )
        except Exception:
            res = await self._fallback.create_presigned_upload_url(
                bucket=bucket,
                key=clean_key,
                content_type=content_type,
                expires_in=expires_in,
                lang=lang,
            )
            res.fallback_used = True
            return res

    async def create_signed_download_url(
        self,
        *,
        bucket: str,
        key: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> str:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            return await self._fallback.create_signed_download_url(
                bucket=bucket, key=clean_key, expires_in=expires_in, lang=lang
            )
        # If file fell back to local store during offline upload, serve local signed URL.
        local_candidate = (_local_store_root() / bucket / clean_key)
        if local_candidate.exists():
            return await self._fallback.create_signed_download_url(
                bucket=bucket, key=clean_key, expires_in=expires_in, lang=lang
            )

        base = settings.SUPABASE_URL.rstrip("/")
        url = f"{base}/storage/v1/object/sign/{quote(bucket)}/{quote(clean_key)}"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    url,
                    headers=self._headers("application/json"),
                    json={"expiresIn": int(expires_in)},
                )
                resp.raise_for_status()
                data = resp.json()
            signed = str(data.get("signedURL") or "")
            return signed if signed.startswith("http") else f"{base}/storage/v1{signed}"
        except Exception:
            return await self._fallback.create_signed_download_url(
                bucket=bucket, key=clean_key, expires_in=expires_in, lang=lang
            )


class S3StorageProvider(StorageProvider):
    """S3-compatible adapter for Cloudflare R2 and MinIO with local mock fallback."""

    def __init__(self, provider_name: str = "r2") -> None:
        self.name = provider_name
        self._fallback = LocalMockStorageProvider()

    @property
    def is_configured(self) -> bool:
        return bool(
            settings.S3_ENDPOINT_URL.strip()
            and settings.S3_ACCESS_KEY.strip()
            and settings.S3_SECRET_KEY.strip()
        )

    def _client(self):  # type: ignore[no-untyped-def]
        return boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT_URL.strip(),
            aws_access_key_id=settings.S3_ACCESS_KEY.strip(),
            aws_secret_access_key=settings.S3_SECRET_KEY.strip(),
            region_name=settings.S3_REGION or "auto",
            config=BotoConfig(signature_version="s3v4"),
        )

    async def upload_bytes(
        self,
        *,
        bucket: str,
        key: str,
        data: bytes,
        content_type: str,
        public: bool = False,
        lang: str = "en",
    ) -> StoredObject:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            res = await self._fallback.upload_bytes(
                bucket=bucket,
                key=clean_key,
                data=data,
                content_type=content_type,
                public=public,
                lang=lang,
            )
            res.fallback_used = True
            return res
        try:
            self._client().put_object(
                Bucket=bucket, Key=clean_key, Body=data, ContentType=content_type
            )
            pub_base = settings.S3_PUBLIC_URL.rstrip("/") or settings.S3_ENDPOINT_URL.rstrip("/")
            public_url = f"{pub_base}/{bucket}/{clean_key}" if public else None
            return StoredObject(
                bucket=bucket,
                key=clean_key,
                public_url=public_url,
                provider=self.name,
                fallback_used=False,
            )
        except (BotoCoreError, ClientError) as exc:
            logger.warning("%s S3 upload failed (%s); falling back to local mock", self.name, exc)
            res = await self._fallback.upload_bytes(
                bucket=bucket,
                key=clean_key,
                data=data,
                content_type=content_type,
                public=public,
                lang=lang,
            )
            res.fallback_used = True
            return res

    async def download_bytes(self, *, bucket: str, key: str, lang: str = "en") -> bytes:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            return await self._fallback.download_bytes(bucket=bucket, key=clean_key, lang=lang)
        try:
            obj = self._client().get_object(Bucket=bucket, Key=clean_key)
            return obj["Body"].read()
        except (BotoCoreError, ClientError):
            return await self._fallback.download_bytes(bucket=bucket, key=clean_key, lang=lang)

    async def delete_object(self, *, bucket: str, key: str, lang: str = "en") -> bool:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            return await self._fallback.delete_object(bucket=bucket, key=clean_key, lang=lang)
        try:
            self._client().delete_object(Bucket=bucket, Key=clean_key)
            return True
        except (BotoCoreError, ClientError):
            return await self._fallback.delete_object(bucket=bucket, key=clean_key, lang=lang)

    async def create_presigned_upload_url(
        self,
        *,
        bucket: str,
        key: str,
        content_type: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> PresignedUploadTarget:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            res = await self._fallback.create_presigned_upload_url(
                bucket=bucket,
                key=clean_key,
                content_type=content_type,
                expires_in=expires_in,
                lang=lang,
            )
            res.fallback_used = True
            return res
        try:
            url = self._client().generate_presigned_url(
                "put_object",
                Params={"Bucket": bucket, "Key": clean_key, "ContentType": content_type},
                ExpiresIn=expires_in,
            )
            return PresignedUploadTarget(
                bucket=bucket,
                key=clean_key,
                upload_url=url,
                method="PUT",
                expires_in=expires_in,
                provider=self.name,
                fallback_used=False,
            )
        except (BotoCoreError, ClientError):
            res = await self._fallback.create_presigned_upload_url(
                bucket=bucket,
                key=clean_key,
                content_type=content_type,
                expires_in=expires_in,
                lang=lang,
            )
            res.fallback_used = True
            return res

    async def create_signed_download_url(
        self,
        *,
        bucket: str,
        key: str,
        expires_in: int = 300,
        lang: str = "en",
    ) -> str:
        clean_key = _sanitize_key(key)
        if not self.is_configured:
            return await self._fallback.create_signed_download_url(
                bucket=bucket, key=clean_key, expires_in=expires_in, lang=lang
            )
        local_candidate = _local_store_root() / bucket / clean_key
        if local_candidate.exists():
            return await self._fallback.create_signed_download_url(
                bucket=bucket, key=clean_key, expires_in=expires_in, lang=lang
            )
        try:
            return str(
                self._client().generate_presigned_url(
                    "get_object",
                    Params={"Bucket": bucket, "Key": clean_key},
                    ExpiresIn=expires_in,
                )
            )
        except (BotoCoreError, ClientError):
            return await self._fallback.create_signed_download_url(
                bucket=bucket, key=clean_key, expires_in=expires_in, lang=lang
            )


def get_storage_provider(provider_name: str | None = None) -> StorageProvider:
    """Resolve `STORAGE_PROVIDER` (`supabase` | `r2` | `minio` | `local` | `mock`)."""
    selected = (provider_name or settings.STORAGE_PROVIDER or "local").strip().lower()
    if selected == "supabase":
        return SupabaseStorageProvider()
    if selected in ("r2", "minio"):
        return S3StorageProvider(provider_name=selected)
    return LocalMockStorageProvider()
