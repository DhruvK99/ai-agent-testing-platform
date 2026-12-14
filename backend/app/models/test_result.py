from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.sql import func

from app.database.database import Base


class TestResult(Base):
    __tablename__ = "test_results"

    id = Column(Integer, primary_key=True, index=True)
    test_run_id = Column(Integer, ForeignKey("test_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    # Keep a result even if the source test case is later deleted. Prompt and
    # expected output are snapshotted below for historical reproducibility.
    test_case_id = Column(Integer, ForeignKey("test_cases.id", ondelete="SET NULL"), nullable=True, index=True)
    test_case_name = Column(String(255), nullable=False)
    prompt = Column(Text, nullable=False)
    expected_output = Column(Text, nullable=False)
    actual_output = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="queued", server_default="queued")
    latency_ms = Column(Integer, nullable=True)
    http_status = Column(Integer, nullable=True)
    failure_reason = Column(Text, nullable=True)
    # Nullable so existing Milestone 3 records remain valid until re-run.
    evaluation_score = Column(Integer, nullable=True)
    evaluation_summary = Column(Text, nullable=True)
    evaluation_details = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
