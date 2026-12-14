"""On-demand semantic similarity evaluation using Google's embedding API.

This compares expected and actual answer embeddings with cosine similarity.
It is separate from the rule pass/fail score and Gemini LLM-as-a-Judge report.
"""

from __future__ import annotations

import math
import os
from datetime import datetime, timezone
from typing import Any, Sequence

DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001"
DEFAULT_SIMILARITY_THRESHOLD = 0.82
ENGINE_NAME = "Gemini Embeddings Semantic Similarity"
ENGINE_VERSION = "semantic_similarity_v1"


class SemanticSimilarityNotConfiguredError(Exception):
    """Raised when the embedding API key is not configured."""


class SemanticSimilarityError(Exception):
    """Raised when similarity scoring cannot be completed safely."""


def get_embedding_model() -> str:
    return os.getenv("GEMINI_EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL).strip() or DEFAULT_EMBEDDING_MODEL


def get_similarity_threshold() -> float:
    """Return a configured cosine threshold, falling back for invalid values."""
    raw = os.getenv("SEMANTIC_SIMILARITY_THRESHOLD", str(DEFAULT_SIMILARITY_THRESHOLD)).strip()
    try:
        threshold = float(raw)
    except (TypeError, ValueError):
        return DEFAULT_SIMILARITY_THRESHOLD
    if not math.isfinite(threshold) or threshold < -1.0 or threshold > 1.0:
        return DEFAULT_SIMILARITY_THRESHOLD
    return threshold


def _cosine_similarity(vector_a: Sequence[float], vector_b: Sequence[float]) -> float:
    if not vector_a or not vector_b or len(vector_a) != len(vector_b):
        raise SemanticSimilarityError("The embedding service returned invalid vectors for similarity scoring.")
    try:
        a = [float(value) for value in vector_a]
        b = [float(value) for value in vector_b]
    except (TypeError, ValueError) as exc:
        raise SemanticSimilarityError("The embedding service returned non-numeric vector values.") from exc
    if not all(math.isfinite(value) for value in a + b):
        raise SemanticSimilarityError("The embedding service returned non-finite vector values.")
    norm_a = math.sqrt(sum(value * value for value in a))
    norm_b = math.sqrt(sum(value * value for value in b))
    if norm_a == 0 or norm_b == 0:
        raise SemanticSimilarityError("The embedding service returned an empty vector.")
    cosine = sum(x * y for x, y in zip(a, b)) / (norm_a * norm_b)
    # Floating-point rounding can produce an infinitesimal overshoot.
    return round(max(-1.0, min(1.0, cosine)), 4)


def _extract_vectors(response: Any) -> tuple[list[float], list[float]]:
    embeddings = getattr(response, "embeddings", None)
    if not isinstance(embeddings, (list, tuple)) or len(embeddings) < 2:
        raise SemanticSimilarityError("The embedding service did not return separate embeddings for both answers.")
    vectors: list[list[float]] = []
    for embedding in embeddings[:2]:
        values = getattr(embedding, "values", None)
        if not isinstance(values, (list, tuple)):
            raise SemanticSimilarityError("The embedding service returned an invalid embedding response.")
        vectors.append(list(values))
    return vectors[0], vectors[1]


def evaluate_semantic_similarity(expected_output: str, actual_output: str) -> dict[str, Any]:
    """Generate embeddings for the expected and actual answers and compare them.

    The call is explicit/on-demand. The raw expected/actual text is not copied
    into the report, and SDK errors are never forwarded directly to the caller.
    """
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise SemanticSimilarityNotConfiguredError(
            "Semantic similarity is not configured. Add GEMINI_API_KEY to backend/.env and restart the backend."
        )
    if not isinstance(expected_output, str) or not expected_output.strip():
        raise SemanticSimilarityError("Semantic similarity requires a non-empty expected output.")
    if not isinstance(actual_output, str) or not actual_output.strip():
        raise SemanticSimilarityError("Semantic similarity requires a non-empty actual response.")

    model = get_embedding_model()
    threshold = get_similarity_threshold()
    client = None
    try:
        from google import genai
        from google.genai import types
    except ImportError as exc:
        raise SemanticSimilarityNotConfiguredError(
            "The Google Gen AI SDK is not installed. Run: python -m pip install -r requirements.txt"
        ) from exc

    try:
        client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=30_000))
        response = client.models.embed_content(
            model=model,
            contents=[expected_output, actual_output],
            config=types.EmbedContentConfig(
                task_type="SEMANTIC_SIMILARITY",
                output_dimensionality=768,
            ),
        )
        expected_vector, actual_vector = _extract_vectors(response)
        score = _cosine_similarity(expected_vector, actual_vector)
        similar = score >= threshold
        return {
            "provider": "Google Gemini Embeddings",
            "engine": ENGINE_NAME,
            "engine_version": ENGINE_VERSION,
            "model": model,
            "similarity_score": score,
            "threshold": threshold,
            "verdict": "similar" if similar else "low_similarity",
            "summary": (
                "Expected and actual answers are semantically similar at the configured threshold."
                if similar
                else "Expected and actual answers have lower semantic similarity than the configured threshold. Review the response."
            ),
            "evaluated_at": datetime.now(timezone.utc).isoformat(),
            "limitations": [
                "Cosine similarity measures embedding-space closeness; it does not prove factual correctness, completeness, or safety.",
                "The threshold is a heuristic and should be calibrated using representative project test cases.",
                "The expected and actual answers are sent to Google Gemini Embeddings for this explicit evaluation.",
            ],
        }
    except SemanticSimilarityError:
        raise
    except Exception as exc:
        # Do not return raw SDK details; they may contain request text or secrets.
        raise SemanticSimilarityError(
            "Semantic similarity evaluation failed. Check embedding model availability, API quota, and network connection."
        ) from exc
    finally:
        if client is not None:
            close = getattr(client, "close", None)
            if callable(close):
                try:
                    close()
                except Exception:
                    pass
