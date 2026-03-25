"""
API：練習區 — 題目類別、檔案管理、題目提取與練習
"""
import os
import tempfile
from fastapi import APIRouter, HTTPException, UploadFile, File, Form, BackgroundTasks
from pydantic import BaseModel
from typing import Optional
from app.core.database import supabase
from app.services.file_service import extract_file_content
from app.services.gemini_service import extract_practice_questions

router = APIRouter(prefix="/practice", tags=["練習區"])


# ===================== 類別 =====================

@router.get("/categories")
async def list_categories():
    result = supabase.table("practice_categories").select("*").order("created_at", desc=False).execute()
    return {"categories": result.data}


@router.post("/categories")
async def create_category(name: str = Form(...), course: str = Form(default="")):
    result = supabase.table("practice_categories").insert({"name": name, "course": course}).execute()
    return result.data[0]


@router.delete("/categories/{category_id}")
async def delete_category(category_id: str):
    result = supabase.table("practice_categories").delete().eq("id", category_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="找不到類別")
    return {"success": True}


# ===================== 檔案 =====================

@router.get("/files/{category_id}")
async def list_files(category_id: str):
    result = supabase.table("practice_files").select("*").eq("category_id", category_id).order("created_at").execute()
    return {"files": result.data}


@router.post("/files/{category_id}")
async def upload_file(
    category_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    display_name: str = Form(default=""),
):
    """上傳檔案到類別，背景提取題目"""
    # 確認類別存在
    cat = supabase.table("practice_categories").select("id").eq("id", category_id).execute()
    if not cat.data:
        raise HTTPException(status_code=404, detail="找不到類別")

    filename = file.filename or "未命名"
    name = display_name.strip() or filename

    # 讀取檔案
    content = await file.read()

    # 存到 Supabase Storage
    storage_path = f"practice/{category_id}/{filename}"
    try:
        supabase.storage.from_("pdf-files").upload(storage_path, content, {"content-type": file.content_type or "application/octet-stream"})
    except Exception:
        # 若已存在嘗試 update
        try:
            supabase.storage.from_("pdf-files").update(storage_path, content)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Storage 上傳失敗：{e}")

    # 建立 practice_files 記錄
    rec = supabase.table("practice_files").insert({
        "category_id": category_id,
        "display_name": name,
        "original_name": filename,
        "storage_path": storage_path,
        "status": "processing",
    }).execute()
    file_id = rec.data[0]["id"]

    # 背景提取題目
    background_tasks.add_task(_process_practice_file, file_id, category_id, content, filename)

    return {"file_id": file_id, "display_name": name, "status": "processing"}


@router.put("/files/{file_id}/rename")
async def rename_file(file_id: str, display_name: str = Form(...)):
    supabase.table("practice_files").update({"display_name": display_name}).eq("id", file_id).execute()
    return {"success": True}


@router.delete("/files/{file_id}")
async def delete_file(file_id: str):
    # 刪除 Storage 檔案
    rec = supabase.table("practice_files").select("storage_path").eq("id", file_id).execute()
    if rec.data and rec.data[0].get("storage_path"):
        try:
            supabase.storage.from_("pdf-files").remove([rec.data[0]["storage_path"]])
        except Exception:
            pass
    supabase.table("practice_files").delete().eq("id", file_id).execute()
    return {"success": True}


# ===================== 題目 =====================

class SaveExampleRequest(BaseModel):
    category_id: str
    question: str
    answer: Optional[str] = None


@router.post("/questions/from-example")
async def save_example_as_question(req: SaveExampleRequest):
    """將例題庫的例題存入練習區"""
    cat = supabase.table("practice_categories").select("id").eq("id", req.category_id).execute()
    if not cat.data:
        raise HTTPException(status_code=404, detail="找不到類別")

    # 取得當前類別最大 question_num
    existing = supabase.table("practice_questions").select("question_num").eq("category_id", req.category_id).order("question_num", desc=True).limit(1).execute()
    next_num = (existing.data[0]["question_num"] + 1) if existing.data else 1

    result = supabase.table("practice_questions").insert({
        "file_id": None,
        "category_id": req.category_id,
        "question_num": next_num,
        "question": req.question,
        "answer": req.answer or None,
        "answer_source": "file" if req.answer else "ai",
    }).execute()
    return result.data[0]


@router.get("/questions/category/{category_id}")
async def get_category_questions(category_id: str):
    result = supabase.table("practice_questions").select("*").eq("category_id", category_id).order("created_at").execute()
    return {"questions": result.data, "total": len(result.data)}


@router.get("/questions/direct/{category_id}")
async def get_direct_questions(category_id: str):
    """取得直接存入（非從檔案提取）的題目，即 file_id 為 NULL 的題目"""
    result = supabase.table("practice_questions").select("*") \
        .eq("category_id", category_id) \
        .is_("file_id", "null") \
        .order("created_at").execute()
    return {"questions": result.data, "total": len(result.data)}


@router.get("/questions/{file_id}")
async def get_questions(file_id: str):
    result = supabase.table("practice_questions").select("*").eq("file_id", file_id).order("question_num").execute()
    return {"questions": result.data, "total": len(result.data)}


@router.get("/status/{file_id}")
async def get_file_status(file_id: str):
    result = supabase.table("practice_files").select("status, question_count, display_name").eq("id", file_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="找不到檔案")
    return result.data[0]


# ===================== 背景任務 =====================

def _process_practice_file(file_id: str, category_id: str, content: bytes, filename: str):
    """背景：提取題目並存入 DB"""
    import asyncio
    try:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        loop.run_until_complete(_async_process(file_id, category_id, content, filename))
    except Exception as e:
        supabase.table("practice_files").update({"status": "error"}).eq("id", file_id).execute()
        print(f"❌ 練習題目提取失敗 [{file_id}]: {e}")
    finally:
        loop.close()


async def _async_process(file_id: str, category_id: str, content: bytes, filename: str):
    from fastapi import UploadFile
    import io

    # 提取檔案文字
    from app.services.file_service import _extract_pdf, _extract_docx, _extract_pptx, _extract_xlsx
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext == "pdf":
        text = _extract_pdf(content)
    elif ext == "docx":
        text = _extract_docx(content)
    elif ext in ("xlsx", "xls"):
        text = _extract_xlsx(content)
    elif ext in ("pptx", "ppt"):
        text = _extract_pptx(content)
    else:
        text = content.decode("utf-8", errors="replace")

    # 用 Gemini 提取題目
    questions = await extract_practice_questions(text, filename)

    # 存入 DB
    records = []
    for i, q in enumerate(questions, 1):
        records.append({
            "file_id": file_id,
            "category_id": category_id,
            "question_num": i,
            "question": q.get("question", ""),
            "answer": q.get("answer") or None,
            "answer_source": "file" if q.get("answer") else "ai",
        })

    if records:
        for batch_start in range(0, len(records), 50):
            supabase.table("practice_questions").insert(records[batch_start:batch_start+50]).execute()

    supabase.table("practice_files").update({
        "status": "ready",
        "question_count": len(records)
    }).eq("id", file_id).execute()
    print(f"✅ 練習題目提取完成：{len(records)} 題 [{file_id}]")
