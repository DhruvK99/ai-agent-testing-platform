"""
Tests for the Agent CRUD API and credential redaction.

Uses FastAPI's TestClient with an in-memory SQLite database to keep
tests isolated from both the development database and local files.
"""
import json

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.database import Base
from app.database.dependencies import get_db
from app.main import app

# ---------------------------------------------------------------------------
# In-memory SQLite test database
# ---------------------------------------------------------------------------
test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine,
)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(scope="module", autouse=True)
def setup_db():
    """Create all tables before any test in this module runs."""
    Base.metadata.create_all(bind=test_engine)
    app.dependency_overrides[get_db] = override_get_db
    yield
    Base.metadata.drop_all(bind=test_engine)
    app.dependency_overrides.clear()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


# ---------------------------------------------------------------------------
# Helper payload factories
# ---------------------------------------------------------------------------

def agent_payload(**overrides) -> dict:
    base = {
        "name": "Test Agent",
        "description": "A test agent",
        "endpoint": "https://api.example.com/v1/chat",
        "auth_type": "api_key",
        "auth_header_name": "X-Api-Key",
        "credential": "sk_test_supersecret",
        "request_template": '{"prompt": "{{prompt}}"}',
        "response_path": "answer",
    }
    base.update(overrides)
    return base


# ---------------------------------------------------------------------------
# Create
# ---------------------------------------------------------------------------

def test_create_agent_returns_201(client):
    resp = client.post("/agents", json=agent_payload())
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Test Agent"
    assert data["auth_type"] == "api_key"


def test_create_agent_credential_never_in_response(client):
    resp = client.post("/agents", json=agent_payload(credential="super_secret_key"))
    assert resp.status_code == 201
    data = resp.json()
    # The credential itself must NEVER appear in the response body.
    assert "credential" not in data
    assert "super_secret_key" not in str(data)
    # has_credentials must truthfully reflect that a credential is stored.
    assert data["has_credentials"] is True


def test_create_agent_without_credential_has_credentials_false(client):
    resp = client.post(
        "/agents",
        json=agent_payload(credential=None, auth_type="none"),
    )
    assert resp.status_code == 201
    assert resp.json()["has_credentials"] is False


def test_create_agent_missing_name_returns_422(client):
    payload = agent_payload()
    del payload["name"]
    resp = client.post("/agents", json=payload)
    assert resp.status_code == 422


def test_create_agent_blank_name_returns_422(client):
    resp = client.post("/agents", json=agent_payload(name="   "))
    assert resp.status_code == 422


def test_create_agent_invalid_url_returns_422(client):
    resp = client.post("/agents", json=agent_payload(endpoint="not-a-url"))
    assert resp.status_code == 422


def test_create_agent_bad_auth_type_returns_422(client):
    resp = client.post("/agents", json=agent_payload(auth_type="oauth2"))
    assert resp.status_code == 422


def test_create_agent_template_missing_placeholder_returns_422(client):
    resp = client.post(
        "/agents",
        json=agent_payload(request_template='{"message": "hello"}'),
    )
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# Read
# ---------------------------------------------------------------------------

def test_list_agents_returns_list(client):
    # Ensure at least one agent exists.
    client.post("/agents", json=agent_payload(name="List Test Agent"))
    resp = client.get("/agents")
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)
    assert len(resp.json()) >= 1


def test_list_agents_no_credentials_in_response(client):
    client.post("/agents", json=agent_payload(credential="another_secret"))
    resp = client.get("/agents")
    for a in resp.json():
        assert "credential" not in a
        assert "another_secret" not in str(a)


def test_get_agent_by_id(client):
    create_resp = client.post("/agents", json=agent_payload(name="GetById"))
    agent_id = create_resp.json()["id"]
    resp = client.get(f"/agents/{agent_id}")
    assert resp.status_code == 200
    assert resp.json()["id"] == agent_id
    assert resp.json()["name"] == "GetById"


def test_get_agent_no_credential_in_response(client):
    create_resp = client.post("/agents", json=agent_payload(credential="hidden_value"))
    agent_id = create_resp.json()["id"]
    resp = client.get(f"/agents/{agent_id}")
    assert "credential" not in resp.json()
    assert "hidden_value" not in str(resp.json())


