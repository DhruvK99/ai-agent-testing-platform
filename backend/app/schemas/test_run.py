from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

RunStatus = Literal["queued", "running", "completed", "failed"]
ResultStatus = Literal["queued", "running", "passed", "failed", "error"]


class TestRunCreate(BaseModel):
    agent_id: int = Field(gt=0)
    workflow_id: int = Field(gt=0)


class TestResultResponse(BaseModel):
    id: int
    test_run_id: int
    test_case_id: int | None
    test_case_name: str
    prompt: str
    expected_output: str
    actual_output: str | None
    status: ResultStatus
    latency_ms: int | None
    http_status: int | None
    failure_reason: str | None
    evaluation_score: int | None = None
    evaluation_summary: str | None = None
    evaluation_details: dict[str, Any] | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TestRunSummaryResponse(BaseModel):
    id: int
    agent_id: int | None
    agent_name: str
    workflow_id: int | None
    workflow_name: str
    status: RunStatus
    total_tests: int
    completed_tests: int
    passed_count: int
    failed_count: int
    error_count: int
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None


class TestRunDetailResponse(TestRunSummaryResponse):
    results: list[TestResultResponse]
