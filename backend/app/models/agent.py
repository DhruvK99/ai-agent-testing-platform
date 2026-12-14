from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean
from sqlalchemy.sql import func

from app.database.database import Base


class Agent(Base):
    __tablename__ = "agents"

    id = Column(Integer, primary_key=True, index=True)

    name = Column(String(255), nullable=False)

    description = Column(Text, nullable=True)

    # The URL of the agent's HTTP endpoint
    endpoint = Column(String(2048), nullable=False)

    # Authentication type: 'none', 'api_key', 'bearer_token'
    auth_type = Column(String(50), nullable=False, default="none")

    # Name of the header used to send the credential (e.g. 'Authorization', 'X-Api-Key').
    # Only relevant when auth_type is not 'none'.
    auth_header_name = Column(String(100), nullable=True)

    # Stored credential value (plaintext for this development prototype).
    # WARNING: This is NOT production-secure. Use a secrets manager in production.
    # Never returned in API responses — only a has_credentials boolean is exposed.
    credential = Column(Text, nullable=True)

    # JSON template for the request body. Must contain {{prompt}} as a placeholder.
    # Example: {"prompt": "{{prompt}}", "user_id": "usr_123"}
    request_template = Column(
        Text,
        nullable=False,
        default='{\n  "prompt": "{{prompt}}"\n}',
    )

    # Dot-separated path to extract the agent's text response from the JSON reply.
    # Example: "response" extracts resp["response"];
    #          "choices.0.message.content" extracts resp["choices"][0]["message"]["content"].
    response_path = Column(String(500), nullable=False, default="response")

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )
