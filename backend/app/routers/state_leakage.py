"""Endpoints for running and reviewing Cross-Test State Leakage analysis."""

from math import factorial

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.models.agent import Agent
from app.models.state_leakage_run import StateLeakageRun
from app.models.test_case import TestCase
from app.models.workflow import Workflow
from app.schemas.state_leakage import (
    StateLeakageRunCreate,
    StateLeakageRunDetailResponse,
    StateLeakageRunSummaryResponse,
)
from app.services.state_leakage_detector import MAX_TEST_CASES, execute_state_leakage_run

router = APIRouter(prefix="/state-leakage", tags=["Cross-Test State Leakage"])


@router.post("/runs", response_model=StateLeakageRunSummaryResponse, status_code=status.HTTP_202_ACCEPTED)
def create_state_leakage_run(
    payload: StateLeakageRunCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    agent = db.query(Agent).filter(Agent.id == payload.agent_id).first()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    workflow = db.query(Workflow).filter(Workflow.id == payload.workflow_id).first()
    if workflow is None:
        raise HTTPException(status_code=404, detail="Workflow not found")

    test_count = db.query(TestCase).filter(TestCase.workflow_id == workflow.id).count()
    if test_count < 2:
        raise HTTPException(status_code=400, detail="State leakage analysis requires at least 2 test cases in the selected workflow.")
    if test_count > MAX_TEST_CASES:
        raise HTTPException(status_code=400, detail=f"State leakage analysis supports at most {MAX_TEST_CASES} test cases per workflow to bound API usage.")

    run = StateLeakageRun(
        agent_id=agent.id,
        workflow_id=workflow.id,
        agent_name=agent.name,
        workflow_name=workflow.name,
        status="queued",
        # Do not promise more unique orders than n! permits (e.g. 2 tests have 2 orders).
        permutations_requested=min(payload.permutations, factorial(test_count)),
        permutations_completed=0,
        tests_analyzed=0,
        order_sensitive_count=0,
        potential_leakage_count=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    response = StateLeakageRunSummaryResponse.model_validate(run)
    background_tasks.add_task(execute_state_leakage_run, run.id)
    return response


@router.get("/runs", response_model=list[StateLeakageRunSummaryResponse])
def list_state_leakage_runs(
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return (
        db.query(StateLeakageRun)
        .order_by(StateLeakageRun.created_at.desc(), StateLeakageRun.id.desc())
        .limit(limit)
        .all()
    )


@router.get("/runs/{run_id}", response_model=StateLeakageRunDetailResponse)
def get_state_leakage_run(run_id: int, db: Session = Depends(get_db)):
    run = db.query(StateLeakageRun).filter(StateLeakageRun.id == run_id).first()
    if run is None:
        raise HTTPException(status_code=404, detail="State leakage run not found")
    return run
