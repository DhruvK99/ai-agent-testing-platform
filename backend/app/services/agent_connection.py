"""Safe, bounded connectivity and response-format probe for configured agents."""

from __future__ import annotations

import json
import re
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from app.models.agent import Agent
from app.schemas.agent import AgentConnectionTestResponse, AgentConnectionStatus
from app.utils.urls import validate_http_endpoint

PROBE_PROMPT = (
    "This is a connectivity test from AgentEval. Reply with a brief confirmation "
    "that you received the test prompt."
)
# Slow demo and real agents legitimately take 30+ seconds to answer.
REQUEST_TIMEOUT_SECONDS = 45.0
_DEFAULT_API_KEY_HEADER = "X-Api-Key"
_DEFAULT_BEARER_HEADER = "Authorization"
_HEADER_NAME_RE = re.compile(r"[!#$%&'*+.^_`|~0-9A-Za-z-]+\Z")


def _replace_prompt(value: Any, prompt: str) -> Any:
    """Replace placeholders in parsed JSON values so quotes are escaped safely."""
    if isinstance(value, str):
        return value.replace("{{prompt}}", prompt)
    if isinstance(value, list):
        return [_replace_prompt(item, prompt) for item in value]
    if isinstance(value, dict):
        return {key: _replace_prompt(item, prompt) for key, item in value.items()}
    return value


def _extract_response(value: Any, path: str) -> str:
    """Extract a string-like value using dot notation and numeric list indices."""
    tokens = path.strip().split(".") if path and path.strip() else []
    if not tokens or any(not token for token in tokens):
        raise ValueError("Response path is empty or malformed")

    current = value
    for token in tokens:
        if isinstance(current, dict) and token in current:
            current = current[token]
        elif isinstance(current, list) and token.isdigit() and int(token) < len(current):
            current = current[int(token)]
        else:
            raise ValueError("Configured response path was not found")

    if isinstance(current, str) and current.strip():
        return current.strip()
    if isinstance(current, (int, float, bool)):
        return str(current)
    raise ValueError("Configured response path did not contain a non-empty text value")


def _build_headers(agent: Agent) -> dict[str, str]:
    headers: dict[str, str] = {"Accept": "application/json"}
    auth_type = (agent.auth_type or "none").lower()

    if auth_type == "none":
        return headers
    if auth_type not in {"api_key", "bearer_token"}:
        raise ValueError("The saved authentication type is not supported")
    if not agent.credential:
        raise ValueError("This agent requires a credential, but none is saved")

    if auth_type == "api_key":
        header_name = (agent.auth_header_name or _DEFAULT_API_KEY_HEADER).strip()
        header_value = agent.credential
    else:
        header_name = (agent.auth_header_name or _DEFAULT_BEARER_HEADER).strip()
        header_value = (
            f"Bearer {agent.credential}"
            if header_name.lower() == "authorization"
            else agent.credential
        )

    if not header_name or not _HEADER_NAME_RE.fullmatch(header_name):
        raise ValueError("The configured authentication header name is invalid")
    if "\r" in header_value or "\n" in header_value:
        raise ValueError("The saved credential contains invalid header characters")

    headers[header_name] = header_value
    return headers


def _result(
    *,
    success: bool,
    status: AgentConnectionStatus,
    message: str,
    request_started: float | None = None,
    http_status: int | None = None,
) -> AgentConnectionTestResponse:
    latency_ms = None
    if request_started is not None:
        latency_ms = max(0, round((time.perf_counter() - request_started) * 1000))
    return AgentConnectionTestResponse(
        success=success,
        status=status,
        message=message,
        latency_ms=latency_ms,
        http_status=http_status,
        tested_at=datetime.now(timezone.utc),
    )


