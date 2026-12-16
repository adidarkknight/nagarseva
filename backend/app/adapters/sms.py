"""SMS provider adapter interface with console fallback and MSG91/Fast2SMS stubs."""

from __future__ import annotations

import uuid
from abc import ABC, abstractmethod
from collections import deque
from dataclasses import dataclass
from datetime import UTC, datetime

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

# In-memory demo outbox ring buffer (used by tests and T-034a SMS simulator).
_DEMO_SMS_OUTBOX: deque[dict] = deque(maxlen=200)


def get_demo_sms_outbox(phone: str | None = None) -> list[dict]:
    """Return recorded outbound demo SMS entries (newest first)."""
    items = list(_DEMO_SMS_OUTBOX)
    if phone:
        items = [item for item in items if item["phone"] == phone]
    return list(reversed(items))


def clear_demo_sms_outbox() -> None:
    """Clear the in-memory demo SMS outbox (for tests)."""
    _DEMO_SMS_OUTBOX.clear()


@dataclass(frozen=True, slots=True)
class SmsSendResult:
    provider: str
    phone: str
    lang: str
    status: str
    message_id: str
    fallback_used: bool = False


class SmsProvider(ABC):
    """Abstract SMS adapter; every method accepts `lang` per Section 9."""

    @abstractmethod
    async def send_sms(
        self,
        phone: str,
        message: str,
        *,
        lang: str = "en",
        template_id: str | None = None,
    ) -> SmsSendResult:
        """Send an SMS message in the specified language."""


class ConsoleSmsProvider(SmsProvider):
    """Local/dev SMS provider recording messages to the demo outbox and structured log."""

    async def send_sms(
        self,
        phone: str,
        message: str,
        *,
        lang: str = "en",
        template_id: str | None = None,
    ) -> SmsSendResult:
        msg_id = f"console-{uuid.uuid4().hex[:12]}"
        record = {
            "id": msg_id,
            "phone": phone,
            "message": message,
            "lang": lang,
            "template_id": template_id,
            "created_at": datetime.now(UTC).isoformat(),
        }
        _DEMO_SMS_OUTBOX.append(record)
        logger.info(
            "sms_console_dispatched",
            provider="console",
            phone_tail=phone[-4:] if len(phone) >= 4 else phone,
            lang=lang,
            message_id=msg_id,
        )
        return SmsSendResult(
            provider="console",
            phone=phone,
            lang=lang,
            status="sent",
            message_id=msg_id,
            fallback_used=False,
        )


class Msg91SmsProvider(SmsProvider):
    """MSG91 DLT-compliant SMS adapter with automatic console fallback when unconfigured."""

    def __init__(self, fallback: SmsProvider | None = None) -> None:
        self._fallback = fallback or ConsoleSmsProvider()

    async def send_sms(
        self,
        phone: str,
        message: str,
        *,
        lang: str = "en",
        template_id: str | None = None,
    ) -> SmsSendResult:
        auth_key = getattr(settings, "MSG91_AUTH_KEY", "")
        if not auth_key:
            res = await self._fallback.send_sms(
                phone, message, lang=lang, template_id=template_id
            )
            return SmsSendResult(
                provider=res.provider,
                phone=res.phone,
                lang=res.lang,
                status=res.status,
                message_id=res.message_id,
                fallback_used=True,
            )
        # Real MSG91 integration isolated here once DLT credentials are provisioned.
        logger.info("sms_msg91_stub_fallback", lang=lang)
        res = await self._fallback.send_sms(phone, message, lang=lang, template_id=template_id)
        return SmsSendResult(
            provider="msg91-fallback",
            phone=res.phone,
            lang=res.lang,
            status=res.status,
            message_id=res.message_id,
            fallback_used=True,
        )


class Fast2SmsProvider(SmsProvider):
    """Fast2SMS adapter with automatic console fallback when unconfigured."""

    def __init__(self, fallback: SmsProvider | None = None) -> None:
        self._fallback = fallback or ConsoleSmsProvider()

    async def send_sms(
        self,
        phone: str,
        message: str,
        *,
        lang: str = "en",
        template_id: str | None = None,
    ) -> SmsSendResult:
        api_key = getattr(settings, "FAST2SMS_KEY", "")
        if not api_key:
            res = await self._fallback.send_sms(
                phone, message, lang=lang, template_id=template_id
            )
            return SmsSendResult(
                provider=res.provider,
                phone=res.phone,
                lang=res.lang,
                status=res.status,
                message_id=res.message_id,
                fallback_used=True,
            )
        logger.info("sms_fast2sms_stub_fallback", lang=lang)
        res = await self._fallback.send_sms(phone, message, lang=lang, template_id=template_id)
        return SmsSendResult(
            provider="fast2sms-fallback",
            phone=res.phone,
            lang=res.lang,
            status=res.status,
            message_id=res.message_id,
            fallback_used=True,
        )


def get_sms_provider() -> SmsProvider:
    """Resolve active SMS adapter from `SMS_PROVIDER` setting."""
    provider = settings.SMS_PROVIDER.strip().lower()
    if provider == "msg91":
        return Msg91SmsProvider()
    if provider == "fast2sms":
        return Fast2SmsProvider()
    return ConsoleSmsProvider()
