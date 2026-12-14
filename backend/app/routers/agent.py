from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.models.agent import Agent
from app.schemas.agent import (
    AgentConnectionTestResponse, AgentCreate, AgentUpdate, AgentResponse,
)
from app.services.agent_connection import test_agent_connection

router = APIRouter(
    prefix="/agents",
    tags=["Agents"],
)


def _get_agent_or_404(agent_id: int, db: Session) -> Agent:
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    return agent


@router.post(
    "",
    response_model=AgentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_agent(agent_data: AgentCreate, db: Session = Depends(get_db)):
    db_agent = Agent(
        name=agent_data.name,
        description=agent_data.description,
        endpoint=agent_data.endpoint,
        auth_type=agent_data.auth_type,
        auth_header_name=agent_data.auth_header_name,
        credential=agent_data.credential or None,
        request_template=agent_data.request_template,
        response_path=agent_data.response_path,
    )
    db.add(db_agent)
    db.commit()
    db.refresh(db_agent)
    return AgentResponse.from_orm_agent(db_agent)


@router.get("", response_model=list[AgentResponse])
def list_agents(db: Session = Depends(get_db)):
    agents = db.query(Agent).order_by(Agent.created_at.desc()).all()
    return [AgentResponse.from_orm_agent(a) for a in agents]


@router.post(
    "/{agent_id}/ping",
    response_model=AgentConnectionTestResponse,
    summary="Test an agent endpoint",
    description=(
        "Sends a small prompt using the saved request template and verifies "
        "that the configured response path is present. This makes a real "
        "inference request and may incur a small cost at the target service."
    ),
)
async def ping_agent(agent_id: int, db: Session = Depends(get_db)):
    agent = _get_agent_or_404(agent_id, db)
    return await test_agent_connection(agent)


@router.get("/{agent_id}", response_model=AgentResponse)
def get_agent(agent_id: int, db: Session = Depends(get_db)):
    agent = _get_agent_or_404(agent_id, db)
    return AgentResponse.from_orm_agent(agent)


@router.put("/{agent_id}", response_model=AgentResponse)
def update_agent(
    agent_id: int,
    agent_data: AgentUpdate,
    db: Session = Depends(get_db),
):
    agent = _get_agent_or_404(agent_id, db)

    if agent_data.name is not None:
        agent.name = agent_data.name
    if agent_data.description is not None:
        agent.description = agent_data.description
    if agent_data.endpoint is not None:
        agent.endpoint = agent_data.endpoint
    if agent_data.auth_type is not None:
        agent.auth_type = agent_data.auth_type
    if agent_data.auth_header_name is not None:
        agent.auth_header_name = agent_data.auth_header_name
    if agent_data.request_template is not None:
        agent.request_template = agent_data.request_template
    if agent_data.response_path is not None:
        agent.response_path = agent_data.response_path

    # Credential update logic:
    # - None (omitted)      → preserve existing credential
    # - "" (empty string)   → clear credential
    # - "<value>"           → replace with new value
    if agent_data.credential is not None:
        agent.credential = agent_data.credential if agent_data.credential != "" else None

    db.commit()
    db.refresh(agent)
    return AgentResponse.from_orm_agent(agent)


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_agent(agent_id: int, db: Session = Depends(get_db)):
    agent = _get_agent_or_404(agent_id, db)
    db.delete(agent)
    db.commit()
