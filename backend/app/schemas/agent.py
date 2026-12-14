from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

from app.utils.urls import validate_http_endpoint


# ---------------------------------------------------------------------------
# Input schemas
# ---------------------------------------------------------------------------

class AgentCreate(BaseModel):
    name: str
    description: str | None = None
    endpoint: str
    auth_type: str = "none"
    auth_header_name: str | None = None
    # Credential (API key / Bearer token value). Optional on create.
    # NEVER returned in responses.
    credential: str | None = None
    request_template: str = '{\n  "prompt": "{{prompt}}"\n}'
    response_path: str = "response"

    @field_validator("name")
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Agent name must not be blank")
        return v.strip()

    @field_validator("endpoint")
    @classmethod
    def endpoint_must_be_url(cls, v: str) -> str:
        return validate_http_endpoint(v)

    @field_validator("auth_type")
    @classmethod
    def valid_auth_type(cls, v: str) -> str:
        allowed = {"none", "api_key", "bearer_token"}
        if v not in allowed:
            raise ValueError(f"auth_type must be one of: {', '.join(sorted(allowed))}")
        return v

    @field_validator("request_template")
    @classmethod
    def template_has_placeholder(cls, v: str) -> str:
        if "{{prompt}}" not in v:
            raise ValueError("request_template must contain the {{prompt}} placeholder")
        return v


class AgentUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    endpoint: str | None = None
    auth_type: str | None = None
    auth_header_name: str | None = None
    # If omitted (None), the existing credential is preserved unchanged.
    # To explicitly clear a credential, pass an empty string "".
    credential: str | None = None
    request_template: str | None = None
    response_path: str | None = None

    @field_validator("name")
    @classmethod
    def name_not_empty(cls, v: str | None) -> str | None:
        if v is not None and not v.strip():
            raise ValueError("Agent name must not be blank")
        return v.strip() if v is not None else v

    @field_validator("endpoint")
    @classmethod
    def endpoint_must_be_url(cls, v: str | None) -> str | None:
        if v is None:
            return v
        return validate_http_endpoint(v)

    @field_validator("auth_type")
    @classmethod
    def valid_auth_type(cls, v: str | None) -> str | None:
        if v is None:
            return v
        allowed = {"none", "api_key", "bearer_token"}
        if v not in allowed:
            raise ValueError(f"auth_type must be one of: {', '.join(sorted(allowed))}")
        return v

    @field_validator("request_template")
    @classmethod
    def template_has_placeholder(cls, v: str | None) -> str | None:
        if v is not None and "{{prompt}}" not in v:
            raise ValueError("request_template must contain the {{prompt}} placeholder")
        return v


# ---------------------------------------------------------------------------
# Output schema — credential is NEVER included
# ---------------------------------------------------------------------------

class AgentResponse(BaseModel):
    id: int
    name: str
    description: str | None
    endpoint: str
    auth_type: str
    auth_header_name: str | None
    # True when a credential value is stored; the value itself is never returned.
    has_credentials: bool
    request_template: str
    response_path: str
    created_at: datetime
    updated_at: datetime | None

    model_config = ConfigDict(from_attributes=True)

    @classmethod
    def from_orm_agent(cls, agent: object) -> "AgentResponse":
        """Build a response from an ORM Agent, deriving has_credentials."""
        return cls(
            id=agent.id,
            name=agent.name,
            description=agent.description,
            endpoint=agent.endpoint,
            auth_type=agent.auth_type,
            auth_header_name=agent.auth_header_name,
            has_credentials=bool(agent.credential),
            request_template=agent.request_template,
            response_path=agent.response_path,
            created_at=agent.created_at,
            updated_at=agent.updated_at,
        )


# ---------------------------------------------------------------------------
# Agent connection-test result
# ---------------------------------------------------------------------------

AgentConnectionStatus = Literal[
    "connected",
    "configuration_error",
    "timeout",
    "unreachable",
    "authentication_error",
    "unsupported_method",
    "rate_limited",
    "invalid_response",
    "http_error",
]


class AgentConnectionTestResponse(BaseModel):
    """Result of a real prompt/response probe against a configured agent."""

    success: bool
    status: AgentConnectionStatus
    message: str
    latency_ms: int | None = None
    http_status: int | None = None
    tested_at: datetime

    model_config = ConfigDict(from_attributes=True)