async def test_agent_connection(agent: Agent) -> AgentConnectionTestResponse:
    """POST a harmless probe prompt and verify the configured response path.

    This is intentionally more meaningful than a generic HEAD/GET ping: it
    checks whether the saved inference endpoint accepts its configured request
    shape and returns a value at the configured response path. It may incur a
    small inference/API cost at the target service.
    """
    try:
        endpoint = validate_http_endpoint(agent.endpoint)
        if "{{prompt}}" not in (agent.request_template or ""):
            raise ValueError("Request template must contain the {{prompt}} placeholder")
        try:
            template_json = json.loads(agent.request_template)
        except (TypeError, json.JSONDecodeError) as exc:
            raise ValueError("Request template must be valid JSON") from exc
        payload = _replace_prompt(template_json, PROBE_PROMPT)
        headers = _build_headers(agent)
    except ValueError as exc:
        return _result(
            success=False,
            status="configuration_error",
            message=str(exc),
        )

    request_started = time.perf_counter()
    try:
        # Redirects are deliberately disabled to prevent silent forwarding of
        # credentials to another host. Private/localhost endpoints are allowed
        # for local development; public deployments need outbound allowlisting.
        async with httpx.AsyncClient(
            timeout=REQUEST_TIMEOUT_SECONDS,
            follow_redirects=False,
        ) as client:
            response = await client.post(endpoint, json=payload, headers=headers)
    except httpx.TimeoutException:
        return _result(
            success=False,
            status="timeout",
            message=f"The endpoint did not respond within {REQUEST_TIMEOUT_SECONDS:g} seconds.",
            request_started=request_started,
        )
    except (httpx.ConnectError, httpx.UnsupportedProtocol):
        return _result(
            success=False,
            status="unreachable",
            message="Could not connect to the endpoint. Check the URL, DNS, TLS certificate, and network access.",
            request_started=request_started,
        )
    except httpx.InvalidURL:
        return _result(
            success=False,
            status="configuration_error",
            message="The configured endpoint URL is invalid.",
            request_started=request_started,
        )
    except httpx.RequestError:
        return _result(
            success=False,
            status="unreachable",
            message="The request failed before a valid HTTP response was received.",
            request_started=request_started,
        )

    code = response.status_code
    if code in {401, 403}:
        return _result(
            success=False,
            status="authentication_error",
            message=f"The endpoint rejected the request (HTTP {code}). Check the authentication type, header, and credential.",
            request_started=request_started,
            http_status=code,
        )
    if code == 405:
        return _result(
            success=False,
            status="unsupported_method",
            message="The endpoint does not accept POST requests. Configure the agent URL to a prompt-inference endpoint.",
            request_started=request_started,
            http_status=code,
        )
    if code == 429:
        return _result(
            success=False,
            status="rate_limited",
            message="The endpoint rate-limited the probe (HTTP 429). Try again later or check the target service quota.",
            request_started=request_started,
            http_status=code,
        )
    if not 200 <= code < 300:
        if 300 <= code < 400:
            message = f"The endpoint returned HTTP {code}; redirects are not followed. Save the final endpoint URL instead."
        else:
            message = f"The endpoint returned HTTP {code}. Check the URL and endpoint configuration."
        return _result(
            success=False,
            status="http_error",
            message=message,
            request_started=request_started,
            http_status=code,
        )

    try:
        response_json = response.json()
    except (ValueError, json.JSONDecodeError):
        return _result(
            success=False,
            status="invalid_response",
            message=f"The endpoint returned HTTP {code}, but the body was not valid JSON.",
            request_started=request_started,
            http_status=code,
        )

    try:
        _extract_response(response_json, agent.response_path)
    except ValueError:
        return _result(
            success=False,
            status="invalid_response",
            message=f"The endpoint returned HTTP {code}, but the configured response path '{agent.response_path}' did not contain text. Check the Response Path setting.",
            request_started=request_started,
            http_status=code,
        )

    return _result(
        success=True,
        status="connected",
        message=f"The endpoint accepted the test prompt and returned a response at '{agent.response_path}'.",
        request_started=request_started,
        http_status=code,
    )
