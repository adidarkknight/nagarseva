"""Export all ORM models for Alembic metadata discovery."""

from app.db.models.admin import AuditLog, Notification
from app.db.models.city import City, Department, Ward, Zone
from app.db.models.complaint import (
    Complaint,
    ComplaintEvent,
    ComplaintLink,
    ComplaintMedia,
    ComplaintSupport,
)
from app.db.models.kyc import KycRecord
from app.db.models.taxonomy import AppConfig, Category, Subcategory
from app.db.models.user import OtpCode, Role, Session, User, UserProfile

__all__ = [
    "AppConfig",
    "AuditLog",
    "Category",
    "City",
    "Complaint",
    "ComplaintEvent",
    "ComplaintLink",
    "ComplaintMedia",
    "ComplaintSupport",
    "Department",
    "KycRecord",
    "Notification",
    "OtpCode",
    "Role",
    "Session",
    "Subcategory",
    "User",
    "UserProfile",
    "Ward",
    "Zone",
]
