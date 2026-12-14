"""Persisted Cross-Test State Leakage analysis runs."""

from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.sql import func

from app.database.database import Base


class StateLeakageRun(Base):
    __tablename__ = "state_leakage_runs"

    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True)
    workflow_id = Column(Integer, ForeignKey("workflows.id", ondelete="SET NULL"), nullable=True, index=True)
    agent_name = Column(String(255), nullable=False)
    workflow_name = Column(String(255), nullable=False)

    status = Column(String(30), nullable=False, default="queued", server_default="queued", index=True)
    permutations_requested = Column(Integer, nullable=False, default=3, server_default="3")
    permutations_completed = Column(Integer, nullable=False, default=0, server_default="0")
    tests_analyzed = Column(Integer, nullable=False, default=0, server_default="0")
    order_sensitive_count = Column(Integer, nullable=False, default=0, server_default="0")
    potential_leakage_count = Column(Integer, nullable=False, default=0, server_default="0")

    summary = Column(Text, nullable=True)
    details = Column(JSON, nullable=True)
    error_message = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
