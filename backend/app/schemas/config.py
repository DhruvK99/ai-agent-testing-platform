from pydantic import BaseModel


class RuleEngineConfig(BaseModel):
    name: str
    version: str


class GeminiConfig(BaseModel):
    configured: bool
    model: str


class SemanticSimilarityConfig(BaseModel):
    configured: bool
    model: str
    threshold: float


class PlatformConfigResponse(BaseModel):
    rule_engine: RuleEngineConfig
    gemini: GeminiConfig
    semantic_similarity: SemanticSimilarityConfig
    agent_request_timeout_seconds: float
    test_case_timeout_seconds: float
    database_driver: str
    test_run_execution: str
