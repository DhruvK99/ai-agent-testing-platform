"""Persisted result APIs and an explicit, on-demand Gemini judge endpoint."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.models.test_result import TestResult
from app.models.test_run import TestRun
from app.schemas.evaluation import EvaluationSummaryResponse, TestResultHistoryResponse
from app.services.gemini_evaluator import (
    GeminiEvaluationError,
    GeminiNotConfiguredError,
    evaluate_with_gemini,
    get_gemini_model,
    is_gemini_configured,
)
from app.services.rule_evaluator import ENGINE_NAME, ENGINE_VERSION
from app.services.semantic_similarity_evaluator import (
    SemanticSimilarityError,
    SemanticSimilarityNotConfiguredError,
    evaluate_semantic_similarity,
    get_embedding_model,
    get_similarity_threshold,
)

router = APIRouter(tags=["Results and Evaluations"])


def _history_response(result: TestResult, run: TestRun) -> TestResultHistoryResponse:
    item = {
        column.name: getattr(result, column.name)
        for column in TestResult.__table__.columns
    }
    item.update(
        agent_name=run.agent_name,
        workflow_name=run.workflow_name,
        run_status=run.status,
        test_run_created_at=run.created_at,
    )
    return TestResultHistoryResponse(**item)


@router.get("/results", response_model=list[TestResultHistoryResponse])
def list_results(
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    """Return recent persisted results, including their parent run labels."""
    rows = (
        db.query(TestResult, TestRun)
        .join(TestRun, TestResult.test_run_id == TestRun.id)
        .order_by(TestRun.created_at.desc(), TestResult.id.desc())
        .limit(limit)
        .all()
    )
    return [_history_response(result, run) for result, run in rows]


@router.post("/evaluations/results/{result_id}/gemini", response_model=TestResultHistoryResponse)
def evaluate_result_with_gemini(result_id: int, db: Session = Depends(get_db)):
    """Run Gemini on a saved successful HTTP response and persist the judge report.

    This endpoint is explicit/on-demand to avoid API costs on every normal run.
    The existing rule score and pass/fail status are intentionally not changed.
    """
    result = db.query(TestResult).filter(TestResult.id == result_id).first()
    if result is None:
        raise HTTPException(status_code=404, detail="Test result not found")
    if result.status not in {"passed", "failed"} or not result.actual_output:
        raise HTTPException(
            status_code=400,
            detail="Gemini judging requires a completed test result with an actual agent response.",
        )
    if not result.prompt.strip() or not result.expected_output.strip():
        raise HTTPException(
            status_code=400,
            detail="Gemini judging requires a non-empty prompt and expected output.",
        )

    try:
        report = evaluate_with_gemini(result.prompt, result.expected_output, result.actual_output)
    except GeminiNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except GeminiEvaluationError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    details = dict(result.evaluation_details) if isinstance(result.evaluation_details, dict) else {}
    details["gemini_judge"] = report
    result.evaluation_details = details
    db.add(result)
    db.commit()
    db.refresh(result)

    run = db.query(TestRun).filter(TestRun.id == result.test_run_id).first()
    if run is None:
        # Normally prevented by the FK/cascade rules; keep the API error safe if
        # an inconsistent legacy database is encountered.
        raise HTTPException(status_code=404, detail="Parent test run not found")
    return _history_response(result, run)


@router.post("/evaluations/results/{result_id}/semantic-similarity", response_model=TestResultHistoryResponse)
def evaluate_result_semantic_similarity(result_id: int, db: Session = Depends(get_db)):
    """Compare expected and actual response meaning using embedding cosine similarity.

    This is an explicit action to avoid unexpected embedding API calls. Its
    score is stored separately and never changes the deterministic pass/fail result.
    """
    result = db.query(TestResult).filter(TestResult.id == result_id).first()
    if result is None:
        raise HTTPException(status_code=404, detail="Test result not found")
    if result.status not in {"passed", "failed"} or not result.actual_output:
        raise HTTPException(
            status_code=400,
            detail="Semantic similarity requires a completed test result with an actual agent response.",
        )
    if not result.expected_output.strip():
        raise HTTPException(
            status_code=400,
            detail="Semantic similarity requires a non-empty expected output.",
        )

    try:
        report = evaluate_semantic_similarity(result.expected_output, result.actual_output)
    except SemanticSimilarityNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except SemanticSimilarityError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    details = dict(result.evaluation_details) if isinstance(result.evaluation_details, dict) else {}
    details["semantic_similarity"] = report
    result.evaluation_details = details
    db.add(result)
    db.commit()
    db.refresh(result)

    run = db.query(TestRun).filter(TestRun.id == result.test_run_id).first()
    if run is None:
        raise HTTPException(status_code=404, detail="Parent test run not found")
    return _history_response(result, run)


@router.get("/evaluations/summary", response_model=EvaluationSummaryResponse)
def get_evaluation_summary(db: Session = Depends(get_db)):
    """Aggregate persisted rule results and any on-demand Gemini judge reports."""
    total_runs = db.query(func.count(TestRun.id)).scalar() or 0
    total_results = db.query(func.count(TestResult.id)).scalar() or 0
    evaluated_query = db.query(TestResult).filter(TestResult.evaluation_score.is_not(None))
    evaluated_results = evaluated_query.count()

    passed_count = db.query(func.count(TestResult.id)).filter(TestResult.status == "passed").scalar() or 0
    failed_count = db.query(func.count(TestResult.id)).filter(TestResult.status == "failed").scalar() or 0
    error_count = db.query(func.count(TestResult.id)).filter(TestResult.status == "error").scalar() or 0

    decided_count = passed_count + failed_count
    pass_rate = round((passed_count / decided_count) * 100, 1) if decided_count else None
    average_score = db.query(func.avg(TestResult.evaluation_score)).filter(
        TestResult.evaluation_score.is_not(None)
    ).scalar()
    average_latency = db.query(func.avg(TestResult.latency_ms)).filter(
        TestResult.latency_ms.is_not(None)
    ).scalar()

    gemini_scores: list[float] = []
    semantic_scores: list[float] = []
    for (details,) in db.query(TestResult.evaluation_details).all():
        if not isinstance(details, dict):
            continue
        judge_report = details.get("gemini_judge")
        if isinstance(judge_report, dict) and isinstance(judge_report.get("score"), (int, float)):
            gemini_scores.append(float(judge_report["score"]))
        similarity_report = details.get("semantic_similarity")
        if isinstance(similarity_report, dict) and isinstance(similarity_report.get("similarity_score"), (int, float)):
            semantic_scores.append(float(similarity_report["similarity_score"]))

    return EvaluationSummaryResponse(
        engine_name=ENGINE_NAME,
        engine_version=ENGINE_VERSION,
        total_runs=total_runs,
        total_results=total_results,
        evaluated_results=evaluated_results,
        passed_count=passed_count,
        failed_count=failed_count,
        error_count=error_count,
        pass_rate=pass_rate,
        average_rule_score=round(float(average_score), 1) if average_score is not None else None,
        average_latency_ms=round(float(average_latency), 1) if average_latency is not None else None,
        gemini_available=is_gemini_configured(),
        gemini_model=get_gemini_model(),
        gemini_evaluated_results=len(gemini_scores),
        average_gemini_score=round(sum(gemini_scores) / len(gemini_scores), 1) if gemini_scores else None,
        semantic_similarity_available=is_gemini_configured(),
        semantic_similarity_model=get_embedding_model(),
        semantic_similarity_threshold=get_similarity_threshold(),
        semantic_similarity_evaluated_results=len(semantic_scores),
        average_semantic_similarity=round(sum(semantic_scores) / len(semantic_scores), 4) if semantic_scores else None,
    )
