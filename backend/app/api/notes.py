"""
API：學習筆記管理
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List
from app.core.database import supabase
from app.services.gemini_service import generate_study_notes

router = APIRouter(prefix="/notes", tags=["筆記"])


class Message(BaseModel):
    role: str
    content: str


class GenerateNotesRequest(BaseModel):
    title: str
    messages: List[Message]


@router.post("/generate")
async def generate_notes(request: GenerateNotesRequest):
    """根據對話歷史使用 Gemini 生成 Markdown 學習筆記，並儲存至 notes 表"""
    messages = [{"role": m.role, "content": m.content} for m in request.messages]

    if not messages:
        raise HTTPException(status_code=400, detail="messages 不可為空")

    try:
        content = await generate_study_notes(messages)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini 生成失敗：{str(e)}")

    try:
        result = supabase.table("notes").insert({
            "title": request.title,
            "content": content,
        }).execute()
        note = result.data[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"儲存筆記失敗：{str(e)}")

    return {"id": note["id"], "title": note["title"], "content": note["content"]}


@router.get("/list")
async def list_notes():
    """列出所有學習筆記"""
    try:
        result = supabase.table("notes").select("id, title, created_at").order("created_at", desc=True).execute()
        return {"notes": result.data, "total": len(result.data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{note_id}")
async def get_note(note_id: str):
    """取得單一筆記的完整內容"""
    try:
        result = supabase.table("notes").select("*").eq("id", note_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到指定的筆記")
        return result.data[0]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{note_id}")
async def delete_note(note_id: str):
    """刪除指定筆記"""
    try:
        result = supabase.table("notes").delete().eq("id", note_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到指定的筆記")
        return {"success": True, "deleted_id": note_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
