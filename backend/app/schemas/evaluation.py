from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.schemas.test_run import TestResultResponse


class TestResultHistoryResponse(TestResultResponse):
    agent_name: str
    workflow_name: str
    run_status: str
    test_run_created_at: datetime


class EvaluationSummaryResponse(BaseModel):
    engine_name: str
    engine_version: str
    total_runs: int
    total_results: int
    evaluated_results: int
    passed_count: int
    failed_count: int
    error_count: int
    pass_rate: float | None
    average_rule_score: float | None
    average_latency_ms: float | None
    gemini_available: bool
    gemini_model: str
    gemini_evaluated_results: int
    average_gemini_score: float | None
    semantic_similarity_available: bool
    semantic_similarity_model: str
    semantic_similarity_threshold: float
    semantic_similarity_evaluated_results: int
    average_semantic_similarity: float | None

    model_config = ConfigDict(from_attributes=True)
