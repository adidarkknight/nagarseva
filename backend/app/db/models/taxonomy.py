"""Complaint categories, subcategories, and application configuration models."""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Category(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Top-level complaint category with SLA, priority weight, and base points."""

    __tablename__ = "categories"

    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    name_i18n: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    default_department_code: Mapped[str] = mapped_column(String(64), nullable=False)
    priority_weight: Mapped[float] = mapped_column(Float, nullable=False, default=10.0)
    sla_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=48)
    base_points: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    subcategories: Mapped[list[Subcategory]] = relationship(
        back_populates="category", cascade="all, delete-orphan"
    )


class Subcategory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Complaint subcategory under a Category."""

    __tablename__ = "subcategories"
    __table_args__ = (UniqueConstraint("category_id", "code"),)

    category_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("categories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    name_i18n: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    sla_hours_override: Mapped[int | None] = mapped_column(Integer, nullable=True)
    severity_flag: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    category: Mapped[Category] = relationship(back_populates="subcategories")


class AppConfig(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Runtime-editable configuration (global when city_id is NULL, or city-scoped)."""

    __tablename__ = "app_config"
    __table_args__ = (
        UniqueConstraint("city_id", "key"),
        Index(
            "ix_app_config_global_key",
            "key",
            unique=True,
            postgresql_where=text("city_id IS NULL"),
        ),
    )

    city_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cities.id", ondelete="CASCADE"), nullable=True, index=True
    )
    key: Mapped[str] = mapped_column(String(128), nullable=False)
    value: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
