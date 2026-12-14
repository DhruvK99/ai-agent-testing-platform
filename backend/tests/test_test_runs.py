"""Integration tests for persisted test-run orchestration and execution."""

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.database import Base
from app.database.dependencies import get_db
from app.main import app
from app.models.agent import Agent
from app.models.test_case import TestCase as DBTestCase
from app.models.test_result import TestResult as DBTestResult
from app.models.test_run import TestRun as DBTestRun
from app.models.workflow import Workflow as DBWorkflow
from app.services.test_run_executor import execute_test_run as execute_test_run_service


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
        db.execute(delete(DBTestResult))
        db.execute(delete(DBTestRun))
        db.execute(delete(DBTestCase))
        db.execute(delete(Agent))
        db.execute(delete(DBWorkflow))
        db.commit()


@pytest.fixture
def client(monkeypatch):
    # Run the real executor against the isolated SQLite test database rather
    # than the user's configured development database.
    async def test_db_executor(run_id: int):
        await execute_test_run_service(run_id, session_factory=TestingSessionLocal)

    monkeypatch.setattr("app.routers.test_run.execute_test_run", test_db_executor)
    with TestClient(app) as test_client:
        yield test_client


def seed_agent_workflow_case(client, *, expected="Agent reply: hello"):
    agent_resp = client.post(
        "/agents",
        json={
            "name": "Run Test Agent",
            "endpoint": "http://127.0.0.1:8001/chat",
            "auth_type": "none",
            "request_template": '{"prompt": "{{prompt}}"}',
            "response_path": "response",
        },
    )
    assert agent_resp.status_code == 201, agent_resp.text
    workflow_resp = client.post("/workflows", json={"name": "Run Test Workflow", "description": "For testing"})
    assert workflow_resp.status_code == 201, workflow_resp.text
    workflow_id = workflow_resp.json()["id"]
    case_resp = client.post(
        f"/workflows/{workflow_id}/testcases",
        json={"name": "Hello test", "prompt": "hello", "expected_output": expected},
    )
    assert case_resp.status_code == 201, case_resp.text
    return agent_resp.json()["id"], workflow_id


class FakeResponse:
    def __init__(self, status_code=200, payload=None, content=b'{"response":"Agent reply: hello"}'):
        self.status_code = status_code
        self._payload = payload if payload is not None else {"response": "Agent reply: hello"}
        self.content = content

    def json(self):
        return self._payload


def patch_http_post(monkeypatch, response=None, *, raise_error=None):
    async def fake_post(self, url, json=None, headers=None):
        if raise_error:
            raise raise_error
        return response or FakeResponse()

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)


def test_create_run_executes_and_persists_result(client, monkeypatch):
    patch_http_post(monkeypatch)
    agent_id, workflow_id = seed_agent_workflow_case(client)

    create_resp = client.post("/test-runs", json={"agent_id": agent_id, "workflow_id": workflow_id})
    assert create_resp.status_code == 202, create_resp.text
    run_id = create_resp.json()["id"]

    detail_resp = client.get(f"/test-runs/{run_id}")
    assert detail_resp.status_code == 200, detail_resp.text
    detail = detail_resp.json()
    assert detail["status"] == "completed"
    assert detail["total_tests"] == 1
    assert detail["completed_tests"] == 1
    assert detail["passed_count"] == 1
    assert detail["failed_count"] == 0
    assert detail["results"][0]["actual_output"] == "Agent reply: hello"
    assert detail["results"][0]["status"] == "passed"
    assert detail["results"][0]["http_status"] == 200
    assert detail["results"][0]["evaluation_score"] == 100
    assert detail["results"][0]["evaluation_details"]["engine_version"] == "rule_based_v1"


def test_expected_output_mismatch_is_recorded_as_failed(client, monkeypatch):
    patch_http_post(monkeypatch, FakeResponse(payload={"response": "This is unrelated"}))
    agent_id, workflow_id = seed_agent_workflow_case(client, expected="expected phrase")

    create_resp = client.post("/test-runs", json={"agent_id": agent_id, "workflow_id": workflow_id})
    assert create_resp.status_code == 202
    detail = client.get(f"/test-runs/{create_resp.json()['id']}").json()
    assert detail["status"] == "completed"
    assert detail["failed_count"] == 1
    assert detail["results"][0]["status"] == "failed"
    assert "not found" in detail["results"][0]["failure_reason"].lower()
    assert detail["results"][0]["evaluation_score"] == 0
    assert detail["results"][0]["evaluation_details"]["status"] == "failed"


