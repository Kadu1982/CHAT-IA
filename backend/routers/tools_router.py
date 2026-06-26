import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from db.models import Conversation
from db.session import get_db

router = APIRouter(prefix="/api/conversations", tags=["tools"])


class ToolsUpdate(BaseModel):
    enabled_tools: list[str]


@router.patch("/{conversation_id}/tools")
def update_conversation_tools(
    conversation_id: str,
    payload: ToolsUpdate,
    db: Session = Depends(get_db),
) -> dict[str, list[str]]:
    conv = db.get(Conversation, conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversa não encontrada")
    conv.enabled_tools_json = json.dumps(payload.enabled_tools)
    db.commit()
    return {"enabled_tools": payload.enabled_tools}
