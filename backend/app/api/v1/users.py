"""User identity endpoints: username availability, /me, language preference, RBAC checks."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.auth import build_user_me_response, validate_username_format
from app.core.deps import get_current_user, require_approved_account, require_roles
from app.core.i18n import normalize_lang_code
from app.db.models import User
from app.db.session import get_db
from app.schemas.auth import (
    UpdateLanguagePayload,
    UserMeResponse,
    UsernameAvailableResponse,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.get(
    "/username-available",
    response_model=UsernameAvailableResponse,
    summary="Check whether a @username handle is valid and available",
)
async def check_username_available(
    username: str = Query(..., min_length=1, max_length=64),
    db: AsyncSession = Depends(get_db),
) -> UsernameAvailableResponse:
    cleaned, fmt_err = validate_username_format(username)
    if fmt_err:
        return UsernameAvailableResponse(username=cleaned, available=False, reason=fmt_err)
    existing = await db.scalar(select(User.id).where(User.username == cleaned))
    if existing is not None:
        return UsernameAvailableResponse(
            username=cleaned, available=False, reason="Username is already taken."
        )
    return UsernameAvailableResponse(username=cleaned, available=True)


@router.get("/me", response_model=UserMeResponse, summary="Get authenticated user summary")
async def get_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    return await build_user_me_response(user, db)


@router.patch("/language", response_model=UserMeResponse, summary="Update preferred language")
async def update_my_language(
    payload: UpdateLanguagePayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    code = normalize_lang_code(payload.preferred_language)
    if not code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported language code",
        )
    user.preferred_language = code
    await db.commit()
    return await build_user_me_response(user, db)


@router.get(
    "/can-file",
    summary="Verify whether authenticated account passes verification gate",
)
async def check_can_file(
    user: User = Depends(require_approved_account),
) -> dict[str, str | bool]:
    return {"allowed": True, "username": user.username, "account_state": user.account_state}


@router.get(
    "/admin-ping",
    summary="RBAC guard probe for admin / super_admin roles",
)
async def admin_ping(
    user: User = Depends(require_roles("admin", "super_admin")),
) -> dict[str, str]:
    return {"status": "ok", "role": user.role.name}
