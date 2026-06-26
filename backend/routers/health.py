from fastapi import APIRouter

from schemas import HealthResponse, ToolInfo
from services.ollama_client import ollama_client
from tools.registry import list_tools_info

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    from config import settings

    result = await ollama_client.health_check()
    return HealthResponse(
        status="ok" if result["reachable"] else "degraded",
        ollama_reachable=result["reachable"],
        ollama_url=settings.ollama_base_url,
        models_count=result["models_count"],
        detail=result["detail"],
    )


@router.get("/tools", response_model=list[ToolInfo])
def list_tools() -> list[ToolInfo]:
    return [ToolInfo(**tool) for tool in list_tools_info()]
