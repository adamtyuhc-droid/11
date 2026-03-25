"""
API：對話管理（持久化對話歷史）
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional
from app.core.database import supabase
from app.services.gemini_service import generate_conversation_title

router = APIRouter(prefix="/conversations", tags=["對話"])


class CreateConversationRequest(BaseModel):
    title: str = "新對話"
    document_id: Optional[str] = None


class UpdateMessagesRequest(BaseModel):
    messages: list


class UpdateTitleRequest(BaseModel):
    title: str


@router.get("/list")
async def list_conversations():
    """列出所有對話（按最後更新排序）"""
    try:
        result = supabase.table("conversations") \
            .select("id, title, created_at, updated_at") \
            .order("updated_at", desc=True) \
            .execute()
        return {"conversations": result.data, "total": len(result.data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("")
async def create_conversation(request: CreateConversationRequest):
    """建立新對話"""
    try:
        data = {"title": request.title, "messages": []}
        if request.document_id:
            data["document_id"] = request.document_id
        result = supabase.table("conversations").insert(data).execute()
        return result.data[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{conversation_id}")
async def get_conversation(conversation_id: str):
    """取得對話（含完整 messages）"""
    try:
        result = supabase.table("conversations").select("*").eq("id", conversation_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到對話")
        return result.data[0]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/{conversation_id}/messages")
async def update_messages(conversation_id: str, request: UpdateMessagesRequest):
    """更新對話 messages"""
    try:
        supabase.table("conversations").update({
            "messages": request.messages,
            "updated_at": "now()"
        }).eq("id", conversation_id).execute()
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/{conversation_id}/title")
async def update_title(conversation_id: str, request: UpdateTitleRequest):
    """更新對話標題"""
    try:
        supabase.table("conversations").update({
            "title": request.title
        }).eq("id", conversation_id).execute()
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class AutoTitleRequest(BaseModel):
    first_message: Optional[str] = None


@router.post("/{conversation_id}/auto-title")
async def auto_title(conversation_id: str, request: AutoTitleRequest = None):
    """根據對話第一個問題自動生成標題"""
    try:
        first_user = request.first_message if request and request.first_message else None
        if not first_user:
            # 從 DB 取
            result = supabase.table("conversations").select("messages").eq("id", conversation_id).execute()
            if not result.data:
                raise HTTPException(status_code=404, detail="找不到對話")
            messages = result.data[0].get("messages", [])
            first_user = next((m["content"] for m in messages if m.get("role") == "user"), None)
        if not first_user:
            return {"title": "新對話"}
        title = await generate_conversation_title(first_user)
        supabase.table("conversations").update({"title": title}).eq("id", conversation_id).execute()
        return {"title": title}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{conversation_id}")
async def delete_conversation(conversation_id: str):
    """刪除對話"""
    try:
        result = supabase.table("conversations").delete().eq("id", conversation_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到對話")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
