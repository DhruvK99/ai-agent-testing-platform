from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.models.workflow import Workflow
from app.schemas.workflow import (
    WorkflowCreate,
    WorkflowUpdate,
    WorkflowResponse,
)

router = APIRouter(
    prefix="/workflows",
    tags=["Workflows"]
)


@router.post("",
    response_model=WorkflowResponse,
    status_code=status.HTTP_201_CREATED
)
def create_workflow(workflow: WorkflowCreate,db: Session = Depends(get_db)):

    db_workflow = Workflow(
        name=workflow.name,
        description=workflow.description
    )

    db.add(db_workflow)
    db.commit()
    db.refresh(db_workflow)

    return db_workflow

@router.get("",response_model=list[WorkflowResponse])
def get_workflows(
    db: Session = Depends(get_db)
):
    workflows = db.query(Workflow).all()

    return workflows

@router.get("/{workflow_id}",response_model=WorkflowResponse)
def get_workflow(
    workflow_id: int,
    db: Session = Depends(get_db)
):

    workflow = (
        db.query(Workflow)
        .filter(Workflow.id == workflow_id)
        .first()
    )

    if workflow is None:
        raise HTTPException(
            status_code=404,
            detail="Workflow not found"
        )

    return workflow

@router.put(
    "/{workflow_id}",
    response_model=WorkflowResponse
)
def update_workflow(
    workflow_id: int,
    workflow_data: WorkflowUpdate,
    db: Session = Depends(get_db)
):
    workflow = (
        db.query(Workflow)
        .filter(Workflow.id == workflow_id)
        .first()
    )

    if workflow is None:
        raise HTTPException(
            status_code=404,
            detail="Workflow not found"
        )

    workflow.name = workflow_data.name
    workflow.description = workflow_data.description

    db.commit()
    db.refresh(workflow)

    return workflow

@router.delete(
    "/{workflow_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_workflow(
    workflow_id: int,
    db: Session = Depends(get_db)
):
    workflow = (
        db.query(Workflow)
        .filter(Workflow.id == workflow_id)
        .first()
    )

    if workflow is None:
        raise HTTPException(
            status_code=404,
            detail="Workflow not found"
        )

    db.delete(workflow)
    db.commit()

