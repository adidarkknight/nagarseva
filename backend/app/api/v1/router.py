"""Root API v1 router aggregating feature sub-routers."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.admin import router as admin_router
from app.api.v1.assignments import router as assignments_router
from app.api.v1.auth import router as auth_router
from app.api.v1.cities import router as cities_router
from app.api.v1.complaints import router as complaints_router
from app.api.v1.health import router as health_router
from app.api.v1.kyc import router as kyc_router
from app.api.v1.media import router as media_router
from app.api.v1.officers import router as officers_router
from app.api.v1.sla import router as sla_router
from app.api.v1.users import router as users_router
from app.api.v1.workers import router as workers_router
from app.api.v1.ws import ws_router

api_v1_router = APIRouter()
api_v1_router.include_router(health_router)
api_v1_router.include_router(cities_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(users_router)
api_v1_router.include_router(kyc_router)
api_v1_router.include_router(admin_router)
api_v1_router.include_router(complaints_router)
api_v1_router.include_router(assignments_router)
api_v1_router.include_router(officers_router)
api_v1_router.include_router(workers_router)
api_v1_router.include_router(sla_router)
api_v1_router.include_router(media_router)
api_v1_router.include_router(ws_router)
