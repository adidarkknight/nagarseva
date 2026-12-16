"""City, Zone, Ward (PostGIS), and Department models."""

from __future__ import annotations

import uuid

from geoalchemy2 import Geometry
from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class City(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Supported municipal corporation / city."""

    __tablename__ = "cities"

    code: Mapped[str] = mapped_column(String(16), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    civic_body: Mapped[str] = mapped_column(String(200), nullable=False)
    state: Mapped[str] = mapped_column(String(120), nullable=False)
    default_language: Mapped[str] = mapped_column(String(10), nullable=False, default="hi")
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="Asia/Kolkata")
    center_lat: Mapped[float] = mapped_column(Float, nullable=False)
    center_lng: Mapped[float] = mapped_column(Float, nullable=False)
    bbox: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    data_quality: Mapped[str] = mapped_column(String(32), nullable=False, default="synthetic")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    zones: Mapped[list[Zone]] = relationship(back_populates="city", cascade="all, delete-orphan")
    wards: Mapped[list[Ward]] = relationship(back_populates="city", cascade="all, delete-orphan")
    departments: Mapped[list[Department]] = relationship(
        back_populates="city", cascade="all, delete-orphan"
    )


class Zone(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Administrative zone within a city."""

    __tablename__ = "zones"
    __table_args__ = (UniqueConstraint("city_id", "code"),)

    city_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    city: Mapped[City] = relationship(back_populates="zones")
    wards: Mapped[list[Ward]] = relationship(back_populates="zone")


class Ward(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Municipal ward with PostGIS multipolygon boundary."""

    __tablename__ = "wards"
    __table_args__ = (
        UniqueConstraint("city_id", "ward_number"),
        Index("ix_wards_boundary_gist", "boundary", postgresql_using="gist"),
    )

    city_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    zone_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("zones.id", ondelete="SET NULL"), nullable=True, index=True
    )
    ward_number: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    boundary: Mapped[object] = mapped_column(
        Geometry(geometry_type="MULTIPOLYGON", srid=4326, spatial_index=False),
        nullable=False,
    )
    center_lat: Mapped[float] = mapped_column(Float, nullable=False)
    center_lng: Mapped[float] = mapped_column(Float, nullable=False)
    data_quality: Mapped[str] = mapped_column(String(32), nullable=False, default="synthetic")
    source_attribution: Mapped[str] = mapped_column(
        Text, nullable=False, default="Synthetic demo grid"
    )

    city: Mapped[City] = relationship(back_populates="wards")
    zone: Mapped[Zone | None] = relationship(back_populates="wards")


class Department(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """City-specific municipal department (e.g., Delhi Jal Board, BMC Hydraulic Engg)."""

    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("city_id", "code"),)

    city_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    name_i18n: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_water_wing: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    city: Mapped[City] = relationship(back_populates="departments")