def test_get_nonexistent_agent_returns_404(client):
    resp = client.get("/agents/99999")
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Update
# ---------------------------------------------------------------------------

def test_update_agent_name(client):
    create_resp = client.post("/agents", json=agent_payload(name="OldName"))
    agent_id = create_resp.json()["id"]
    resp = client.put(f"/agents/{agent_id}", json={"name": "NewName"})
    assert resp.status_code == 200
    assert resp.json()["name"] == "NewName"


def test_update_agent_preserves_credential_when_omitted(client):
    """Omitting credential in PUT must NOT erase the stored credential."""
    create_resp = client.post("/agents", json=agent_payload(credential="my_key"))
    agent_id = create_resp.json()["id"]
    # Update name only — no credential field supplied.
    update_resp = client.put(
        f"/agents/{agent_id}",
        json={"name": "Updated Name"},
    )
    assert update_resp.status_code == 200
    # has_credentials must still be True — credential was not erased.
    assert update_resp.json()["has_credentials"] is True


def test_update_agent_clears_credential_with_empty_string(client):
    """Passing credential="" explicitly clears the stored credential."""
    create_resp = client.post("/agents", json=agent_payload(credential="key_to_clear"))
    agent_id = create_resp.json()["id"]
    update_resp = client.put(
        f"/agents/{agent_id}",
        json={"credential": ""},
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["has_credentials"] is False


def test_update_agent_replaces_credential(client):
    create_resp = client.post("/agents", json=agent_payload(credential="old_key"))
    agent_id = create_resp.json()["id"]
    update_resp = client.put(
        f"/agents/{agent_id}",
        json={"credential": "new_key"},
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["has_credentials"] is True
    assert "new_key" not in str(update_resp.json())


def test_update_nonexistent_agent_returns_404(client):
    resp = client.put("/agents/99999", json={"name": "X"})
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Delete
# ---------------------------------------------------------------------------

def test_delete_agent_returns_204(client):
    create_resp = client.post("/agents", json=agent_payload(name="ToDelete"))
    agent_id = create_resp.json()["id"]
    del_resp = client.delete(f"/agents/{agent_id}")
    assert del_resp.status_code == 204


def test_delete_agent_then_get_returns_404(client):
    create_resp = client.post("/agents", json=agent_payload(name="ToDeleteAndGet"))
    agent_id = create_resp.json()["id"]
    client.delete(f"/agents/{agent_id}")
    get_resp = client.get(f"/agents/{agent_id}")
    assert get_resp.status_code == 404


def test_delete_nonexistent_agent_returns_404(client):
    resp = client.delete("/agents/99999")
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Connection-test helpers and tests
# ---------------------------------------------------------------------------

def patch_connection_http(monkeypatch, handler):
    """Route the service's outbound HTTP calls through an in-process mock."""
    from app.services import agent_connection

    real_async_client = httpx.AsyncClient

    def make_client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return real_async_client(*args, **kwargs)

    monkeypatch.setattr(agent_connection.httpx, "AsyncClient", make_client)


def test_agent_ping_sends_probe_and_returns_success(client, monkeypatch):
    observed = {}

    def handler(request):
        observed["method"] = request.method
        observed["payload"] = json.loads(request.content)
        observed["api_key"] = request.headers.get("X-Api-Key")
        return httpx.Response(200, json={"answer": "Hello from test agent"})

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()

    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    result = response.json()
    assert result["success"] is True
    assert result["status"] == "connected"
    assert result["http_status"] == 200
    assert result["latency_ms"] is not None
    assert result["latency_ms"] >= 0
    assert "accepted the test prompt" in result["message"]
    assert observed["method"] == "POST"
    assert "connectivity test" in observed["payload"]["prompt"].lower()
    assert observed["api_key"] == "sk_test_supersecret"
    assert "sk_test_supersecret" not in response.text


def test_agent_ping_supports_bearer_auth(client, monkeypatch):
    observed = {}

    def handler(request):
        observed["authorization"] = request.headers.get("Authorization")
        return httpx.Response(200, json={"answer": "ok"})

    patch_connection_http(monkeypatch, handler)
    created = client.post(
        "/agents",
        json=agent_payload(
            name="Bearer Agent",
            auth_type="bearer_token",
            auth_header_name="Authorization",
            credential="bearer-secret",
        ),
    ).json()

    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["success"] is True
    assert observed["authorization"] == "Bearer bearer-secret"
    assert "bearer-secret" not in response.text


def test_agent_ping_reports_timeout(client, monkeypatch):
    def handler(request):
        raise httpx.ReadTimeout("simulated timeout", request=request)

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "timeout"
    assert response.json()["success"] is False
    assert response.json()["latency_ms"] is not None


def test_agent_ping_reports_refused_connection(client, monkeypatch):
    def handler(request):
        raise httpx.ConnectError("simulated connection refusal", request=request)

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "unreachable"
    assert response.json()["success"] is False


def test_agent_ping_reports_authentication_rejection_without_leaking_credential(client, monkeypatch):
    def handler(request):
        return httpx.Response(401, json={"detail": "secret should not be echoed"})

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload(credential="private-key-value")).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "authentication_error"
    assert response.json()["http_status"] == 401
    assert "private-key-value" not in response.text
    assert "secret should not be echoed" not in response.text


def test_agent_ping_reports_unsupported_method(client, monkeypatch):
    def handler(request):
        return httpx.Response(405)

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "unsupported_method"
    assert response.json()["http_status"] == 405


def test_agent_ping_reports_rate_limit(client, monkeypatch):
    def handler(request):
        return httpx.Response(429)

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "rate_limited"


def test_agent_ping_reports_bad_json_response(client, monkeypatch):
    def handler(request):
        return httpx.Response(200, text="not json")

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "invalid_response"


def test_agent_ping_reports_missing_response_path(client, monkeypatch):
    def handler(request):
        return httpx.Response(200, json={"different": "value"})

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload(response_path="answer")).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "invalid_response"
    assert "Response Path" in response.json()["message"]


