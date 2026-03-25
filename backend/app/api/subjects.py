"""
API：科目管理（學生自訂科目，文件歸類用）
"""
from fastapi import APIRouter, HTTPException, Form
from pydantic import BaseModel
from typing import Optional
from app.core.database import supabase

router = APIRouter(prefix="/subjects", tags=["科目"])


class CreateSubjectRequest(BaseModel):
    name: str
    color: str = "blue"


class AssignSubjectRequest(BaseModel):
    subject_id: Optional[str] = None


@router.get("")
async def list_subjects():
    """列出所有科目（含文件數量）"""
    try:
        result = supabase.table("subjects").select("*").order("created_at", desc=False).execute()
        subjects = result.data

        # 取得每個科目的文件數量
        for s in subjects:
            docs = supabase.table("documents").select("id").eq("subject_id", s["id"]).execute()
            s["unit_count"] = len(docs.data)

        return {"subjects": subjects}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("")
async def create_subject(request: CreateSubjectRequest):
    """建立新科目"""
    try:
        result = supabase.table("subjects").insert({
            "name": request.name,
            "color": request.color
        }).execute()
        return result.data[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{subject_id}")
async def delete_subject(subject_id: str):
    """刪除科目（文件的 subject_id 會變 null）"""
    try:
        result = supabase.table("subjects").delete().eq("id", subject_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到科目")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{subject_id}/units")
async def list_units(subject_id: str):
    """列出科目下所有文件（單元）"""
    try:
        result = supabase.table("documents") \
            .select("id, title, course, section, created_at") \
            .eq("subject_id", subject_id) \
            .order("created_at", desc=False) \
            .execute()
        return {"units": result.data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/documents/{doc_id}/subject")
async def assign_subject(doc_id: str, request: AssignSubjectRequest):
    """把文件指定到科目（subject_id=None 表示取消歸類）"""
    try:
        supabase.table("documents").update({
            "subject_id": request.subject_id
        }).eq("id", doc_id).execute()
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
