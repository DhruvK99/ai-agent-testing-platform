"""Unit tests for the transparent deterministic rule-based evaluator."""

from app.services.rule_evaluator import evaluate_response, not_evaluated_details


def test_expected_text_match_is_case_insensitive():
    result = evaluate_response("Hello World", "The agent says HELLO WORLD!")
    assert result["status"] == "passed"
    assert result["score"] == 100
    assert all(check["passed"] for check in result["checks"])


def test_expected_text_match_normalizes_whitespace():
    result = evaluate_response("order   number\n123", "Your order number 123 is ready")
    assert result["status"] == "passed"


def test_unmatched_expected_text_fails_with_zero_score():
    result = evaluate_response("expected phrase", "unrelated answer")
    assert result["status"] == "failed"
    assert result["score"] == 0
    assert result["checks"][-1]["passed"] is False
    assert "not found" in result["summary"].lower()


def test_empty_expected_output_fails_explicitly():
    result = evaluate_response("  ", "some useful response")
    assert result["status"] == "failed"
    assert result["score"] == 0
    assert result["checks"][1]["passed"] is False
    assert "no expected output" in result["summary"].lower()


def test_empty_actual_output_fails_explicitly():
    result = evaluate_response("expected", "  \n")
    assert result["status"] == "failed"
    assert result["checks"][0]["passed"] is False


def test_transport_failure_is_marked_not_evaluated():
    result = not_evaluated_details("Evaluation skipped")
    assert result["status"] == "not_evaluated"
    assert result["score"] is None
    assert result["checks"] == []
