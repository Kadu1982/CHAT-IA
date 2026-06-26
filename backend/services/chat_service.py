import json
from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy.orm import Session

from config import settings
from db.models import Conversation, Message
from schemas import ConversationSettings
from services.ollama_client import ollama_client
from services.tool_runner import execute_tool, parse_tool_arguments
from tools.registry import default_enabled_tools, get_ollama_tools

TOOL_CAPABLE_HINTS = ("llama3", "qwen", "mistral", "gemma", "deepseek", "phi", "lfm")


def model_supports_tools(model: str) -> bool:
    lower = model.lower()
    return any(hint in lower for hint in TOOL_CAPABLE_HINTS)


def _extract_ollama_metrics(response: dict[str, Any]) -> dict[str, Any]:
    """Extrai métricas de velocidade do Ollama (durações em nanosegundos)."""
    eval_count = int(response.get("eval_count") or 0)
    eval_duration = int(response.get("eval_duration") or 0)
    prompt_eval_count = int(response.get("prompt_eval_count") or 0)
    prompt_eval_duration = int(response.get("prompt_eval_duration") or 0)
    total_duration = int(response.get("total_duration") or 0)

    tokens_per_second = 0.0
    if eval_duration > 0 and eval_count > 0:
        tokens_per_second = round(eval_count / (eval_duration / 1_000_000_000), 1)

    return {
        "eval_count": eval_count,
        "eval_duration_ms": round(eval_duration / 1_000_000, 1),
        "prompt_eval_count": prompt_eval_count,
        "prompt_eval_duration_ms": round(prompt_eval_duration / 1_000_000, 1),
        "total_duration_ms": round(total_duration / 1_000_000, 1),
        "tokens_per_second": tokens_per_second,
    }


def _merge_metrics(acc: dict[str, Any], new: dict[str, Any]) -> dict[str, Any]:
    total_eval_ms = acc.get("eval_duration_ms", 0) + new.get("eval_duration_ms", 0)
    total_eval_count = acc.get("eval_count", 0) + new.get("eval_count", 0)
    tps = round(total_eval_count / (total_eval_ms / 1000), 1) if total_eval_ms > 0 else 0.0
    return {
        "eval_count": total_eval_count,
        "eval_duration_ms": round(total_eval_ms, 1),
        "prompt_eval_count": acc.get("prompt_eval_count", 0) + new.get("prompt_eval_count", 0),
        "prompt_eval_duration_ms": round(
            acc.get("prompt_eval_duration_ms", 0) + new.get("prompt_eval_duration_ms", 0), 1
        ),
        "total_duration_ms": round(acc.get("total_duration_ms", 0) + new.get("total_duration_ms", 0), 1),
        "tokens_per_second": tps,
    }


def _parse_settings(raw: str) -> ConversationSettings:
    try:
        data = json.loads(raw or "{}")
        return ConversationSettings(**data)
    except Exception:
        return ConversationSettings()


def _parse_enabled_tools(raw: str) -> list[str]:
    try:
        tools = json.loads(raw or "[]")
        return tools if isinstance(tools, list) else default_enabled_tools()
    except Exception:
        return default_enabled_tools()


def _parse_tool_calls(raw: str) -> list[dict[str, Any]]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4)


def _message_to_ollama(msg: Message) -> dict[str, Any] | list[dict[str, Any]]:
    if msg.role == "assistant":
        payload: dict[str, Any] = {"role": "assistant", "content": msg.content or ""}
        tool_calls = _parse_tool_calls(msg.tool_calls_json)
        if tool_calls:
            payload["tool_calls"] = tool_calls
        return payload
    if msg.role == "tool":
        return {
            "role": "tool",
            "content": msg.content,
            "name": msg.tool_name or None,
        }
    return {"role": msg.role, "content": msg.content}


def truncate_messages(
    messages: list[dict[str, Any]],
    *,
    num_ctx: int,
    system_prompt: str,
) -> tuple[list[dict[str, Any]], bool]:
    budget = max(512, num_ctx - 256)
    system_tokens = _estimate_tokens(system_prompt)
    remaining = budget - system_tokens

    kept: list[dict[str, Any]] = []
    truncated = False

    for msg in reversed(messages):
        content = msg.get("content", "") or ""
        extra = ""
        if msg.get("tool_calls"):
            extra = json.dumps(msg["tool_calls"], ensure_ascii=False)
        cost = _estimate_tokens(str(content) + extra)
        if cost > remaining and kept:
            truncated = True
            break
        kept.append(msg)
        remaining -= cost

    kept.reverse()
    return kept, truncated


