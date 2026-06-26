import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from db.models import Conversation, Message
from db.session import get_db
from schemas import MessageOut, MessagePageOut

router = APIRouter(prefix="/api/conversations", tags=["messages"])


def _message_out(msg: Message) -> MessageOut:
    try:
        tool_calls = json.loads(msg.tool_calls_json or "[]")
        if not isinstance(tool_calls, list):
            tool_calls = []
    except Exception:
        tool_calls = []

    metrics = None
    if msg.metrics_json:
        try:
            parsed = json.loads(msg.metrics_json)
            if isinstance(parsed, dict) and parsed:
                metrics = parsed
        except Exception:
            metrics = None

    return MessageOut(
        id=msg.id,
        conversation_id=msg.conversation_id,
        role=msg.role,
        content=msg.content,
        tool_calls=tool_calls,
        tool_name=msg.tool_name,
        tool_call_id=msg.tool_call_id,
        model_used=msg.model_used,
        metrics=metrics,
        created_at=msg.created_at,
    )


@router.get("/{conversation_id}/messages", response_model=MessagePageOut)
def list_messages(
    conversation_id: str,
    limit: int = 50,
    offset: int | None = None,
    db: Session = Depends(get_db),
) -> MessagePageOut:
    conv = db.get(Conversation, conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversa não encontrada")

    limit = max(1, min(limit, 200))
    total = db.query(Message).filter(Message.conversation_id == conversation_id).count()
    if offset is None:
        offset = max(total - limit, 0)
    else:
        offset = max(0, min(offset, total))

    messages = (
        db.query(Message)
        .filter(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return MessagePageOut(
        messages=[_message_out(m) for m in messages],
        total=total,
        offset=offset,
        limit=limit,
        has_more=offset + len(messages) < total,
    )
