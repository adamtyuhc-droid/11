"""
API：文件上傳與處理（背景非同步處理，避免前端超時）
優化：PDF 上傳後同時存到 Supabase Storage，供後續圖片提取使用
"""
import os
import tempfile
import asyncio
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, BackgroundTasks
from app.core.database import supabase
from app.services.pdf_service import extract_toc, extract_pages, chunk_by_toc, extract_images_from_page
from app.services.embedding_service import embed_texts_batch
from app.services.gemini_service import describe_image

router = APIRouter(prefix="/upload", tags=["上傳"])


@router.get("/documents")
async def list_documents():
    """列出所有已上傳的文件"""
    try:
        result = supabase.table("documents").select("*").order("created_at", desc=True).execute()
        return {"documents": result.data, "total": len(result.data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/document/{document_id}")
async def delete_document(document_id: str):
    """刪除文件（chunks 和 toc 會因 CASCADE 自動刪除，Storage 檔案也一起刪）"""
    try:
        result = supabase.table("documents").select("id, title, storage_path").eq("id", document_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到文件")
        doc = result.data[0]
        title = doc["title"]
        storage_path = doc.get("storage_path")

        # 刪除 Supabase Storage 的 PDF（如果有）
        if storage_path:
            try:
                supabase.storage.from_("pdf-files").remove([storage_path])
                print(f"🗑️  Storage 刪除：{storage_path}")
            except Exception as e:
                print(f"⚠️  Storage 刪除失敗（繼續）: {e}")

        # 刪除資料庫記錄（chunks/toc 因 CASCADE 自動刪除）
        supabase.table("documents").delete().eq("id", document_id).execute()
        return {"success": True, "deleted": title}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/status/{document_id}")
async def get_document_status(document_id: str):
    """輪詢文件處理狀態"""
    try:
        result = supabase.table("documents").select("id,title,status,chunk_count,toc_count").eq("id", document_id).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="找不到文件")
        return result.data[0]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def _process_image(image_bytes: bytes, document_id: str, title: str):
    """背景處理：圖片上傳 → Gemini 描述 → Embedding → 存入 Supabase"""
    try:
        loop = asyncio.new_event_loop()
        description = loop.run_until_complete(describe_image(image_bytes))
        loop.close()

        text = f"圖片標題：{title}\n\n{description}"
        embeddings = embed_texts_batch([text])

        supabase.table("chunks").insert([{
            "document_id": document_id,
            "content": text,
            "content_type": "figure",
            "section": "圖片",
            "section_level": 1,
            "chunk_index": 0,
            "page_num": 1,
            "embedding": embeddings[0]
        }]).execute()

        supabase.table("documents").update({
            "status": "ready",
            "chunk_count": 1,
            "toc_count": 0
        }).eq("id", document_id).execute()

        print(f"✅ 圖片處理完成：{title}")
    except Exception as e:
        print(f"❌ 圖片處理失敗：{e}")
        supabase.table("documents").update({"status": "error"}).eq("id", document_id).execute()


def _process_document(tmp_path: str, document_id: str, title: str, enable_images: bool = False):
    """背景處理：Embedding + 存入 Supabase（同步函數，在 thread 中執行）"""
    try:
        toc = extract_toc(tmp_path)
        print(f"📑 目錄：{len(toc)} 個章節")

        if toc:
            supabase.table("document_toc").insert([
                {**item, "document_id": document_id} for item in toc
            ]).execute()

        pages = extract_pages(tmp_path)
        chunks = chunk_by_toc(pages, toc)

        # 邊 embed 邊存入 Supabase，每 500 筆一批，避免長時間閒置後連線超時
        EMBED_BATCH = 500
        total_chunks = len(chunks)
        total_stored = 0
        print(f"🔢 開始 Embedding {total_chunks} 個 chunks（每批 {EMBED_BATCH}，並發 x10）...")

        for batch_start in range(0, total_chunks, EMBED_BATCH):
            batch_chunks = chunks[batch_start:batch_start + EMBED_BATCH]
            batch_texts = [c["content"] for c in batch_chunks]
            batch_embeddings = embed_texts_batch(batch_texts)

            records = [
                {
                    "document_id": document_id,
                    "content": c["content"],
                    "content_type": c["content_type"],
                    "section": c["section"],
                    "section_level": c["section_level"],
                    "chunk_index": c["chunk_index"],
                    "page_num": c["start_page"],
                    "embedding": emb,
                }
                for c, emb in zip(batch_chunks, batch_embeddings)
            ]
            for i in range(0, len(records), 50):
                supabase.table("chunks").insert(records[i:i+50]).execute()

            total_stored += len(batch_chunks)
            print(f"  📥 已存入 {total_stored}/{total_chunks} chunks")

        # 圖片描述（僅在 enable_images=True 時執行）
        if enable_images:
            image_chunks = []
            image_pages = [p for p in pages if p["has_images"]]
            print(f"🖼️  開始分析 {len(image_pages)} 頁的圖片（使用 gemini-2.0-flash 加速）...")
            for page in image_pages:
                images = extract_images_from_page(tmp_path, page["page_num"])
                for img_bytes in images[:1]:  # 每頁只取最重要的 1 張
                    try:
                        loop = asyncio.new_event_loop()
                        description = loop.run_until_complete(describe_image(img_bytes))
                        loop.close()
                        image_chunks.append({
                            "content": description,
                            "section": f"第 {page['page_num']} 頁圖片",
                            "section_level": 3,
                            "chunk_index": 0,
                            "start_page": page["page_num"],
                            "end_page": page["page_num"],
                            "content_type": "figure"
                        })
                        print(f"  ✅ 圖片 p.{page['page_num']} 完成")
                    except Exception as e:
                        print(f"  ⚠️  圖片 p.{page['page_num']} 失敗: {e}")
            if image_chunks:
                image_embeddings = embed_texts_batch([c["content"] for c in image_chunks])
                img_records = [
                    {
                        "document_id": document_id,
                        "content": c["content"],
                        "content_type": c["content_type"],
                        "section": c["section"],
                        "section_level": c["section_level"],
                        "chunk_index": c["chunk_index"],
                        "page_num": c["start_page"],
                        "embedding": emb,
                    }
                    for c, emb in zip(image_chunks, image_embeddings)
                ]
                for i in range(0, len(img_records), 50):
                    supabase.table("chunks").insert(img_records[i:i+50]).execute()
                total_stored += len(img_records)

        supabase.table("documents").update({
            "status": "ready",
            "chunk_count": total_stored,
            "toc_count": len(toc)
        }).eq("id", document_id).execute()

        print(f"✅ 處理完成：{title}，共 {total_stored} 個 chunks")

    except Exception as e:
        print(f"❌ 處理失敗：{e}")
        try:
            supabase.table("documents").update({"status": "error"}).eq("id", document_id).execute()
        except Exception as e2:
            print(f"❌ 無法更新錯誤狀態：{e2}")
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


@router.post("/document")
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    course: str = Form(default="未分類"),
    teacher: str = Form(default=""),
    enable_images: bool = Form(default=False),
):
    """
    上傳 PDF：
    1. 立即存到 Supabase Storage（pdf-files bucket）
    2. 建立 documents 記錄（含 storage_path）
    3. 背景繼續 Embedding
    前端輪詢 /upload/status/{document_id} 確認完成
    """
    if not file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="目前只支援 PDF 格式")

    if not title:
        title = os.path.splitext(file.filename)[0]

    # 讀取檔案內容
    content = await file.read()

    # 儲存暫存檔（供背景處理使用）
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdf') as tmp:
        tmp.write(content)
        tmp_path = tmp.name

    # 建立文件記錄（status=processing）
    doc_result = supabase.table("documents").insert({
        "title": title,
        "course": course,
        "teacher": teacher,
        "file_name": file.filename,
        "status": "processing"
    }).execute()
    document_id = doc_result.data[0]["id"]

    # 上傳 PDF 到 Supabase Storage（pdf-files bucket）
    storage_path = f"{document_id}/{file.filename}"
    try:
        supabase.storage.from_("pdf-files").upload(
            path=storage_path,
            file=content,
            file_options={"content-type": "application/pdf"}
        )
        # 記錄 storage_path 到 documents 表
        supabase.table("documents").update({"storage_path": storage_path}).eq("id", document_id).execute()
        print(f"☁️  PDF 已上傳 Storage：{storage_path}")
    except Exception as e:
        print(f"⚠️  Storage 上傳失敗（繼續處理）: {e}")
        # Storage 上傳失敗不影響後續處理，只是之後無法提取圖片

    print(f"📖 開始背景處理：{title}（id: {document_id}）")

    # 丟到背景執行，立刻回傳
    background_tasks.add_task(
        asyncio.get_event_loop().run_in_executor,
        None,
        _process_document,
        tmp_path,
        document_id,
        title,
        enable_images,
    )

    return {
        "success": True,
        "document_id": document_id,
        "title": title,
        "status": "processing",
        "message": "上傳成功，AI 正在背景建立索引，請稍候..."
    }


