from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.models.test_case import TestCase
from app.models.workflow import Workflow
from app.schemas.test_case import (
    TestCaseCreate,
    TestCaseUpdate,
    TestCaseResponse,
)


router = APIRouter(
    tags=["Test Cases"]
)

@router.post(
    "/workflows/{workflow_id}/testcases",
    response_model=TestCaseResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_test_case(
    workflow_id: int,
    test_case: TestCaseCreate,
    db: Session = Depends(get_db),
):
    workflow = db.query(Workflow).filter(
        Workflow.id == workflow_id
    ).first()

    if not workflow:
        raise HTTPException(
            status_code=404,
            detail="Workflow not found"
        )

    new_test_case = TestCase(
        workflow_id=workflow_id,
        name=test_case.name,
        prompt=test_case.prompt,
        expected_output=test_case.expected_output,
        difficulty=test_case.difficulty,
        category=test_case.category,
    )

    db.add(new_test_case)
    db.commit()
    db.refresh(new_test_case)

    return new_test_case


@router.get(
    "/workflows/{workflow_id}/testcases",
    response_model=list[TestCaseResponse],
)
def get_test_cases(
    workflow_id: int,
    db: Session = Depends(get_db),
):
    workflow = db.query(Workflow).filter(
        Workflow.id == workflow_id
    ).first()

    if not workflow:
        raise HTTPException(
            status_code=404,
            detail="Workflow not found"
        )

    return db.query(TestCase).filter(
        TestCase.workflow_id == workflow_id
    ).all()


@router.get(
    "/testcases/{testcase_id}",
    response_model=TestCaseResponse,
)
def get_test_case(
    testcase_id: int,
    db: Session = Depends(get_db),
):
    test_case = db.query(TestCase).filter(
        TestCase.id == testcase_id
    ).first()

    if not test_case:
        raise HTTPException(
            status_code=404,
            detail="Test case not found"
        )

    return test_case


@router.put(
    "/testcases/{testcase_id}",
    response_model=TestCaseResponse,
)
def update_test_case(
    testcase_id: int,
    test_case: TestCaseUpdate,
    db: Session = Depends(get_db),
):
    existing_test_case = db.query(TestCase).filter(
        TestCase.id == testcase_id
    ).first()

    if not existing_test_case:
        raise HTTPException(
            status_code=404,
            detail="Test case not found"
        )

    existing_test_case.name = test_case.name
    existing_test_case.prompt = test_case.prompt
    existing_test_case.expected_output = test_case.expected_output
    existing_test_case.difficulty = test_case.difficulty
    existing_test_case.category = test_case.category

    db.commit()
    db.refresh(existing_test_case)

    return existing_test_case


@router.delete(
    "/testcases/{testcase_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_test_case(
    testcase_id: int,
    db: Session = Depends(get_db),
):
    test_case = db.query(TestCase).filter(
        TestCase.id == testcase_id
    ).first()

    if not test_case:
        raise HTTPException(
            status_code=404,
            detail="Test case not found"
        )

    db.delete(test_case)
    db.commit()