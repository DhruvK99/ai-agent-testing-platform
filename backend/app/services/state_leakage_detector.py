"""Order-permutation detector for potential unwanted cross-test dependencies.

The detector compares the same test case's output across different preceding
histories. It reports potential order sensitivity, not proof of memory leakage:
model nondeterminism and server-side state that cannot be reset through a generic
HTTP endpoint may also affect observations.
"""

from __future__ import annotations

import hashlib
import json
import random
import time
from datetime import datetime, timezone
from itertools import permutations as all_permutations
from typing import Any, Callable, Iterable

import httpx
from sqlalchemy.orm import Session

from app.database.database import SessionLocal
from app.models.agent import Agent
from app.models.state_leakage_run import StateLeakageRun
from app.models.test_case import TestCase
from app.models.workflow import Workflow
from app.services.agent_connection import _build_headers, _extract_response
from app.services.rule_evaluator import evaluate_response
from app.services.test_run_executor import _make_payload
from app.utils.urls import validate_http_endpoint

REQUEST_TIMEOUT_SECONDS = 60.0
MAX_RESPONSE_BYTES = 1_000_000
MAX_TEST_CASES = 8


def generate_order_permutations(case_ids: Iterable[int], requested: int, seed: int = 0) -> list[list[int]]:
    """Return a bounded, unique set of test orders with stable first orders.

    The canonical order and its reverse are included when available; additional
    orders are deterministically shuffled. At most five permutations are used by
    the API, so this function never enumerates an unbounded factorial space.
    """
    ids = list(case_ids)
    if len(ids) < 2:
        raise ValueError("At least two test cases are required for order comparison.")
    if len(ids) > MAX_TEST_CASES:
        raise ValueError(f"State leakage analysis supports at most {MAX_TEST_CASES} test cases per workflow.")
    if requested < 2 or requested > 5:
        raise ValueError("Permutation count must be between 2 and 5.")

    orders: list[list[int]] = [ids[:], list(reversed(ids))]
    unique: list[list[int]] = []
    seen: set[tuple[int, ...]] = set()
    for order in orders:
        key = tuple(order)
        if key not in seen:
            unique.append(order)
            seen.add(key)

    rng = random.Random(seed)
    attempts = 0
    while len(unique) < requested and attempts < 300:
        candidate = ids[:]
        rng.shuffle(candidate)
        key = tuple(candidate)
        if key not in seen:
            unique.append(candidate)
            seen.add(key)
        attempts += 1

    # For two cases, there are only two distinct possible orders.
    return unique[:requested]


def normalize_output(value: str | None) -> str:
    return " ".join((value or "").casefold().split())


def output_fingerprint(value: str | None) -> str | None:
    normalized = normalize_output(value)
    if not normalized:
        return None
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def compare_observations(test_case_id: int, test_case_name: str, observations: list[dict[str, Any]]) -> dict[str, Any]:
    """Compare the same test across preceding histories, excluding transport errors."""
    valid = [item for item in observations if item.get("output_fingerprint") and item.get("status") in {"passed", "failed"}]
    output_variants = len({item["output_fingerprint"] for item in valid})
    outcome_variants = len({item["status"] for item in valid})
    can_compare = len(valid) >= 2
    order_sensitive = can_compare and (output_variants > 1 or outcome_variants > 1)

    if order_sensitive:
        explanation = (
            "The same test produced different normalized outputs or rule outcomes under different preceding test histories. "
            "This is order sensitivity and may indicate an unwanted state dependency; non-deterministic model behavior can also contribute."
        )
        status = "potential_leakage"
    elif can_compare:
        explanation = "The observed outputs and rule outcomes were stable across the tested preceding histories."
        status = "stable"
    else:
        explanation = "Fewer than two successful observations were available, so order sensitivity could not be assessed reliably."
        status = "inconclusive"

    return {
        "test_case_id": test_case_id,
        "test_case_name": test_case_name,
        "observation_count": len(observations),
        "successful_observations": len(valid),
        "output_variants": output_variants,
        "outcome_variants": outcome_variants,
        "order_sensitive": bool(order_sensitive),
        "potential_leakage": bool(order_sensitive),
        "status": status,
        "explanation": explanation,
        "observations": observations,
    }