def build_ollama_messages(conversation: Conversation, db_messages: list[Message]) -> tuple[list[dict[str, Any]], bool]:
    settings_obj = _parse_settings(conversation.settings_json)
    ollama_messages: list[dict[str, Any]] = []

    if conversation.system_prompt:
        ollama_messages.append({"role": "system", "content": conversation.system_prompt})

    history: list[dict[str, Any]] = []
    for msg in db_messages:
        converted = _message_to_ollama(msg)
        if isinstance(converted, list):
            history.extend(converted)
        else:
            history.append(converted)

    trimmed, truncated = truncate_messages(
        history,
        num_ctx=settings_obj.num_ctx,
        system_prompt=conversation.system_prompt,
    )
    ollama_messages.extend(trimmed)
    return ollama_messages, truncated


def _save_message(
    db: Session,
    *,
    conversation_id: str,
    role: str,
    content: str = "",
    tool_calls: list[dict[str, Any]] | None = None,
    tool_name: str = "",
    tool_call_id: str = "",
    model_used: str = "",
    metrics: dict[str, Any] | None = None,
) -> Message:
    message = Message(
        conversation_id=conversation_id,
        role=role,
        content=content,
        tool_calls_json=json.dumps(tool_calls or [], ensure_ascii=False),
        tool_name=tool_name,
        tool_call_id=tool_call_id,
        model_used=model_used,
        metrics_json=json.dumps(metrics or {}, ensure_ascii=False) if metrics else "",
    )
    db.add(message)
    db.commit()
    db.refresh(message)
    return message


def _looks_like_tool_planning(text: str) -> bool:
    lower = text.lower()
    planning_markers = (
        '"plan"',
        '"commands"',
        '"analysis"',
        "vou listar",
        "vou usar",
        "i will",
        "let's list",
        "need to explore",
        "use tools",
        "run_shell",
        "read_file",
        "list_directory",
        "apply_patch",
        "write_file",
    )
    return any(marker in lower for marker in planning_markers)