@router.post("/image")
async def upload_image(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    course: str = Form(default="未分類"),
):
    """上傳圖片：Gemini 分析圖片內容後建立可搜尋的索引"""
    allowed = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in allowed:
        raise HTTPException(status_code=400, detail="支援 PNG/JPG/JPEG/WEBP/GIF 格式")

    if not title:
        title = os.path.splitext(file.filename)[0]

    content = await file.read()

    doc_result = supabase.table("documents").insert({
        "title": title,
        "course": course,
        "teacher": "",
        "file_name": file.filename,
        "status": "processing"
    }).execute()
    document_id = doc_result.data[0]["id"]

    background_tasks.add_task(
        asyncio.get_event_loop().run_in_executor,
        None,
        _process_image,
        content,
        document_id,
        title,
    )

    return {
        "success": True,
        "document_id": document_id,
        "title": title,
        "status": "processing",
        "message": "上傳成功，AI 正在分析圖片..."
    }


@router.get("/pdf-page-image/{document_id}/{page_num}")
async def get_page_image_description(document_id: str, page_num: int):
    """
    從 Supabase Storage 下載 PDF，擷取指定頁的圖片並用 Gemini 描述
    供例題提取、筆記生成時按需呼叫
    """
    # 取得 storage_path
    doc_result = supabase.table("documents").select("storage_path, title").eq("id", document_id).execute()
    if not doc_result.data:
        raise HTTPException(status_code=404, detail="找不到文件")

    storage_path = doc_result.data[0].get("storage_path")
    if not storage_path:
        raise HTTPException(status_code=404, detail="此文件沒有儲存 PDF（舊版上傳或 Storage 上傳失敗）")

    try:
        # 從 Storage 下載 PDF
        pdf_bytes = supabase.storage.from_("pdf-files").download(storage_path)

        # 寫入暫存檔
        with tempfile.NamedTemporaryFile(delete=False, suffix='.pdf') as tmp:
            tmp.write(pdf_bytes)
            tmp_path = tmp.name

        try:
            images = extract_images_from_page(tmp_path, page_num)
            if not images:
                return {"description": "", "message": f"第 {page_num} 頁無圖片"}

            # 分析第一張圖片
            description = await describe_image(images[0])
            return {"description": description, "page_num": page_num}
        finally:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"圖片提取失敗：{str(e)}")
