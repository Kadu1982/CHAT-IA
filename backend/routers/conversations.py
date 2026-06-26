import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from db.models import Conversation
from db.session import get_db
from schemas import ConversationCreate, ConversationOut, ConversationSettings, ConversationUpdate
from tools.registry import default_enabled_tools

router = APIRouter(prefix="/api/conversations", tags=["conversations"])


def _to_out(conv: Conversation) -> ConversationOut:
    try:
        settings = ConversationSettings(**json.loads(conv.settings_json or "{}"))
    except Exception:
        settings = ConversationSettings()
    try:
        enabled_tools = json.loads(conv.enabled_tools_json or "[]")
        if not isinstance(enabled_tools, list):
            enabled_tools = default_enabled_tools()
    except Exception:
        enabled_tools = default_enabled_tools()

    return ConversationOut(
        id=conv.id,
        title=conv.title,
        active_model=conv.active_model,
        system_prompt=conv.system_prompt,
        settings=settings,
        enabled_tools=enabled_tools,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


@router.get("", response_model=list[ConversationOut])
def list_conversations(db: Session = Depends(get_db)) -> list[ConversationOut]:
    conversations = db.query(Conversation).order_by(Conversation.updated_at.desc()).all()
    return [_to_out(c) for c in conversations]


@router.post("", response_model=ConversationOut)
def create_conversation(payload: ConversationCreate, db: Session = Depends(get_db)) -> ConversationOut:
    conv = Conversation(
        title=payload.title,
        active_model=payload.active_model,
        system_prompt=payload.system_prompt,
        settings_json=payload.settings.model_dump_json(),
        enabled_tools_json=json.dumps(payload.enabled_tools or default_enabled_tools()),
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _to_out(conv)


@router.get("/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: str, db: Session = Depends(get_db)) -> ConversationOut:
    conv = db.get(Conversation, conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversa não encontrada")
    return _to_out(conv)


@router.patch("/{conversation_id}", response_model=ConversationOut)
def update_conversation(
    conversation_id: str,
    payload: ConversationUpdate,
    db: Session = Depends(get_db),
) -> ConversationOut:
    conv = db.get(Conversation, conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversa não encontrada")

    if payload.title is not None:
        conv.title = payload.title
    if payload.active_model is not None:
        conv.active_model = payload.active_model
    if payload.system_prompt is not None:
        conv.system_prompt = payload.system_prompt
    if payload.settings is not None:
        conv.settings_json = payload.settings.model_dump_json()
    if payload.enabled_tools is not None:
        conv.enabled_tools_json = json.dumps(payload.enabled_tools)

    db.commit()
    db.refresh(conv)
    return _to_out(conv)


@router.delete("/{conversation_id}")
def delete_conversation(conversation_id: str, db: Session = Depends(get_db)) -> dict[str, str]:
    conv = db.get(Conversation, conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversa não encontrada")
    db.delete(conv)
    db.commit()
    return {"status": "deleted"}
