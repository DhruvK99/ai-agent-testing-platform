"""API schemas for persisted state-leakage analysis runs."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


LeakageRunStatus = Literal["queued", "running", "completed", "failed"]


class StateLeakageRunCreate(BaseModel):
    agent_id: int = Field(gt=0)
    workflow_id: int = Field(gt=0)
    permutations: int = Field(default=3, ge=2, le=5)


class StateLeakageRunSummaryResponse(BaseModel):
    id: int
    agent_id: int | None
    workflow_id: int | None
    agent_name: str
    workflow_name: str
    status: LeakageRunStatus
    permutations_requested: int
    permutations_completed: int
    tests_analyzed: int
    order_sensitive_count: int
    potential_leakage_count: int
    summary: str | None
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None

    model_config = ConfigDict(from_attributes=True)


class StateLeakageRunDetailResponse(StateLeakageRunSummaryResponse):
    details: dict[str, Any] | None = None
