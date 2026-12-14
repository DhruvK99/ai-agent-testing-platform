from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.sql import func

from app.database.database import Base


class TestRun(Base):
    __tablename__ = "test_runs"

    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True)
    workflow_id = Column(Integer, ForeignKey("workflows.id", ondelete="SET NULL"), nullable=True, index=True)
    # Snapshots preserve readable history if an agent or workflow is deleted.
    agent_name = Column(String(255), nullable=False)
    workflow_name = Column(String(255), nullable=False)

    # queued -> running -> completed; failed means the run itself could not proceed.
    status = Column(String(30), nullable=False, default="queued", server_default="queued")
    total_tests = Column(Integer, nullable=False, default=0, server_default="0")
    completed_tests = Column(Integer, nullable=False, default=0, server_default="0")
    passed_count = Column(Integer, nullable=False, default=0, server_default="0")
    failed_count = Column(Integer, nullable=False, default=0, server_default="0")
    error_count = Column(Integer, nullable=False, default=0, server_default="0")

    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
