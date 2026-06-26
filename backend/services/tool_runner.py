import json
from typing import Any

from tools.registry import get_tool_by_name


async def execute_tool(name: str, arguments: dict[str, Any]) -> str:
    tool = get_tool_by_name(name)
    if not tool:
        return f"Ferramenta desconhecida: {name}"

    handler = tool["handler"]
    try:
        return await handler(**arguments)
    except Exception as exc:
        return f"Erro ao executar {name}: {exc}"


def parse_tool_arguments(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {"input": raw}
    return {}
