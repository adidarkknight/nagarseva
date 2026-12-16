"""FastAPI application entrypoint."""

from __future__ import annotations

import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.health import health_check, readiness_check
from app.api.v1.router import api_v1_router
from app.api.v1.ws import ws_router
from app.core.city import extract_city_code
from app.core.config import settings
from app.core.i18n import resolve_language
from app.core.logging import configure_logging, get_logger
from app.db.session import dispose_engine

configure_logging(settings.LOG_LEVEL)
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Manage application startup and graceful shutdown."""
    logger.info(
        "app_startup",
        app_name=settings.APP_NAME,
        env=settings.ENV,
        demo_mode=settings.DEMO_MODE,
        default_city=settings.DEFAULT_CITY,
    )
    yield
    await dispose_engine()
    logger.info("app_shutdown", app_name=settings.APP_NAME)


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="Civic Services and Water Crisis Platform API",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def request_context_middleware(request: Request, call_next) -> Response:  # type: ignore[no-untyped-def]
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        city_code, _city_source = extract_city_code(request, allow_all=True)
        lang_ctx = resolve_language(
            explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
            accept_language=request.headers.get("Accept-Language"),
            city_code=city_code,
        )
        request.state.city_code = city_code
        request.state.lang_ctx = lang_ctx
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id, lang=lang_ctx.lang, city=city_code
        )
        start = time.perf_counter()
        try:
            response: Response = await call_next(request)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            logger.info(
                "http_request",
                method=request.method,
                path=request.url.path,
                duration_ms=duration_ms,
            )
            structlog.contextvars.clear_contextvars()
        response.headers["X-Request-ID"] = request_id
        response.headers["Content-Language"] = lang_ctx.lang
        response.headers["X-City"] = city_code
        return response

    application.include_router(api_v1_router, prefix="/api/v1")
    application.include_router(ws_router)

    # Root aliases for infrastructure probes (/health, /ready).
    application.add_api_route("/health", health_check, methods=["GET"], tags=["health"])
    application.add_api_route("/ready", readiness_check, methods=["GET"], tags=["health"])

    return application


app = create_app()
