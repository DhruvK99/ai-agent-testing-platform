from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.models.agent import Agent
from app.models.test_case import TestCase
from app.models.test_result import TestResult
from app.models.test_run import TestRun
from app.models.workflow import Workflow
from app.schemas.test_run import (
    TestResultResponse,
    TestRunCreate,
    TestRunDetailResponse,
    TestRunSummaryResponse,
)
from app.services.test_run_executor import execute_test_run

router = APIRouter(prefix="/test-runs", tags=["Test Runs"])


def _summary(run: TestRun) -> dict:
    return {
        "id": run.id,
        "agent_id": run.agent_id,
        "agent_name": run.agent_name,
        "workflow_id": run.workflow_id,
        "workflow_name": run.workflow_name,
        "status": run.status,
        "total_tests": run.total_tests,
        "completed_tests": run.completed_tests,
        "passed_count": run.passed_count,
        "failed_count": run.failed_count,
        "error_count": run.error_count,
        "error_message": run.error_message,
        "created_at": run.created_at,
        "started_at": run.started_at,
        "completed_at": run.completed_at,
    }


def _get_run(run_id: int, db: Session) -> TestRun:
    run = db.query(TestRun).filter(TestRun.id == run_id).first()
    if run is None:
        raise HTTPException(status_code=404, detail="Test run not found")
    return run


@router.post("", response_model=TestRunSummaryResponse, status_code=status.HTTP_202_ACCEPTED)
def create_test_run(
    payload: TestRunCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    agent = db.query(Agent).filter(Agent.id == payload.agent_id).first()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")

    workflow = db.query(Workflow).filter(Workflow.id == payload.workflow_id).first()
    if workflow is None:
        raise HTTPException(status_code=404, detail="Workflow not found")

    test_cases = (
        db.query(TestCase)
        .filter(TestCase.workflow_id == workflow.id)
        .order_by(TestCase.id.asc())
        .all()
    )
    if not test_cases:
        raise HTTPException(status_code=400, detail="This workflow has no test cases to execute")

    run = TestRun(
        agent_id=agent.id,
        workflow_id=workflow.id,
        agent_name=agent.name,
        workflow_name=workflow.name,
        status="queued",
        total_tests=len(test_cases),
    )
    db.add(run)
    db.flush()

    for test_case in test_cases:
        db.add(
            TestResult(
                test_run_id=run.id,
                test_case_id=test_case.id,
                test_case_name=test_case.name,
                prompt=test_case.prompt,
                expected_output=test_case.expected_output,
                status="queued",
            )
        )

    db.commit()
    db.refresh(run)

    response = TestRunSummaryResponse(**_summary(run))
    background_tasks.add_task(execute_test_run, run.id)
    return response


@router.get("", response_model=list[TestRunSummaryResponse])
def list_test_runs(db: Session = Depends(get_db)):
    rows = (
        db.query(TestRun)
        .order_by(TestRun.created_at.desc(), TestRun.id.desc())
        .all()
    )
    return [TestRunSummaryResponse(**_summary(run)) for run in rows]


@router.get("/{run_id}", response_model=TestRunDetailResponse)
def get_test_run(run_id: int, db: Session = Depends(get_db)):
    run = _get_run(run_id, db)
    results = (
        db.query(TestResult)
        .filter(TestResult.test_run_id == run_id)
        .order_by(TestResult.id.asc())
        .all()
    )
    return TestRunDetailResponse(
        **_summary(run),
        results=[TestResultResponse.model_validate(result) for result in results],
    )


@router.get("/{run_id}/results", response_model=list[TestResultResponse])
def get_test_run_results(run_id: int, db: Session = Depends(get_db)):
    exists = db.query(TestRun.id).filter(TestRun.id == run_id).first()
    if exists is None:
        raise HTTPException(status_code=404, detail="Test run not found")
    results = (
        db.query(TestResult)
        .filter(TestResult.test_run_id == run_id)
        .order_by(TestResult.id.asc())
        .all()
    )
    return results
