"""Authentication router: OTP request/verify, password login, refresh, logout, sessions."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.sms import get_sms_provider
from app.core.city import default_city_code, extract_city_code
from app.core.config import settings
from app.core.deps import get_current_user
from app.core.i18n import LanguageContext, get_language_context, normalize_lang_code
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_otp_code,
    hash_secret,
    hash_token,
    verify_secret,
)
from app.db.models import City, Department, OtpCode, Role, Session, User, UserProfile, Ward
from app.db.session import get_db
from app.schemas.auth import (
    AuthTokenResponse,
    LogoutPayload,
    OtpRequestPayload,
    OtpRequestResponse,
    OtpVerifyPayload,
    PasswordLoginPayload,
    RefreshPayload,
    SessionSummary,
    UserMeResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])

USERNAME_RE = re.compile(r"^[a-z0-9_]{3,30}$")
RESERVED_USERNAMES = {
    "admin",
    "super_admin",
    "root",
    "support",
    "nagarseva",
    "system",
    "null",
    "me",
    "all",
    "api",
}
OTP_EXPIRE_MINUTES = 10


def normalize_target(raw: str, channel: str) -> str:
    val = raw.strip()
    if channel == "email":
        return val.lower()
    digits = re.sub(r"[\s\-()]", "", val)
    if len(digits) == 10 and digits.isdigit():
        return f"+91{digits}"
    return digits


def mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    if len(phone) <= 4:
        return "****"
    return f"{'*' * (len(phone) - 4)}{phone[-4:]}"


def validate_username_format(raw: str) -> tuple[str, str | None]:
    cleaned = raw.strip().lstrip("@").lower()
    if not USERNAME_RE.match(cleaned):
        return cleaned, "Username must be 3-30 characters of lowercase letters, digits, or _."
    if cleaned in RESERVED_USERNAMES:
        return cleaned, "This username is reserved."
    return cleaned, None


async def build_user_me_response(user: User, db: AsyncSession) -> UserMeResponse:
    city_code: str | None = None
    if user.city_id:
        city_code = await db.scalar(select(City.code).where(City.id == user.city_id))
    profile = user.profile
    return UserMeResponse(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        phone_masked=mask_phone(user.phone),
        email=user.email,
        role=user.role.name if user.role else "citizen",
        account_state=user.account_state,
        is_verified=user.is_verified,
        preferred_language=user.preferred_language,
        city_id=user.city_id,
        city_code=city_code,
        ward_id=user.ward_id,
        department_id=user.department_id,
        employee_id=user.employee_id,
        avatar_url=profile.avatar_url if profile else None,
        bio=profile.bio if profile else "",
        title_key=profile.title_key if profile else None,
        total_points=profile.total_points if profile else 0,
        current_streak=profile.current_streak if profile else 0,
    )


async def _issue_session_tokens(
    user: User,
    *,
    device_info: str,
    ip_address: str | None,
    db: AsyncSession,
    is_new_user: bool = False,
) -> AuthTokenResponse:
    city_code: str | None = None
    if user.city_id:
        city_code = await db.scalar(select(City.code).where(City.id == user.city_id))

    session_id = uuid.uuid4()
    refresh_token, refresh_exp = create_refresh_token(user_id=user.id, session_id=session_id)
    session_row = Session(
        id=session_id,
        user_id=user.id,
        refresh_token_hash=hash_token(refresh_token),
        device_info=device_info[:255],
        ip_address=ip_address,
        expires_at=refresh_exp,
    )
    db.add(session_row)
    user.last_login_at = datetime.now(UTC)
    await db.commit()

    access_token, expires_in = create_access_token(
        user_id=user.id,
        role=user.role.name if user.role else "citizen",
        account_state=user.account_state,
        lang=user.preferred_language,
        city_id=user.city_id,
        city_code=city_code,
        session_id=session_id,
    )
    user_summary = await build_user_me_response(user, db)
    return AuthTokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        is_new_user=is_new_user,
        user=user_summary,
    )


@router.post("/otp/request", response_model=OtpRequestResponse, summary="Request OTP code")
async def request_otp(
    payload: OtpRequestPayload,
    request: Request,
    lang_ctx: LanguageContext = Depends(get_language_context),
    db: AsyncSession = Depends(get_db),
) -> OtpRequestResponse:
    target = normalize_target(payload.target, payload.channel)
    client_ip = request.client.host if request.client else "unknown"
    await enforce_rate_limit(f"otp:target:{target}", limit=5, window_seconds=600)
    await enforce_rate_limit(f"otp:ip:{client_ip}", limit=15, window_seconds=600)

    otp = "123456" if settings.DEMO_MODE else generate_otp_code(6)
    otp_row = OtpCode(
        target=target,
        channel=payload.channel,
        code_hash=hash_secret(otp),
        purpose=payload.purpose,
        expires_at=datetime.now(UTC) + timedelta(minutes=OTP_EXPIRE_MINUTES),
    )
    db.add(otp_row)
    await db.commit()

    msg = lang_ctx.t(
        "otp.sent",
        app_name=settings.APP_NAME,
        code=otp,
        minutes=OTP_EXPIRE_MINUTES,
    )
    if payload.channel == "sms":
        sms = get_sms_provider()
        await sms.send_sms(target, msg, lang=lang_ctx.lang, template_id="otp_login")

    return OtpRequestResponse(
        sent=True,
        channel=payload.channel,
        expires_in_seconds=OTP_EXPIRE_MINUTES * 60,
        message=lang_ctx.t("common.ok"),
        demo_hint="Demo mode active: OTP 123456 accepted" if settings.DEMO_MODE else None,
    )


@router.post("/otp/verify", response_model=AuthTokenResponse, summary="Verify OTP and issue JWT")
async def verify_otp(
    payload: OtpVerifyPayload,
    request: Request,
    lang_ctx: LanguageContext = Depends(get_language_context),
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    target = normalize_target(payload.target, payload.channel)

    otp_row = await db.scalar(
        select(OtpCode)
        .where(
            OtpCode.target == target,
            OtpCode.channel == payload.channel,
            OtpCode.consumed_at.is_(None),
            OtpCode.expires_at > datetime.now(UTC),
        )
        .order_by(OtpCode.created_at.desc())
    )

    is_demo_otp = settings.DEMO_MODE and payload.otp.strip() == "123456"
    verified = False
    if otp_row is not None:
        if otp_row.attempts >= 5:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Maximum OTP attempts exceeded. Request a new code.",
            )
        otp_row.attempts += 1
        if verify_secret(payload.otp.strip(), otp_row.code_hash) or is_demo_otp:
            otp_row.consumed_at = datetime.now(UTC)
            verified = True
        else:
            await db.commit()
    elif is_demo_otp:
        verified = True

    if not verified:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=lang_ctx.t("otp.invalid"),
        )

    lookup_col = User.email if payload.channel == "email" else User.phone
    user = await db.scalar(
        select(User)
        .options(selectinload(User.role), selectinload(User.profile))
        .where(lookup_col == target, User.deleted_at.is_(None))
    )

    is_new_user = False
    if user is None:
        if not payload.username or not payload.full_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="username and full_name are required for new account signup",
            )
        if not payload.consent_dpdp:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="DPDP data processing consent is required",
            )
        clean_username, fmt_err = validate_username_format(payload.username)
        if fmt_err:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=fmt_err)
        existing_uname = await db.scalar(select(User.id).where(User.username == clean_username))
        if existing_uname is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username is already taken",
            )

        raw_city, _ = extract_city_code(request, allow_all=False)
        city_code = (payload.city_code or raw_city or default_city_code()).strip().upper()
        city = await db.scalar(select(City).where(City.code == city_code, City.is_active.is_(True)))
        if city is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Unknown city code: {city_code}",
            )

        role = await db.scalar(select(Role).where(Role.name == payload.role))
        if role is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Role configuration missing",
            )

        ward_id: uuid.UUID | None = None
        if payload.ward_number is not None:
            ward_id = await db.scalar(
                select(Ward.id).where(
                    Ward.city_id == city.id, Ward.ward_number == payload.ward_number
                )
            )

        dept_id: uuid.UUID | None = None
        if payload.role == "worker":
            if not payload.department_code or not payload.employee_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="department_code and employee_id are required for worker signup",
                )
            dept_id = await db.scalar(
                select(Department.id).where(
                    Department.city_id == city.id,
                    Department.code == payload.department_code.strip().upper(),
                )
            )
            if dept_id is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Unknown department code: {payload.department_code}",
                )

        pref_lang = normalize_lang_code(payload.preferred_language) or city.default_language
        user = User(
            city_id=city.id,
            role_id=role.id,
            ward_id=ward_id,
            department_id=dept_id,
            username=clean_username,
            full_name=payload.full_name.strip(),
            phone=target if payload.channel == "sms" else None,
            email=target if payload.channel == "email" else None,
            password_hash=hash_secret(payload.password) if payload.password else None,
            preferred_language=pref_lang,
            account_state="pending_verification",
            employee_id=payload.employee_id.strip() if payload.employee_id else None,
            is_verified=False,
        )
        db.add(user)
        await db.flush()
        db.add(UserProfile(user_id=user.id, consent_dpdp_at=datetime.now(UTC)))
        await db.flush()
        user = await db.scalar(
            select(User)
            .options(selectinload(User.role), selectinload(User.profile))
            .where(User.id == user.id)
        )
        assert user is not None
        is_new_user = True
    else:
        if user.account_state in ("suspended", "deactivated"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Account is {user.account_state}",
            )

    client_ip = request.client.host if request.client else None
    return await _issue_session_tokens(
        user,
        device_info=payload.device_info,
        ip_address=client_ip,
        db=db,
        is_new_user=is_new_user,
    )


@router.post("/login", response_model=AuthTokenResponse, summary="Password login")
async def password_login(
    payload: PasswordLoginPayload,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    ident = payload.identifier.strip()
    ident_low = ident.lstrip("@").lower()
    phone_norm = normalize_target(ident, "sms")

    user = await db.scalar(
        select(User)
        .options(selectinload(User.role), selectinload(User.profile))
        .where(
            User.deleted_at.is_(None),
            or_(User.username == ident_low, User.email == ident_low, User.phone == phone_norm),
        )
    )
    if (
        user is None
        or not user.password_hash
        or not verify_secret(payload.password, user.password_hash)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    if user.account_state in ("suspended", "deactivated"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.account_state}",
        )

    client_ip = request.client.host if request.client else None
    return await _issue_session_tokens(
        user, device_info=payload.device_info, ip_address=client_ip, db=db
    )


@router.post("/refresh", response_model=AuthTokenResponse, summary="Rotate refresh token")
async def refresh_tokens(
    payload: RefreshPayload,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    try:
        decoded = decode_token(payload.refresh_token, expected_type="refresh")
        user_id = uuid.UUID(str(decoded["sub"]))
        sid = uuid.UUID(str(decoded["sid"]))
    except (ValueError, KeyError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        ) from exc

    sess = await db.scalar(select(Session).where(Session.id == sid, Session.user_id == user_id))
    if (
        sess is None
        or sess.revoked_at is not None
        or sess.expires_at <= datetime.now(UTC)
        or sess.refresh_token_hash != hash_token(payload.refresh_token)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session expired or revoked",
        )

    user = await db.scalar(
        select(User)
        .options(selectinload(User.role), selectinload(User.profile))
        .where(User.id == user_id, User.deleted_at.is_(None))
    )
    if user is None or user.account_state in ("suspended", "deactivated"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User unavailable",
        )

    new_refresh, new_exp = create_refresh_token(user_id=user.id, session_id=sess.id)
    sess.refresh_token_hash = hash_token(new_refresh)
    sess.expires_at = new_exp
    await db.commit()

    city_code: str | None = None
    if user.city_id:
        city_code = await db.scalar(select(City.code).where(City.id == user.city_id))

    access_token, expires_in = create_access_token(
        user_id=user.id,
        role=user.role.name if user.role else "citizen",
        account_state=user.account_state,
        lang=user.preferred_language,
        city_id=user.city_id,
        city_code=city_code,
        session_id=sess.id,
    )
    return AuthTokenResponse(
        access_token=access_token,
        refresh_token=new_refresh,
        expires_in=expires_in,
        is_new_user=False,
        user=await build_user_me_response(user, db),
    )


@router.post("/logout", summary="Revoke current session")
async def logout(
    payload: LogoutPayload | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    now = datetime.now(UTC)
    if payload and payload.refresh_token:
        token_hash = hash_token(payload.refresh_token)
        sess = await db.scalar(
            select(Session).where(
                Session.user_id == user.id,
                Session.refresh_token_hash == token_hash,
                Session.revoked_at.is_(None),
            )
        )
        if sess is not None:
            sess.revoked_at = now
    else:
        active = (
            await db.scalars(
                select(Session).where(Session.user_id == user.id, Session.revoked_at.is_(None))
            )
        ).all()
        for s in active:
            s.revoked_at = now
    await db.commit()
    return {"logged_out": True}


@router.get("/sessions", response_model=list[SessionSummary], summary="List device sessions")
async def list_sessions(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SessionSummary]:
    current_sid: str | None = None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        try:
            current_sid = decode_token(auth_header[7:].strip(), expected_type="access").get("sid")
        except ValueError:
            pass

    rows = (
        await db.scalars(
            select(Session)
            .where(Session.user_id == user.id)
            .order_by(Session.created_at.desc())
            .limit(20)
        )
    ).all()
    return [
        SessionSummary(
            id=r.id,
            device_info=r.device_info,
            ip_address=r.ip_address,
            created_at=r.created_at,
            expires_at=r.expires_at,
            revoked_at=r.revoked_at,
            is_current=str(r.id) == current_sid,
        )
        for r in rows
    ]


@router.delete("/sessions/{session_id}", summary="Revoke a specific device session")
async def revoke_session(
    session_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    sess = await db.scalar(
        select(Session).where(Session.id == session_id, Session.user_id == user.id)
    )
    if sess is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    if sess.revoked_at is None:
        sess.revoked_at = datetime.now(UTC)
        await db.commit()
    return {"revoked": True}
