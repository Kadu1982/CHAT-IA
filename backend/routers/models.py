from fastapi import APIRouter

from schemas import ModelInfo
from services.ollama_client import ollama_client

router = APIRouter(prefix="/api", tags=["models"])

TOOL_CAPABLE_HINTS = ("llama3", "qwen", "mistral", "gemma", "deepseek", "phi")


@router.get("/models", response_model=list[ModelInfo])
async def list_models() -> list[ModelInfo]:
    raw_models = await ollama_client.list_models()
    models: list[ModelInfo] = []
    for item in raw_models:
        name = item.get("name", "")
        lower = name.lower()
        supports_tools = any(hint in lower for hint in TOOL_CAPABLE_HINTS)
        models.append(
            ModelInfo(
                name=name,
                size=item.get("size"),
                modified_at=item.get("modified_at"),
                supports_tools=supports_tools,
            )
        )
    return models


@router.post("/models/{model_name:path}/load")
async def load_model(model_name: str) -> dict[str, str]:
    await ollama_client.preload_model(model_name)
    return {"status": "loaded", "model": model_name}
