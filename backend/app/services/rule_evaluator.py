"""Deterministic, explainable evaluation rules for AgentEval's first evaluator.

This evaluator intentionally does not claim semantic, safety, or instruction-following
judgment. It checks that the configured expected output occurs in the agent response,
case-insensitively and with whitespace normalized.
"""

from __future__ import annotations

from typing import Any

ENGINE_NAME = "Rule-Based Expected-Text Evaluator"
ENGINE_VERSION = "rule_based_v1"


def _normalize(value: str | None) -> str:
    """Case-fold text and collapse whitespace for stable substring matching."""
    return " ".join((value or "").casefold().split())


def evaluate_response(expected_output: str | None, actual_output: str | None) -> dict[str, Any]:
    """Evaluate a successful agent response and return a persisted JSON-safe report."""
    expected = _normalize(expected_output)
    actual = _normalize(actual_output)
    response_present = bool(actual)
    expected_defined = bool(expected)
    expected_match = expected_defined and response_present and expected in actual

    checks = [
        {
            "name": "response_present",
            "label": "Response is not empty",
            "passed": response_present,
            "description": "The agent returned non-empty text.",
        },
        {
            "name": "expected_output_defined",
            "label": "Expected output is configured",
            "passed": expected_defined,
            "description": "The test case has a non-empty expected output to compare against.",
        },
        {
            "name": "expected_text_match",
            "label": "Expected text appears in response",
            "passed": bool(expected_match),
            "description": "Case-insensitive substring matching after whitespace normalization.",
        },
    ]

    if not response_present:
        summary = "The agent returned an empty response."
    elif not expected_defined:
        summary = "No expected output is configured, so this test cannot pass the expected-text rule."
    elif expected_match:
        summary = "The expected output was found in the agent response."
    else:
        summary = "Expected output text was not found in the actual response."

    passed = bool(expected_match)
    score = 100 if passed else 0
    return {
        "engine": ENGINE_NAME,
        "engine_version": ENGINE_VERSION,
        "status": "passed" if passed else "failed",
        "score": score,
        "summary": summary,
        "method": "case-insensitive expected-text substring match with normalized whitespace",
        "checks": checks,
        "limitations": [
            "This rule checks expected text only; it does not measure semantic equivalence.",
            "Safety, relevance, and instruction-following are not evaluated by this engine.",
        ],
    }


def not_evaluated_details(reason: str) -> dict[str, Any]:
    """Produce a transparent evaluation record when no valid response could be checked."""
    return {
        "engine": ENGINE_NAME,
        "engine_version": ENGINE_VERSION,
        "status": "not_evaluated",
        "score": None,
        "summary": reason,
        "method": "case-insensitive expected-text substring match with normalized whitespace",
        "checks": [],
        "limitations": ["No valid agent response was available for evaluation."],
    }
