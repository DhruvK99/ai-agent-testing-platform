"""Read-only runtime configuration, so the UI shows real values only."""

import os
from urllib.parse import urlparse

from fastapi import APIRouter

from app.schemas.config import PlatformConfigResponse
from app.services.gemini_evaluator import get_gemini_model, is_gemini_configured
from app.services.rule_evaluator import ENGINE_NAME, ENGINE_VERSION
from app.services.semantic_similarity_evaluator import (
    get_embedding_model,
    get_similarity_threshold,
)
from app.services.agent_connection import REQUEST_TIMEOUT_SECONDS
from app.services.test_run_executor import REQUEST_TIMEOUT_SECONDS as RUN_TIMEOUT_SECONDS

router = APIRouter(tags=["Configuration"])


def _database_driver() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        return "not configured"
    scheme = urlparse(url).scheme
    return scheme or "unknown"


@router.get("/config", response_model=PlatformConfigResponse)
def get_config():
    """Return the values the running backend actually uses."""
    return PlatformConfigResponse(
        rule_engine={"name": ENGINE_NAME, "version": ENGINE_VERSION},
        gemini={
            "configured": is_gemini_configured(),
            "model": get_gemini_model(),
        },
        semantic_similarity={
            "configured": is_gemini_configured(),
            "model": get_embedding_model(),
            "threshold": get_similarity_threshold(),
        },
        agent_request_timeout_seconds=REQUEST_TIMEOUT_SECONDS,
        test_case_timeout_seconds=RUN_TIMEOUT_SECONDS,
        database_driver=_database_driver(),
        test_run_execution="in-process background task: the run continues after the response and stops if the server restarts",
    )
