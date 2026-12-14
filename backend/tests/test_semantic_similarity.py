"""Unit and API tests for on-demand embedding-based semantic similarity."""

from datetime import datetime, timezone
import json
import sys
import types as pytypes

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
from app.services.semantic_similarity_evaluator import (
    DEFAULT_SIMILARITY_THRESHOLD,
    SemanticSimilarityError,
    SemanticSimilarityNotConfiguredError,
    _cosine_similarity,
    evaluate_semantic_similarity,
    get_similarity_threshold,
)


test_engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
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


def seed_result(*, status="passed", actual_output="Your reimbursement was approved.", expected_output="Your refund has been approved.") -> int:
    with TestingSessionLocal() as db:
        workflow = Workflow(name="Semantic Similarity Workflow", description="Test-only workflow")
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
            test_case_name="Refund wording",
            prompt="What happened to my refund?",
            expected_output=expected_output,
            actual_output=actual_output,
            status=status,
            latency_ms=20,
            http_status=200,
            evaluation_score=100 if status == "passed" else 0,
            evaluation_summary="Rule evaluator result",
            evaluation_details={"engine": "rule_based_v1"},
        )
        db.add(result)
        db.commit()
        return result.id


def install_fake_embedding_sdk(monkeypatch, vector_a, vector_b, captured=None, error=None):
    captured = captured if captured is not None else {}

    class FakeEmbeddingConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeHttpOptions:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeModels:
        def embed_content(self, **kwargs):
            captured.update(kwargs)
            if error is not None:
                raise error
            return pytypes.SimpleNamespace(embeddings=[
                pytypes.SimpleNamespace(values=vector_a),
                pytypes.SimpleNamespace(values=vector_b),
            ])

    class FakeClient:
        def __init__(self, **kwargs):
            captured["client_args"] = kwargs
            self.models = FakeModels()

        def close(self):
            captured["closed"] = True

    fake_genai = pytypes.ModuleType("google.genai")
    fake_genai.Client = FakeClient
    fake_types = pytypes.ModuleType("google.genai.types")
    fake_types.HttpOptions = FakeHttpOptions
    fake_types.EmbedContentConfig = FakeEmbeddingConfig
    fake_google = pytypes.ModuleType("google")
    fake_google.genai = fake_genai
    monkeypatch.setitem(sys.modules, "google", fake_google)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai)
    monkeypatch.setitem(sys.modules, "google.genai.types", fake_types)
    return captured


def test_cosine_similarity_identical_vectors_is_one():
    assert _cosine_similarity([1, 2, 3], [1, 2, 3]) == 1.0


def test_cosine_similarity_orthogonal_vectors_is_zero():
    assert _cosine_similarity([1, 0], [0, 1]) == 0.0


def test_cosine_similarity_opposite_vectors_is_minus_one():
    assert _cosine_similarity([1, 0], [-1, 0]) == -1.0


def test_cosine_similarity_rejects_invalid_vectors():
    with pytest.raises(SemanticSimilarityError, match="invalid vectors"):
        _cosine_similarity([], [])
    with pytest.raises(SemanticSimilarityError, match="invalid vectors"):
        _cosine_similarity([1, 2], [1])


def test_threshold_uses_default_for_invalid_configuration(monkeypatch):
    monkeypatch.setenv("SEMANTIC_SIMILARITY_THRESHOLD", "not-a-number")
    assert get_similarity_threshold() == DEFAULT_SIMILARITY_THRESHOLD
    monkeypatch.setenv("SEMANTIC_SIMILARITY_THRESHOLD", "2")
    assert get_similarity_threshold() == DEFAULT_SIMILARITY_THRESHOLD


