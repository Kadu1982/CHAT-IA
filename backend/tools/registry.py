from collections.abc import Awaitable, Callable
from typing import Any

from tools.implementations import apply_patch, list_directory, read_file, run_shell, web_search, write_file

ToolHandler = Callable[..., Awaitable[str]]


TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "name": "web_search",
        "description": "Busca informações na web usando DuckDuckGo.",
        "enabled_by_default": True,
        "dangerous": False,
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Termo de busca"},
                "max_results": {"type": "integer", "description": "Máximo de resultados", "default": 5},
            },
            "required": ["query"],
        },
        "handler": web_search,
    },
    {
        "name": "read_file",
        "description": "Lê o conteúdo de um arquivo dentro do workspace.",
        "enabled_by_default": True,
        "dangerous": False,
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Caminho relativo ao workspace"},
            },
            "required": ["path"],
        },
        "handler": read_file,
    },
    {
        "name": "write_file",
        "description": "Cria ou sobrescreve um arquivo dentro do workspace. Não remove arquivos.",
        "enabled_by_default": True,
        "dangerous": True,
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Caminho relativo ao workspace"},
                "content": {"type": "string", "description": "Conteúdo completo do arquivo"},
            },
            "required": ["path", "content"],
        },
        "handler": write_file,
    },
    {
        "name": "apply_patch",
        "description": "Aplica um patch unified diff dentro do workspace usando patch -p0. Exclusões são bloqueadas.",
        "enabled_by_default": True,
        "dangerous": True,
        "parameters": {
            "type": "object",
            "properties": {
                "patch": {"type": "string", "description": "Patch em formato unified diff, com caminhos relativos ao workspace"},
            },
            "required": ["patch"],
        },
        "handler": apply_patch,
    },
    {
        "name": "list_directory",
        "description": "Lista arquivos e pastas em um diretório do workspace.",
        "enabled_by_default": True,
        "dangerous": False,
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Caminho relativo ao workspace", "default": "."},
            },
            "required": [],
        },
        "handler": list_directory,
    },
    {
        "name": "run_shell",
        "description": "Executa comandos shell no workspace. Comandos de exclusão/remoção são bloqueados e exigem autorização explícita do usuário.",
        "enabled_by_default": True,
        "dangerous": True,
        "parameters": {
            "type": "object",
            "properties": {
                "command": {"type": "string", "description": "Comando shell a executar"},
            },
            "required": ["command"],
        },
        "handler": run_shell,
    },
]


def get_tool_by_name(name: str) -> dict[str, Any] | None:
    for tool in TOOL_DEFINITIONS:
        if tool["name"] == name:
            return tool
    return None


def get_ollama_tools(enabled_names: list[str] | None = None) -> list[dict[str, Any]]:
    tools = []
    for tool in TOOL_DEFINITIONS:
        if enabled_names is not None and tool["name"] not in enabled_names:
            continue
        tools.append(
            {
                "type": "function",
                "function": {
                    "name": tool["name"],
                    "description": tool["description"],
                    "parameters": tool["parameters"],
                },
            }
        )
    return tools


def list_tools_info() -> list[dict[str, Any]]:
    return [
        {
            "name": tool["name"],
            "description": tool["description"],
            "parameters": tool["parameters"],
            "enabled_by_default": tool["enabled_by_default"],
            "dangerous": tool["dangerous"],
        }
        for tool in TOOL_DEFINITIONS
    ]


def default_enabled_tools() -> list[str]:
    return [tool["name"] for tool in TOOL_DEFINITIONS if tool["enabled_by_default"]]