def test_agent_ping_does_not_follow_redirects(client, monkeypatch):
    calls = []

    def handler(request):
        calls.append(request.url.host)
        return httpx.Response(307, headers={"Location": "https://other.example.test/agent"})

    patch_connection_http(monkeypatch, handler)
    created = client.post("/agents", json=agent_payload()).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "http_error"
    assert calls == ["api.example.com"]
    assert "redirects are not followed" in response.json()["message"]


def test_agent_ping_missing_agent_returns_404(client):
    response = client.post("/agents/999999/ping")
    assert response.status_code == 404


def test_agent_ping_missing_required_credential_is_configuration_error(client, monkeypatch):
    def should_not_be_called(request):
        raise AssertionError("HTTP request should not be made without a required credential")

    patch_connection_http(monkeypatch, should_not_be_called)
    created = client.post(
        "/agents",
        json=agent_payload(auth_type="api_key", credential=None),
    ).json()
    response = client.post(f"/agents/{created['id']}/ping")

    assert response.status_code == 200
    assert response.json()["status"] == "configuration_error"
    assert response.json()["success"] is False


def test_agent_create_rejects_invalid_or_unsafe_urls(client):
    invalid_urls = [
        "ftp://example.com/agent",
        "http://",
        "https://user:password@example.com/agent",
        "https://example.com/agent?api_key=secret-value",
        "http://example.com/agent#fragment",
        "http://bad host/agent",
        "http://example.com:not-a-port/agent",
    ]
    for endpoint in invalid_urls:
        response = client.post("/agents", json=agent_payload(endpoint=endpoint))
        assert response.status_code == 422, f"Expected URL rejection for {endpoint!r}"


def test_agent_update_rejects_credential_embedded_in_endpoint(client):
    created = client.post("/agents", json=agent_payload()).json()
    response = client.put(
        f"/agents/{created['id']}",
        json={"endpoint": "https://user:pass@example.com/agent"},
    )
    assert response.status_code == 422
