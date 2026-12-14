from datetime import datetime

from pydantic import BaseModel


class TestCaseCreate(BaseModel):
    name: str
    prompt: str
    expected_output: str
    difficulty: str | None = None
    category: str | None = None


class TestCaseUpdate(BaseModel):
    name: str
    prompt: str
    expected_output: str
    difficulty: str | None = None
    category: str | None = None


class TestCaseResponse(BaseModel):
    id: int
    workflow_id: int
    name: str
    prompt: str
    expected_output: str
    difficulty: str | None
    category: str | None
    created_at: datetime
    updated_at: datetime | None

    class Config:
        from_attributes = True