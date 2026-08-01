from datetime import UTC, datetime

from sqlalchemy import Column, DateTime, Integer, String

from app.database.database import Base


class Workflow(Base):
    __tablename__ = "workflows"

    id = Column(Integer, primary_key=True)

    name = Column(String, nullable=False)

    description = Column(String)

    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
    )