async def _run_single_permutation(agent: Agent, cases_by_id: dict[int, TestCase], order: list[int], label: str) -> list[dict[str, Any]]:
    """Execute one order within a fresh HTTP client (cookies are not shared across orders)."""
    observations: list[dict[str, Any]] = []
    preceding_ids: list[int] = []
    preceding_names: list[str] = []
    endpoint = validate_http_endpoint(agent.endpoint)
    headers = _build_headers(agent)

    async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT_SECONDS, follow_redirects=False) as client:
        for position, case_id in enumerate(order):
            case = cases_by_id[case_id]
            started = time.perf_counter()
            status = "error"
            actual_output: str | None = None
            http_status: int | None = None
            latency_ms: int | None = None
            error_reason: str | None = None
            score: int | None = None
            fingerprint: str | None = None
            try:
                payload = _make_payload(agent, case.prompt)
                response = await client.post(endpoint, json=payload, headers=headers)
                latency_ms = max(0, round((time.perf_counter() - started) * 1000))
                http_status = response.status_code
                if not 200 <= response.status_code < 300:
                    error_reason = f"Agent endpoint returned HTTP {response.status_code}."
                elif len(response.content) > MAX_RESPONSE_BYTES:
                    error_reason = "Agent response exceeded the 1 MB response limit."
                else:
                    try:
                        data = response.json()
                        actual_output = _extract_response(data, agent.response_path)
                        evaluation = evaluate_response(case.expected_output, actual_output)
                        status = evaluation["status"]
                        score = evaluation["score"]
                        fingerprint = output_fingerprint(actual_output)
                    except (ValueError, json.JSONDecodeError):
                        error_reason = "Agent response was not valid JSON or the configured response path was unavailable."
            except httpx.TimeoutException:
                error_reason = f"Agent request timed out after {REQUEST_TIMEOUT_SECONDS:g} seconds."
            except (httpx.RequestError, ValueError):
                error_reason = "Could not execute this test against the configured agent endpoint. Check endpoint and request configuration."
            except Exception:
                # Do not persist arbitrary exception messages; they may include request data or secrets.
                error_reason = "Unexpected error while executing this observation."

            if status == "error" and error_reason is None:
                error_reason = "The observation could not be evaluated."
            observations.append({
                "test_case_id": case.id,
                "test_case_name": case.name,
                "permutation_label": label,
                "position": position + 1,
                "preceding_test_case_ids": preceding_ids[:],
                "preceding_test_case_names": preceding_names[:],
                "status": status,
                "http_status": http_status,
                "latency_ms": latency_ms if latency_ms is not None else max(0, round((time.perf_counter() - started) * 1000)),
                "score": score,
                "output_fingerprint": fingerprint,
                "output_preview": actual_output[:160] if actual_output else None,
                "error_reason": error_reason,
            })
            preceding_ids.append(case.id)
            preceding_names.append(case.name)
    return observations


async def execute_state_leakage_run(run_id: int, session_factory: Callable[[], Session] | None = None) -> None:
    """Execute a saved leakage analysis and persist an explainable report."""
    factory = session_factory or SessionLocal
    db: Session = factory()
    try:
        run = db.query(StateLeakageRun).filter(StateLeakageRun.id == run_id).first()
        if run is None:
            return
        run.status = "running"
        run.started_at = datetime.now(timezone.utc)
        db.commit()

        agent = db.query(Agent).filter(Agent.id == run.agent_id).first()
        workflow = db.query(Workflow).filter(Workflow.id == run.workflow_id).first()
        if agent is None or workflow is None:
            run.status = "failed"
            run.error_message = "The selected agent or workflow no longer exists."
            run.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        cases = db.query(TestCase).filter(TestCase.workflow_id == workflow.id).order_by(TestCase.id.asc()).all()
        if not 2 <= len(cases) <= MAX_TEST_CASES:
            run.status = "failed"
            run.error_message = f"The workflow must contain between 2 and {MAX_TEST_CASES} test cases."
            run.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        cases_by_id = {case.id: case for case in cases}
        orders = generate_order_permutations(
            [case.id for case in cases],
            run.permutations_requested,
            seed=run.id,
        )
        observations_by_case: dict[int, list[dict[str, Any]]] = {case.id: [] for case in cases}
        permutations_report: list[dict[str, Any]] = []

        for index, order in enumerate(orders, start=1):
            label = f"Order {index}"
            observed = await _run_single_permutation(agent, cases_by_id, order, label)
            for item in observed:
                observations_by_case[item["test_case_id"]].append(item)
            permutations_report.append({
                "label": label,
                "test_case_ids": order,
                "test_case_names": [cases_by_id[case_id].name for case_id in order],
            })
            run.permutations_completed = index
            db.commit()

        comparisons = [
            compare_observations(case.id, case.name, observations_by_case[case.id])
            for case in cases
        ]
        tests_analyzed = sum(1 for item in comparisons if item["successful_observations"] >= 2)
        order_sensitive_count = sum(1 for item in comparisons if item["order_sensitive"])
        potential_count = sum(1 for item in comparisons if item["potential_leakage"])
        details = {
            "method": "cross_test_order_permutation_v1",
            "permutations": permutations_report,
            "comparisons": comparisons,
            "limitations": [
                "This detects potential order sensitivity; it does not prove that persistent memory caused the variation.",
                "Non-deterministic agent responses can also vary between calls and may produce potential findings.",
                "Each permutation uses a fresh HTTP client to isolate client cookies, but a generic endpoint offers no universal way to reset server-side memory or external tool state.",
                "Use independent test cases only when they are expected to be independent; intentional memory or session behavior can be correct.",
            ],
            "client_session_isolated_per_permutation": True,
            "server_side_state_reset": False,
        }
        run.details = details
        run.permutations_completed = len(orders)
        run.tests_analyzed = tests_analyzed
        run.order_sensitive_count = order_sensitive_count
        run.potential_leakage_count = potential_count
        run.summary = (
            f"Analyzed {tests_analyzed} test cases across {len(orders)} unique execution orders; "
            f"{potential_count} showed potential order-sensitive behavior."
        )
        run.status = "completed"
        run.completed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:
        db.rollback()
        run = db.query(StateLeakageRun).filter(StateLeakageRun.id == run_id).first()
        if run is not None:
            run.status = "failed"
            run.error_message = "State leakage analysis could not be completed. Check the selected agent, workflow, and backend logs."
            run.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