def test_service_requires_key_and_nonempty_text(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(SemanticSimilarityNotConfiguredError, match="GEMINI_API_KEY"):
        evaluate_semantic_similarity("expected", "actual")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    with pytest.raises(SemanticSimilarityError, match="non-empty expected"):
        evaluate_semantic_similarity("  ", "actual")
    with pytest.raises(SemanticSimilarityError, match="non-empty actual"):
        evaluate_semantic_similarity("expected", " ")


def test_service_uses_semantic_similarity_task_and_returns_report(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-not-real")
    monkeypatch.setenv("GEMINI_EMBEDDING_MODEL", "test-embedding-model")
    monkeypatch.setenv("SEMANTIC_SIMILARITY_THRESHOLD", "0.82")
    captured = install_fake_embedding_sdk(monkeypatch, [1, 0], [0.9, 0.43589])

    report = evaluate_semantic_similarity("Your refund is approved.", "We've approved your reimbursement.")

    assert report["model"] == "test-embedding-model"
    assert report["similarity_score"] == 0.9
    assert report["threshold"] == 0.82
    assert report["verdict"] == "similar"
    assert captured["config"].kwargs["task_type"] == "SEMANTIC_SIMILARITY"
    assert captured["config"].kwargs["output_dimensionality"] == 768
    assert captured["closed"] is True
    assert "test-key-not-real" not in json.dumps(report)


def test_service_marks_low_similarity(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    install_fake_embedding_sdk(monkeypatch, [1, 0], [0, 1])
    report = evaluate_semantic_similarity("The refund is approved.", "The package is delayed.")
    assert report["similarity_score"] == 0.0
    assert report["verdict"] == "low_similarity"


def test_service_sanitizes_sdk_errors(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "secret-test-key")
    install_fake_embedding_sdk(monkeypatch, [1, 0], [1, 0], error=RuntimeError("secret-test-key prompt text"))
    with pytest.raises(SemanticSimilarityError, match="embedding model availability") as err:
        evaluate_semantic_similarity("expected", "actual")
    assert "secret-test-key" not in str(err.value)
    assert "prompt text" not in str(err.value)


def test_api_persists_similarity_report(client, monkeypatch):
    result_id = seed_result()
    report = {
        "provider": "Google Gemini Embeddings",
        "engine": "Gemini Embeddings Semantic Similarity",
        "engine_version": "semantic_similarity_v1",
        "model": "mock-embedding-model",
        "similarity_score": 0.8765,
        "threshold": 0.82,
        "verdict": "similar",
        "summary": "Similar meanings.",
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "limitations": ["Similarity is not proof of correctness."],
    }
    monkeypatch.setattr("app.routers.evaluation.evaluate_semantic_similarity", lambda *args: report)
    response = client.post(f"/evaluations/results/{result_id}/semantic-similarity")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["evaluation_details"]["semantic_similarity"]["similarity_score"] == 0.8765
    assert body["evaluation_score"] == 100  # existing rule score remains independent

    history = client.get("/results").json()
    stored = next(row for row in history if row["id"] == result_id)
    assert stored["evaluation_details"]["semantic_similarity"]["model"] == "mock-embedding-model"


def test_api_rejects_missing_result(client):
    response = client.post("/evaluations/results/99999/semantic-similarity")
    assert response.status_code == 404


def test_api_requires_actual_response(client):
    result_id = seed_result(status="error", actual_output=None)
    response = client.post(f"/evaluations/results/{result_id}/semantic-similarity")
    assert response.status_code == 400


def test_summary_includes_semantic_similarity_stats(client):
    result_id = seed_result()
    with TestingSessionLocal() as db:
        result = db.query(DBTestResult).filter(DBTestResult.id == result_id).first()
        details = dict(result.evaluation_details)
        details["semantic_similarity"] = {"similarity_score": 0.8765, "model": "test-embedding-model"}
        result.evaluation_details = details
        db.commit()

    response = client.get("/evaluations/summary")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["semantic_similarity_evaluated_results"] == 1
    assert body["average_semantic_similarity"] == 0.8765
    assert body["semantic_similarity_threshold"] == DEFAULT_SIMILARITY_THRESHOLD
