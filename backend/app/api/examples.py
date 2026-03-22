"""
API：例題管理
"""
from fastapi import APIRouter, HTTPException, Query
from typing import Optional
from app.core.database import supabase
from app.services.gemini_service import extract_examples_from_chunks

router = APIRouter(prefix="/examples", tags=["例題"])


@router.get("/list")
async def list_examples(document_id: Optional[str] = Query(default=None)):
    """列出所有例題，可依 document_id 過濾"""
    try:
        query = supabase.table("examples").select("*").order("created_at", desc=True)
        if document_id:
            query = query.eq("document_id", document_id)
        result = query.execute()
        return {"examples": result.data, "total": len(result.data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/extract/{document_id}")
async def extract_examples(document_id: str):
    """從文件的 chunks 中用 Gemini 擷取例題，儲存至 examples 表"""
    # 確認文件存在
    doc_result = supabase.table("documents").select("id, title").eq("id", document_id).execute()
    if not doc_result.data:
        raise HTTPException(status_code=404, detail="找不到指定的文件")

    # 取得該文件的所有 chunks
    chunks_result = supabase.table("chunks").select(
        "content, section, page_num, content_type"
    ).eq("document_id", document_id).order("page_num").execute()

    if not chunks_result.data:
        raise HTTPException(status_code=404, detail="此文件尚無 chunks，請先上傳並處理文件")

    chunks = chunks_result.data

    try:
        # 使用 Gemini 擷取例題
        examples = await extract_examples_from_chunks(chunks)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini 擷取失敗：{str(e)}")

    if not examples:
        return {"success": True, "document_id": document_id, "extracted_count": 0, "message": "未找到例題"}

    # 儲存至 examples 表
    records = []
    for ex in examples:
        records.append({
            "document_id": document_id,
            "title": ex.get("title", ""),
            "problem": ex.get("problem", ""),
            "solution": ex.get("solution", ""),
            "answer": ex.get("answer", ""),
            "section": ex.get("section", ""),
            "page_num": ex.get("page_num"),
            "tags": ex.get("tags", []),
        })

    # 分批插入（每批 50 筆）
    inserted = 0
    for i in range(0, len(records), 50):
        batch_result = supabase.table("examples").insert(records[i:i+50]).execute()
        inserted += len(batch_result.data)

    return {
        "success": True,
        "document_id": document_id,
        "extracted_count": inserted,
    }


@router.get("/{example_id}")
async def get_example(example_id: str):
    """取得單一例題的詳細資訊"""
    try:
        result = supabase.table("examples").select("*").eq("id", example_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到指定的例題")
        return result.data[0]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
