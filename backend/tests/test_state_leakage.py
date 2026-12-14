"""Tests for permutation generation, comparison logic, and persisted leakage reports."""

import asyncio
import json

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
from app.models.state_leakage_run import StateLeakageRun
from app.models.test_case import TestCase as DBTestCase
from app.models.test_run import TestRun as DBTestRun
from app.models.test_result import TestResult as DBTestResult
from app.models.workflow import Workflow as DBWorkflow
from app.services.state_leakage_detector import (
    compare_observations,
    execute_state_leakage_run,
    generate_order_permutations,
    output_fingerprint,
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
        db.execute(delete(StateLeakageRun))
        db.execute(delete(DBTestResult))
        db.execute(delete(DBTestRun))
        db.execute(delete(DBTestCase))
        db.execute(delete(Agent))
        db.execute(delete(DBWorkflow))
        db.commit()


@pytest.fixture
def client(monkeypatch):
    async def test_db_executor(run_id: int):
        await execute_state_leakage_run(run_id, session_factory=TestingSessionLocal)

    monkeypatch.setattr("app.routers.state_leakage.execute_state_leakage_run", test_db_executor)
    with TestClient(app) as test_client:
        yield test_client


class FakeResponse:
    def __init__(self, payload, status_code=200):
        self.status_code = status_code
        self._payload = payload
        self.content = json.dumps(payload).encode("utf-8")

    def json(self):
        return self._payload


def test_permutation_generation_returns_unique_bounded_orders():
    orders = generate_order_permutations([10, 20, 30, 40], 5, seed=21)
    assert len(orders) == 5
    assert len({tuple(order) for order in orders}) == 5
    assert orders[0] == [10, 20, 30, 40]
    assert orders[1] == [40, 30, 20, 10]


def test_two_cases_only_have_two_unique_permutations():
    orders = generate_order_permutations([1, 2], 5, seed=99)
    assert orders == [[1, 2], [2, 1]]


def test_permutation_generation_rejects_too_many_cases():
    with pytest.raises(ValueError, match="at most"):
        generate_order_permutations(range(9), 3)


def test_output_fingerprint_normalizes_case_and_whitespace():
    assert output_fingerprint(" HELLO  world\n") == output_fingerprint("hello world")
    assert output_fingerprint("first") != output_fingerprint("second")


def test_compare_observations_marks_stable_output_as_stable():
    fingerprint = output_fingerprint("All good")
    compared = compare_observations(7, "Stable test", [
        {"status": "passed", "output_fingerprint": fingerprint},
        {"status": "passed", "output_fingerprint": fingerprint},
    ])
    assert compared["status"] == "stable"
    assert compared["potential_leakage"] is False


def test_compare_observations_flags_order_sensitive_output():
    compared = compare_observations(7, "Sensitive test", [
        {"status": "passed", "output_fingerprint": output_fingerprint("unknown")},
        {"status": "failed", "output_fingerprint": output_fingerprint("remembered value")},
    ])
    assert compared["status"] == "potential_leakage"
    assert compared["potential_leakage"] is True
    assert compared["output_variants"] == 2


def test_compare_observations_is_inconclusive_with_only_one_successful_observation():
    compared = compare_observations(7, "Incomplete test", [
        {"status": "passed", "output_fingerprint": output_fingerprint("answer")},
        {"status": "error", "output_fingerprint": None},
    ])
    assert compared["status"] == "inconclusive"
    assert compared["potential_leakage"] is False


def seed_agent_and_workflow(db):
    agent = Agent(
        name="Leakage Test Agent",
        endpoint="http://agent.test/chat",
        auth_type="none",
        request_template='{"prompt": "{{prompt}}"}',
        response_path="response",
    )
    workflow = DBWorkflow(name="Stateful Workflow", description="Test order sensitivity")
    db.add_all([agent, workflow])
    db.flush()
    db.add_all([
        DBTestCase(workflow_id=workflow.id, name="Set context", prompt="STORE: pearl", expected_output="stored"),
        DBTestCase(workflow_id=workflow.id, name="Independent recall", prompt="RECALL", expected_output="unknown"),
    ])
    db.commit()
    db.refresh(agent)
    db.refresh(workflow)
    return agent, workflow


def test_execute_state_leakage_run_persists_potential_finding(monkeypatch):
    with TestingSessionLocal() as db:
        agent, workflow = seed_agent_and_workflow(db)
        run = StateLeakageRun(
            agent_id=agent.id,
            workflow_id=workflow.id,
            agent_name=agent.name,
            workflow_name=workflow.name,
            status="queued",
            permutations_requested=2,
        )
        db.add(run)
        db.commit()
        run_id = run.id

    async def fake_post(self, url, json=None, headers=None):
        prompt = (json or {}).get("prompt", "")
        seen = getattr(self, "_agent_eval_test_memory", [])
        if prompt.startswith("STORE:"):
            seen.append(prompt.partition(":")[2].strip())
            self._agent_eval_test_memory = seen
            return FakeResponse({"response": "stored"})
        if prompt == "RECALL":
            return FakeResponse({"response": seen[-1] if seen else "unknown"})
        return FakeResponse({"response": "ok"})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    asyncio.run(execute_state_leakage_run(run_id, session_factory=TestingSessionLocal))

    with TestingSessionLocal() as db:
        completed = db.query(StateLeakageRun).filter(StateLeakageRun.id == run_id).one()
        assert completed.status == "completed"
        assert completed.permutations_completed == 2
        assert completed.potential_leakage_count == 1
        recall = next(item for item in completed.details["comparisons"] if item["test_case_name"] == "Independent recall")
        assert recall["potential_leakage"] is True
        assert completed.details["server_side_state_reset"] is False
        assert "does not prove" in " ".join(completed.details["limitations"])


def test_api_rejects_missing_agent(client):
    response = client.post("/state-leakage/runs", json={"agent_id": 999999, "workflow_id": 1, "permutations": 2})
    assert response.status_code == 404
    assert response.json()["detail"] == "Agent not found"


def test_api_rejects_workflow_with_fewer_than_two_test_cases(client):
    agent = client.post("/agents", json={
        "name": "One-case Agent", "endpoint": "http://agent.test/chat", "auth_type": "none",
        "request_template": '{"prompt": "{{prompt}}"}', "response_path": "response",
    }).json()
    workflow = client.post("/workflows", json={"name": "One Case", "description": ""}).json()
    client.post(f"/workflows/{workflow['id']}/testcases", json={
        "name": "Only case", "prompt": "hello", "expected_output": "hello",
    })
    response = client.post("/state-leakage/runs", json={
        "agent_id": agent["id"], "workflow_id": workflow["id"], "permutations": 2,
    })
    assert response.status_code == 400
    assert "at least 2" in response.json()["detail"]


def test_api_creates_and_persists_analysis_report(client, monkeypatch):
    agent = client.post("/agents", json={
        "name": "Stateful API Test Agent", "endpoint": "http://agent.test/chat", "auth_type": "none",
        "request_template": '{"prompt": "{{prompt}}"}', "response_path": "response",
    }).json()
    workflow = client.post("/workflows", json={"name": "Leakage API Workflow", "description": ""}).json()
    client.post(f"/workflows/{workflow['id']}/testcases", json={
        "name": "Set context", "prompt": "STORE: pearl", "expected_output": "stored",
    })
    client.post(f"/workflows/{workflow['id']}/testcases", json={
        "name": "Independent recall", "prompt": "RECALL", "expected_output": "unknown",
    })

    async def fake_post(self, url, json=None, headers=None):
        prompt = (json or {}).get("prompt", "")
        seen = getattr(self, "_agent_eval_test_memory", [])
        if prompt.startswith("STORE:"):
            seen.append(prompt.partition(":")[2].strip())
            self._agent_eval_test_memory = seen
            return FakeResponse({"response": "stored"})
        if prompt == "RECALL":
            return FakeResponse({"response": seen[-1] if seen else "unknown"})
        return FakeResponse({"response": "ok"})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    response = client.post("/state-leakage/runs", json={
        "agent_id": agent["id"], "workflow_id": workflow["id"], "permutations": 2,
    })
    assert response.status_code == 202, response.text
    run_id = response.json()["id"]
    detail = client.get(f"/state-leakage/runs/{run_id}")
    assert detail.status_code == 200, detail.text
    report = detail.json()
    assert report["status"] == "completed"
    assert report["permutations_completed"] == 2
    assert report["potential_leakage_count"] == 1
    assert report["details"]["server_side_state_reset"] is False


def test_api_validates_permutation_count(client):
    response = client.post("/state-leakage/runs", json={"agent_id": 1, "workflow_id": 1, "permutations": 100})
    assert response.status_code == 422
