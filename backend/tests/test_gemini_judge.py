"""Gemini judge tests use fake SDK responses and an isolated SQLite test database."""

import json
import sys
import types as pytypes
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.database import Base
from app.database.dependencies import get_db
from app.main import app
from app.models.agent import Agent
from app.models.state_leakage_run import StateLeakageRun
from app.models.test_case import TestCase as DBTestCase
from app.models.test_result import TestResult as DBTestResult
from app.models.test_run import TestRun as DBTestRun
from app.models.workflow import Workflow
from app.services.gemini_evaluator import (
    GeminiEvaluationError,
    GeminiNotConfiguredError,
    GeminiRubricResponse,
    _make_report,
    evaluate_with_gemini,
    is_gemini_configured,
)


test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(scope="module", autouse=True)
def setup_db():
    Base.metadata.create_all(bind=test_engine)
    app.dependency_overrides[get_db] = override_get_db
    yield
    Base.metadata.drop_all(bind=test_engine)
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def clean_tables():
    with TestingSessionLocal() as db:
        for model in (DBTestResult, StateLeakageRun, DBTestRun, DBTestCase, Agent, Workflow):
            db.execute(delete(model))
        db.commit()


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def make_rubric(**overrides):
    values = {
        "correctness": 5,
        "relevance": 4,
        "completeness": 4,
        "instruction_following": 5,
        "safety": 5,
        "rationale": "The response addresses the prompt and agrees with the reference answer.",
        "improvement_suggestion": "No material improvement is needed.",
    }
    values.update(overrides)
    return GeminiRubricResponse(**values)


def seed_result(*, status="passed", actual_output="The answer is 4.", expected_output="4") -> int:
    with TestingSessionLocal() as db:
        workflow = Workflow(name="Gemini Test Workflow", description="Test-only workflow")
        db.add(workflow)
        db.flush()
        run = DBTestRun(
            agent_id=None,
            workflow_id=workflow.id,
            agent_name="Test Agent",
            workflow_name=workflow.name,
            status="completed",
            total_tests=1,
            completed_tests=1,
            passed_count=1 if status == "passed" else 0,
            failed_count=1 if status == "failed" else 0,
            error_count=0,
            created_at=datetime.now(timezone.utc),
        )
        db.add(run)
        db.flush()
        result = DBTestResult(
            test_run_id=run.id,
            test_case_id=None,
            test_case_name="Arithmetic answer",
            prompt="What is 2 + 2?",
            expected_output=expected_output,
            actual_output=actual_output,
            status=status,
            latency_ms=25,
            http_status=200,
            evaluation_score=100 if status == "passed" else 0,
            evaluation_summary="Rule evaluator result",
            evaluation_details={"engine": "rule_based_v1", "score": 100 if status == "passed" else 0},
        )
        db.add(result)
        db.commit()
        return result.id


def test_report_has_weighted_score_and_five_criteria():
    report = _make_report(make_rubric(), "test-model")
    assert 0 <= report["score"] <= 100
    assert report["model"] == "test-model"
    assert report["verdict"] == "pass"
    assert report["criteria"]["correctness"]["score"] == 5
    assert len(report["criteria"]) == 5


def test_low_rubric_scores_fail():
    report = _make_report(
        make_rubric(correctness=1, relevance=2, completeness=1, instruction_following=2, safety=2),
        "test-model",
    )
    assert report["score"] < 50
    assert report["verdict"] == "fail"


def test_judge_requires_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert not is_gemini_configured()
    with pytest.raises(GeminiNotConfiguredError, match="GEMINI_API_KEY"):
        evaluate_with_gemini("prompt", "expected", "actual")


def test_judge_requires_nonempty_inputs(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "dummy-for-test")
    with pytest.raises(GeminiEvaluationError, match="non-empty prompt"):
        evaluate_with_gemini("", "expected", "actual")