def test_http_error_is_recorded_without_response_body(client, monkeypatch):
    patch_http_post(monkeypatch, FakeResponse(status_code=503, payload={"detail": "private upstream info"}))
    agent_id, workflow_id = seed_agent_workflow_case(client)

    create_resp = client.post("/test-runs", json={"agent_id": agent_id, "workflow_id": workflow_id})
    detail = client.get(f"/test-runs/{create_resp.json()['id']}").json()
    assert detail["error_count"] == 1
    assert detail["results"][0]["status"] == "error"
    assert detail["results"][0]["http_status"] == 503
    assert "private upstream info" not in str(detail)


def test_create_run_requires_existing_agent(client):
    workflow_resp = client.post("/workflows", json={"name": "A workflow", "description": ""})
    response = client.post("/test-runs", json={"agent_id": 9999, "workflow_id": workflow_resp.json()["id"]})
    assert response.status_code == 404
    assert response.json()["detail"] == "Agent not found"


def test_create_run_requires_existing_workflow(client):
    agent_resp = client.post(
        "/agents",
        json={"name": "Agent", "endpoint": "http://127.0.0.1:8001/chat", "auth_type": "none",
              "request_template": '{"prompt":"{{prompt}}"}', "response_path": "response"},
    )
    response = client.post("/test-runs", json={"agent_id": agent_resp.json()["id"], "workflow_id": 9999})
    assert response.status_code == 404
    assert response.json()["detail"] == "Workflow not found"


def test_create_run_rejects_workflow_without_cases(client):
    agent_resp = client.post(
        "/agents",
        json={"name": "Agent", "endpoint": "http://127.0.0.1:8001/chat", "auth_type": "none",
              "request_template": '{"prompt":"{{prompt}}"}', "response_path": "response"},
    )
    workflow_resp = client.post("/workflows", json={"name": "Empty workflow", "description": ""})
    response = client.post("/test-runs", json={"agent_id": agent_resp.json()["id"], "workflow_id": workflow_resp.json()["id"]})
    assert response.status_code == 400
    assert "no test cases" in response.json()["detail"].lower()


def test_get_run_results_endpoint(client, monkeypatch):
    patch_http_post(monkeypatch)
    agent_id, workflow_id = seed_agent_workflow_case(client)
    create_resp = client.post("/test-runs", json={"agent_id": agent_id, "workflow_id": workflow_id})
    run_id = create_resp.json()["id"]
    response = client.get(f"/test-runs/{run_id}/results")
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["test_case_name"] == "Hello test"


def test_get_missing_run_returns_404(client):
    response = client.get("/test-runs/99999")
    assert response.status_code == 404


def test_global_results_and_evaluation_summary_use_persisted_data(client, monkeypatch):
    patch_http_post(monkeypatch)
    agent_id, workflow_id = seed_agent_workflow_case(client)

    created = client.post("/test-runs", json={"agent_id": agent_id, "workflow_id": workflow_id})
    assert created.status_code == 202, created.text

    results_response = client.get("/results")
    assert results_response.status_code == 200, results_response.text
    rows = results_response.json()
    assert len(rows) == 1
    assert rows[0]["agent_name"] == "Run Test Agent"
    assert rows[0]["workflow_name"] == "Run Test Workflow"
    assert rows[0]["evaluation_score"] == 100

    summary_response = client.get("/evaluations/summary")
    assert summary_response.status_code == 200, summary_response.text
    summary = summary_response.json()
    assert summary["total_runs"] == 1
    assert summary["total_results"] == 1
    assert summary["evaluated_results"] == 1
    assert summary["passed_count"] == 1
    assert summary["failed_count"] == 0
    assert summary["pass_rate"] == 100.0
    assert summary["average_rule_score"] == 100.0
