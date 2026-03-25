"""
API：例題管理
優化：提取例題時，從 Supabase Storage 下載 PDF，附加對應頁圖片描述
"""
import os
import tempfile
from fastapi import APIRouter, HTTPException, Query
from typing import Optional
from app.core.database import supabase
from app.services.gemini_service import extract_examples_from_chunks, describe_image
from app.services.pdf_service import extract_images_from_page

router = APIRouter(prefix="/examples", tags=["例題"])


@router.get("/list")
async def list_examples(
    document_id: Optional[str] = Query(default=None),
    course: Optional[str] = Query(default=None),
):
    """列出所有例題，可依 document_id 或 course 過濾"""
    try:
        query = supabase.table("examples").select("*").order("created_at", desc=True)
        if document_id:
            query = query.eq("document_id", document_id)
        elif course:
            # 先查該科目的所有文件 ID
            docs = supabase.table("documents").select("id").eq("course", course).execute()
            doc_ids = [d["id"] for d in docs.data]
            if doc_ids:
                query = query.in_("document_id", doc_ids)
            else:
                return {"examples": [], "total": 0}
        result = query.execute()
        return {"examples": result.data, "total": len(result.data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/extract/{document_id}")
async def extract_examples(document_id: str, language: str = "zh-TW"):
    """
    從文件的 chunks 中用 Gemini 擷取例題，儲存至 examples 表
    如果文件有 storage_path，額外從 PDF 取出例題所在頁的圖片描述
    """
    # 確認文件存在
    doc_result = supabase.table("documents").select("id, title, storage_path").eq("id", document_id).execute()
    if not doc_result.data:
        raise HTTPException(status_code=404, detail="找不到指定的文件")

    doc = doc_result.data[0]
    storage_path = doc.get("storage_path")

    # 取得該文件的所有 chunks
    chunks_result = supabase.table("chunks").select(
        "content, section, page_num, content_type"
    ).eq("document_id", document_id).order("page_num").execute()

    if not chunks_result.data:
        raise HTTPException(status_code=404, detail="此文件尚無 chunks，請先上傳並處理文件")

    chunks = chunks_result.data

    # 刪除此文件的舊例題（重新提取，防止重複）
    supabase.table("examples").delete().eq("document_id", document_id).execute()
    print(f"🗑️  已清除舊例題，重新提取中...")

    try:
        # 使用 Gemini 擷取例題
        examples = await extract_examples_from_chunks(chunks, language=language)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini 擷取失敗：{str(e)}")

    if not examples:
        return {"success": True, "document_id": document_id, "extracted_count": 0, "message": "未找到例題"}

    # 如果有 Storage PDF，嘗試為每個例題附加圖片描述
    page_image_cache: dict[int, str] = {}  # page_num → 圖片描述（避免重複下載同頁）
    tmp_path = None

    if storage_path:
        try:
            print(f"☁️  從 Storage 下載 PDF：{storage_path}")
            pdf_bytes = supabase.storage.from_("pdf-files").download(storage_path)
            with tempfile.NamedTemporaryFile(delete=False, suffix='.pdf') as tmp:
                tmp.write(pdf_bytes)
                tmp_path = tmp.name
            print(f"✅ PDF 下載完成，開始提取例題頁圖片...")
        except Exception as e:
            print(f"⚠️  Storage 下載失敗，略過圖片分析: {e}")
            tmp_path = None

    # 為每個例題嘗試取圖片描述
    if tmp_path:
        unique_pages = set()
        for ex in examples:
            pn = ex.get("page_num")
            if pn and isinstance(pn, int):
                unique_pages.add(pn)

        print(f"🖼️  分析 {len(unique_pages)} 個例題頁的圖片...")
        for page_num in sorted(unique_pages):
            if page_num in page_image_cache:
                continue
            try:
                images = extract_images_from_page(tmp_path, page_num)
                if images:
                    desc = await describe_image(images[0])
                    # 如果 AI 判斷沒有技術圖表就不存
                    if desc and "此頁無技術圖表" not in desc:
                        page_image_cache[page_num] = desc
                    print(f"  ✅ 頁 {page_num} 圖片分析完成")
            except Exception as e:
                print(f"  ⚠️  頁 {page_num} 圖片分析失敗: {e}")

        # 清理暫存
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)

    # 儲存至 examples 表
    records = []
    for ex in examples:
        page_num = ex.get("page_num")
        image_desc = page_image_cache.get(page_num, "") if page_num else ""
        records.append({
            "document_id": document_id,
            "title": ex.get("title", ""),
            "problem": ex.get("problem", ""),
            "solution": ex.get("solution", ""),
            "answer": ex.get("answer", ""),
            "section": ex.get("section", ""),
            "page_num": page_num,
            "tags": ex.get("tags", []),
            "image_description": image_desc,  # 圖片描述欄位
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
        "with_images": len(page_image_cache),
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
