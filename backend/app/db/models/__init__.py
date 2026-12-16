"""Export all ORM models for Alembic metadata discovery."""

from app.db.models.city import City, Department, Ward, Zone
from app.db.models.kyc import KycRecord
from app.db.models.taxonomy import AppConfig, Category, Subcategory
from app.db.models.user import OtpCode, Role, Session, User, UserProfile

__all__ = [
    "AppConfig",
    "Category",
    "City",
    "Department",
    "KycRecord",
    "OtpCode",
    "Role",
    "Session",
    "Subcategory",
    "User",
    "UserProfile",
    "Ward",
    "Zone",
]