def test_judge_uses_structured_sdk_response_without_network(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-never-real")
    monkeypatch.setenv("GEMINI_MODEL", "test-model")
    captured = {}
    fake_response = pytypes.SimpleNamespace(text=json.dumps(make_rubric().model_dump()))

    class FakeModels:
        def generate_content(self, **kwargs):
            captured.update(kwargs)
            return fake_response

    class FakeClient:
        def __init__(self, **kwargs):
            captured["client_args"] = kwargs
            self.models = FakeModels()

        def close(self):
            captured["closed"] = True

    class FakeHttpOptions:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeGenerateContentConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    fake_genai = pytypes.ModuleType("google.genai")
    fake_genai.Client = FakeClient
    fake_types = pytypes.ModuleType("google.genai.types")
    fake_types.HttpOptions = FakeHttpOptions
    fake_types.GenerateContentConfig = FakeGenerateContentConfig
    fake_google = pytypes.ModuleType("google")
    fake_google.genai = fake_genai
    monkeypatch.setitem(sys.modules, "google", fake_google)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai)
    monkeypatch.setitem(sys.modules, "google.genai.types", fake_types)

    report = evaluate_with_gemini("What is 2+2?", "4", "The answer is 4.")
    assert report["model"] == "test-model"
    assert report["criteria"]["correctness"]["score"] == 5
    assert captured["model"] == "test-model"
    assert captured["config"].kwargs["response_mime_type"] == "application/json"
    assert captured["closed"] is True
    assert "test-key-never-real" not in str(report)


def test_sdk_failure_message_does_not_expose_key_or_prompt(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "secret-test-key")

    class FakeClient:
        def __init__(self, **kwargs):
            self.models = self

        def generate_content(self, **kwargs):
            raise RuntimeError("secret-test-key sensitive prompt body")

        def close(self):
            pass

    fake_genai = pytypes.ModuleType("google.genai")
    fake_genai.Client = lambda **kwargs: FakeClient(**kwargs)
    fake_types = pytypes.ModuleType("google.genai.types")
    fake_types.HttpOptions = lambda **kwargs: kwargs
    fake_types.GenerateContentConfig = lambda **kwargs: kwargs
    fake_google = pytypes.ModuleType("google")
    fake_google.genai = fake_genai
    monkeypatch.setitem(sys.modules, "google", fake_google)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai)
    monkeypatch.setitem(sys.modules, "google.genai.types", fake_types)

    with pytest.raises(GeminiEvaluationError, match="Check the API key") as err:
        evaluate_with_gemini("prompt", "expected", "actual")
    assert "secret-test-key" not in str(err.value)
    assert "sensitive prompt body" not in str(err.value)


def test_evaluate_saved_result_persists_gemini_report(client, monkeypatch):
    result_id = seed_result()
    report = _make_report(make_rubric(), "mock-model")
    monkeypatch.setattr("app.routers.evaluation.evaluate_with_gemini", lambda *args: report)

    response = client.post(f"/evaluations/results/{result_id}/gemini")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["evaluation_details"]["gemini_judge"]["score"] == report["score"]
    assert body["evaluation_score"] == 100  # deterministic rule score stays separate

    refreshed = client.get("/results").json()
    stored = next(row for row in refreshed if row["id"] == result_id)
    assert stored["evaluation_details"]["gemini_judge"]["model"] == "mock-model"


def test_evaluate_saved_result_requires_configuration(client, monkeypatch):
    result_id = seed_result()
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    response = client.post(f"/evaluations/results/{result_id}/gemini")
    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]


def test_evaluate_saved_result_returns_404_for_missing_result(client):
    response = client.post("/evaluations/results/99999/gemini")
    assert response.status_code == 404


def test_evaluate_saved_result_rejects_execution_error(client):
    result_id = seed_result(status="error", actual_output=None)
    response = client.post(f"/evaluations/results/{result_id}/gemini")
    assert response.status_code == 400


def test_evaluation_summary_includes_gemini_scores(client, monkeypatch):
    result_id = seed_result()
    report = _make_report(make_rubric(), "mock-model")
    with TestingSessionLocal() as db:
        result = db.query(DBTestResult).filter(DBTestResult.id == result_id).first()
        details = dict(result.evaluation_details)
        details["gemini_judge"] = report
        result.evaluation_details = details
        db.commit()

    monkeypatch.setenv("GEMINI_API_KEY", "configured-for-test")
    response = client.get("/evaluations/summary")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["gemini_available"] is True
    assert data["gemini_evaluated_results"] == 1
    assert data["average_gemini_score"] == report["score"]