async def stream_chat(
    db: Session,
    *,
    conversation: Conversation,
    user_message: str,
) -> AsyncIterator[dict[str, Any]]:
    if not conversation.active_model:
        yield {"event": "error", "data": {"message": "Nenhum modelo selecionado para esta conversa."}}
        return

    _save_message(db, conversation_id=conversation.id, role="user", content=user_message)

    if conversation.title == "Nova conversa":
        conversation.title = user_message[:60] + ("..." if len(user_message) > 60 else "")
        db.commit()

    db_messages = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc())
        .all()
    )

    ollama_messages, truncated = build_ollama_messages(conversation, db_messages)
    if truncated:
        yield {"event": "context_truncated", "data": {"message": "Histórico truncado para caber no contexto do modelo."}}

    settings_obj = _parse_settings(conversation.settings_json)
    enabled_tools = _parse_enabled_tools(conversation.enabled_tools_json)
    use_tools = bool(enabled_tools) and model_supports_tools(conversation.active_model)
    tools = get_ollama_tools(enabled_tools) if use_tools else None
    options = {
        "temperature": settings_obj.temperature,
        "top_p": settings_obj.top_p,
        "num_ctx": settings_obj.num_ctx,
    }
    think = settings_obj.thinking

    working_messages = list(ollama_messages)
    if tools:
        working_messages.insert(
            0,
            {
                "role": "system",
                "content": (
                    "Contexto operacional das ferramentas: use caminhos relativos ao workspace, nunca /home/user. "
                    "O shell já inicia na raiz do workspace (/app/workspace). "
                    "O projeto desta aplicação é chat_ia; frontend fica em chat_ia/frontend e backend em chat_ia/backend. "
                    "Quando o usuário disser 'este projeto', 'o frontend' ou 'o backend' sem outro caminho explícito, use chat_ia. "
                    "Não expanda o escopo: se o usuário pediu somente frontend, não execute ações no backend. "
                    "Para tarefas de arquivo/build/verificação, execute ferramentas reais em vez de responder com plano."
                ),
            },
        )
    iteration = 0
    final_content = ""
    metrics_acc: dict[str, Any] = {}

    while iteration < settings.max_tool_iterations:
        iteration += 1
        accumulated_content = ""
        accumulated_tool_calls: dict[int, dict[str, Any]] = {}

        yield {
            "event": "status",
            "data": {"message": "Aguardando resposta do modelo..."},
        }

        if tools:
            last_chunk: dict[str, Any] = {}
            async for chunk in ollama_client.chat_stream(
                model=conversation.active_model,
                messages=working_messages,
                tools=tools,
                options=options,
                think=think,
            ):
                last_chunk = chunk
                delta = chunk.get("message", {})
                token = delta.get("content", "") or ""
                raw_tool_calls = delta.get("tool_calls") or []

                if raw_tool_calls:
                    yield {"event": "status", "data": {"message": "Preparando ferramentas..."}}
                    for idx, tc in enumerate(raw_tool_calls):
                        fn = tc.get("function", {})
                        accumulated_tool_calls[idx] = {
                            "function": {
                                "name": fn.get("name", ""),
                                "arguments": fn.get("arguments", {}),
                            }
                        }

                if token:
                    accumulated_content += token

            if last_chunk.get("done"):
                metrics_acc = _merge_metrics(metrics_acc, _extract_ollama_metrics(last_chunk))
        else:
            last_chunk: dict[str, Any] = {}
            thinking_announced = False
            async for chunk in ollama_client.chat_stream(
                model=conversation.active_model,
                messages=working_messages,
                options=options,
                think=think,
            ):
                last_chunk = chunk
                delta = chunk.get("message", {})
                thinking = delta.get("thinking", "") or ""
                token = delta.get("content", "") or ""
                if thinking and not thinking_announced:
                    thinking_announced = True
                    yield {"event": "status", "data": {"message": "Pensando..."}}
                if token:
                    accumulated_content += token
                    if thinking_announced:
                        yield {"event": "status", "data": {"message": "Gerando resposta..."}}
                    yield {"event": "token", "data": {"content": token}}
            if last_chunk.get("done"):
                metrics_acc = _merge_metrics(metrics_acc, _extract_ollama_metrics(last_chunk))

        tool_calls_list = [
            accumulated_tool_calls[i] for i in sorted(accumulated_tool_calls.keys())
        ]

        if tool_calls_list:
            assistant_msg = {
                "role": "assistant",
                "content": "",
                "tool_calls": tool_calls_list,
            }
            working_messages.append(assistant_msg)
            _save_message(
                db,
                conversation_id=conversation.id,
                role="assistant",
                content="",
                tool_calls=tool_calls_list,
                model_used=conversation.active_model,
            )

            for tc in tool_calls_list:
                fn = tc.get("function", {})
                name = fn.get("name", "")
                args = parse_tool_arguments(fn.get("arguments", {}))
                yield {"event": "tool_call", "data": {"name": name, "arguments": args}}
                yield {"event": "status", "data": {"message": f"Executando {name}..."}}

                result = await execute_tool(name, args)
                yield {"event": "tool_result", "data": {"name": name, "result": result}}

                tool_message = {"role": "tool", "content": result, "name": name}
                working_messages.append(tool_message)
                _save_message(
                    db,
                    conversation_id=conversation.id,
                    role="tool",
                    content=result,
                    tool_name=name,
                    model_used=conversation.active_model,
                )
            continue

        if tools and accumulated_content and _looks_like_tool_planning(accumulated_content) and iteration < settings.max_tool_iterations:
            working_messages.append(
                {
                    "role": "user",
                    "content": (
                        "Você respondeu com planejamento em texto, mas deve executar ações reais. "
                        "Chame agora as ferramentas adequadas. Não escreva JSON de plano, não explique o próximo passo, "
                        "não peça caminho se puder localizar com list_directory ou run_shell."
                    ),
                }
            )
            yield {
                "event": "status",
                "data": {"message": "O modelo planejou sem executar; solicitando uso real das ferramentas..."},
            }
            continue

        final_content = accumulated_content
        if tools and accumulated_content:
            yield {"event": "token", "data": {"content": accumulated_content}}

        _save_message(
            db,
            conversation_id=conversation.id,
            role="assistant",
            content=final_content,
            model_used=conversation.active_model,
            metrics=metrics_acc if metrics_acc.get("eval_count") else None,
        )
        break

    yield {
        "event": "done",
        "data": {
            "content": final_content,
            "model": conversation.active_model,
            "iterations": iteration,
            **metrics_acc,
        },
    }
