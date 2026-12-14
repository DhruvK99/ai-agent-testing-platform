"""Background execution service for real AgentEval test runs."""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.database.database import SessionLocal
from app.models.agent import Agent
from app.models.test_result import TestResult
from app.models.test_run import TestRun
from app.services.agent_connection import _build_headers, _extract_response, _replace_prompt
from app.services.rule_evaluator import evaluate_response, not_evaluated_details
from app.utils.urls import validate_http_endpoint

# The customer support demo agent needs ~30 s per answer, so keep headroom.
REQUEST_TIMEOUT_SECONDS = 60.0
MAX_RESPONSE_BYTES = 1_000_000


@dataclass
class ExecutionOutcome:
    status: str
    actual_output: str | None
    latency_ms: int | None
    http_status: int | None
    failure_reason: str | None
    evaluation_score: int | None = None
    evaluation_summary: str | None = None
    evaluation_details: dict[str, Any] | None = None


def _make_payload(agent: Agent, prompt: str) -> Any:
    template = agent.request_template or ""
    if "{{prompt}}" not in template:
        raise ValueError("The agent request template is missing the {{prompt}} placeholder.")
    try:
        parsed = json.loads(template)
    except (TypeError, json.JSONDecodeError) as exc:
        raise ValueError("The agent request template is not valid JSON.") from exc
    return _replace_prompt(parsed, prompt)


def _execution_error(
    message: str,
    started: float,
    http_status: int | None = None,
) -> ExecutionOutcome:
    summary = "Evaluation was skipped because execution did not produce a valid response."
    return ExecutionOutcome(
        status="error",
        actual_output=None,
        latency_ms=max(0, round((time.perf_counter() - started) * 1000)),
        http_status=http_status,
        failure_reason=message,
        evaluation_score=None,
        evaluation_summary=summary,
        evaluation_details=not_evaluated_details(summary),
    )


async def _execute_one(
    client: httpx.AsyncClient,
    agent: Agent,
    result: TestResult,
) -> ExecutionOutcome:
    """Send one prompt and evaluate its response using the deterministic rule engine."""
    started = time.perf_counter()
    try:
        endpoint = validate_http_endpoint(agent.endpoint)
        payload = _make_payload(agent, result.prompt)
        headers = _build_headers(agent)
        response = await client.post(endpoint, json=payload, headers=headers)
        latency_ms = max(0, round((time.perf_counter() - started) * 1000))
        http_status = response.status_code

        if not 200 <= http_status < 300:
            if http_status in {401, 403}:
                reason = f"Agent endpoint rejected authentication (HTTP {http_status})."
            elif http_status == 429:
                reason = "Agent endpoint rate-limited this request (HTTP 429)."
            elif 300 <= http_status < 400:
                reason = f"Agent endpoint returned HTTP {http_status}; redirects are not followed."
            else:
                reason = f"Agent endpoint returned HTTP {http_status}."
            outcome = _execution_error(reason, started, http_status)
            outcome.latency_ms = latency_ms
            return outcome

        if len(response.content) > MAX_RESPONSE_BYTES:
            outcome = _execution_error("Agent response exceeded the 1 MB response limit.", started, http_status)
            outcome.latency_ms = latency_ms
            return outcome

        try:
            response_json = response.json()
        except (ValueError, json.JSONDecodeError):
            outcome = _execution_error("Agent endpoint returned a non-JSON response.", started, http_status)
            outcome.latency_ms = latency_ms
            return outcome

        try:
            actual_output = _extract_response(response_json, agent.response_path)
        except ValueError:
            outcome = _execution_error(
                "The configured response path was not found or did not contain text.", started, http_status
            )
            outcome.latency_ms = latency_ms
            return outcome

        evaluation = evaluate_response(result.expected_output, actual_output)
        passed = evaluation["status"] == "passed"
        return ExecutionOutcome(
            status="passed" if passed else "failed",
            actual_output=actual_output,
            latency_ms=latency_ms,
            http_status=http_status,
            failure_reason=None if passed else evaluation["summary"],
            evaluation_score=evaluation["score"],
            evaluation_summary=evaluation["summary"],
            evaluation_details=evaluation,
        )

    except httpx.TimeoutException:
        return _execution_error("The agent request timed out.", started)
    except (httpx.ConnectError, httpx.UnsupportedProtocol, httpx.InvalidURL):
        return _execution_error("Could not connect to the configured agent endpoint.", started)
    except httpx.RequestError:
        return _execution_error("The request failed before a valid HTTP response was received.", started)
    except ValueError as exc:
        # These validation messages are generated locally and never contain credentials.
        return _execution_error(str(exc), started)
    except Exception:
        # Do not store arbitrary exception details; they could contain request data.
        return _execution_error("An unexpected error occurred while executing this test.", started)


async def execute_test_run(test_run_id: int, session_factory=None) -> None:
    """Execute a queued run using a fresh DB session in a FastAPI background task.

    ``session_factory`` is an internal testing seam; production calls use SessionLocal.
    """
    factory = session_factory or SessionLocal
    db: Session = factory()
    try:
        run = db.query(TestRun).filter(TestRun.id == test_run_id).first()
        if run is None:
            return

        agent = db.query(Agent).filter(Agent.id == run.agent_id).first()
        if agent is None:
            run.status = "failed"
            run.error_message = "The selected agent no longer exists."
            run.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        run.status = "running"
        run.started_at = datetime.now(timezone.utc)
        db.commit()

        results = (
            db.query(TestResult)
            .filter(TestResult.test_run_id == run.id)
            .order_by(TestResult.id.asc())
            .all()
        )

        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS, follow_redirects=False) as client:
            for result in results:
                result.status = "running"
                db.commit()
                outcome = await _execute_one(client, agent, result)
                result.status = outcome.status
                result.actual_output = outcome.actual_output
                result.latency_ms = outcome.latency_ms
                result.http_status = outcome.http_status
                result.failure_reason = outcome.failure_reason
                result.evaluation_score = outcome.evaluation_score
                result.evaluation_summary = outcome.evaluation_summary
                result.evaluation_details = outcome.evaluation_details

                run.completed_tests += 1
                if outcome.status == "passed":
                    run.passed_count += 1
                elif outcome.status == "failed":
                    run.failed_count += 1
                else:
                    run.error_count += 1
                db.commit()

        run.status = "completed"
        run.completed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:
        db.rollback()
        run = db.query(TestRun).filter(TestRun.id == test_run_id).first()
        if run is not None:
            run.status = "failed"
            run.error_message = "The test run could not be completed because of an internal execution error."
            run.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
