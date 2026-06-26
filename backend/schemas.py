from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ConversationSettings(BaseModel):
    temperature: float = 0.3
    top_p: float = 0.5
    num_ctx: int = 4096
    thinking: bool = True


class ConversationCreate(BaseModel):
    title: str = "Nova conversa"
    active_model: str = ""
    system_prompt: str = ""
    settings: ConversationSettings = Field(default_factory=ConversationSettings)
    enabled_tools: list[str] = Field(default_factory=list)


class ConversationUpdate(BaseModel):
    title: str | None = None
    active_model: str | None = None
    system_prompt: str | None = None
    settings: ConversationSettings | None = None
    enabled_tools: list[str] | None = None


class ConversationOut(BaseModel):
    id: str
    title: str
    active_model: str
    system_prompt: str
    settings: ConversationSettings
    enabled_tools: list[str]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class MessageOut(BaseModel):
    id: str
    conversation_id: str
    role: str
    content: str
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    tool_name: str = ""
    tool_call_id: str = ""
    model_used: str = ""
    metrics: dict[str, Any] | None = None
    created_at: datetime


class MessagePageOut(BaseModel):
    messages: list[MessageOut]
    total: int
    offset: int
    limit: int
    has_more: bool


class ChatRequest(BaseModel):
    conversation_id: str
    message: str


class ModelInfo(BaseModel):
    name: str
    size: int | None = None
    modified_at: str | None = None
    supports_tools: bool = True


class ToolInfo(BaseModel):
    name: str
    description: str
    parameters: dict[str, Any]
    enabled_by_default: bool = True
    dangerous: bool = False


class HealthResponse(BaseModel):
    status: str
    ollama_reachable: bool
    ollama_url: str
    models_count: int = 0
    detail: str = ""
