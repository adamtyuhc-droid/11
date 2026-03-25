"""
API：學習筆記管理
"""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import List, Optional
from app.core.database import supabase
from app.services.gemini_service import generate_study_notes

router = APIRouter(prefix="/notes", tags=["筆記"])


class Message(BaseModel):
    role: str
    content: str


class GenerateNotesRequest(BaseModel):
    title: str
    messages: List[Message]
    language: str = "zh-TW"
    course: str = ""


@router.post("/generate")
async def generate_notes(request: GenerateNotesRequest):
    """根據對話歷史使用 Gemini 生成 Markdown 學習筆記，並儲存至 notes 表"""
    messages = [{"role": m.role, "content": m.content} for m in request.messages]

    if not messages:
        raise HTTPException(status_code=400, detail="messages 不可為空")

    try:
        content = await generate_study_notes(messages, language=request.language)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini 生成失敗：{str(e)}")

    try:
        result = supabase.table("notes").insert({
            "title": request.title,
            "content": content,
            "course": request.course,
        }).execute()
        note = result.data[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"儲存筆記失敗：{str(e)}")

    return {"id": note["id"], "title": note["title"], "content": note["content"], "course": note.get("course", "")}


@router.get("/list")
async def list_notes(course: Optional[str] = Query(default=None)):
    """列出所有學習筆記，可依 course 過濾"""
    try:
        query = supabase.table("notes").select("id, title, course, created_at").order("created_at", desc=True)
        if course:
            query = query.eq("course", course)
        result = query.execute()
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
