"""
API：文件上傳與處理
"""
import os
import tempfile
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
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


@router.post("/document")
async def upload_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    course: str = Form(default="未分類"),
    teacher: str = Form(default=""),
):
    """
    上傳 PDF 並自動處理：
    解析目錄 → 切割 chunks → Embedding → 存入 Supabase
    """

    # 檢查檔案格式
    if not file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="目前只支援 PDF 格式")

    # title 未提供時使用檔名（去除副檔名）
    if not title:
        title = os.path.splitext(file.filename)[0]

    # 儲存暫存檔
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdf') as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        print(f"📖 開始處理：{title}")

        # Step 1: 建立文件記錄
        doc_result = supabase.table("documents").insert({
            "title": title,
            "course": course,
            "teacher": teacher,
            "file_name": file.filename,
            "status": "processing"
        }).execute()
        document_id = doc_result.data[0]["id"]

        # Step 2: 擷取目錄
        toc = extract_toc(tmp_path)
        print(f"📑 目錄：{len(toc)} 個章節")

        # 儲存目錄
        if toc:
            supabase.table("document_toc").insert([
                {**item, "document_id": document_id}
                for item in toc
            ]).execute()

        # Step 3: 擷取頁面
        pages = extract_pages(tmp_path)

        # Step 4: 切割 chunks
        chunks = chunk_by_toc(pages, toc)

        # Step 5: 批次 Embedding
        texts = [c["content"] for c in chunks]
        print(f"🔢 開始 Embedding {len(texts)} 個 chunks...")
        embeddings = embed_texts_batch(texts)

        # Step 6: 處理有圖片的頁面
        image_chunks = []
        for page in pages:
            if page["has_images"]:
                images = extract_images_from_page(tmp_path, page["page_num"])
                for img_bytes in images[:3]:  # 每頁最多處理3張圖
                    try:
                        description = await describe_image(img_bytes)
                        image_chunks.append({
                            "content": description,
                            "section": f"第 {page['page_num']} 頁圖片",
                            "section_level": 3,
                            "chunk_index": 0,
                            "start_page": page["page_num"],
                            "end_page": page["page_num"],
                            "content_type": "figure"
                        })
                    except Exception as e:
                        print(f"⚠️  圖片描述失敗 p.{page['page_num']}: {e}")

        if image_chunks:
            image_texts = [c["content"] for c in image_chunks]
            image_embeddings = embed_texts_batch(image_texts)
            chunks.extend(image_chunks)
            embeddings.extend(image_embeddings)

        # Step 7: 存入 Supabase
        records = []
        for i, (chunk, emb) in enumerate(zip(chunks, embeddings)):
            records.append({
                "document_id": document_id,
                "content": chunk["content"],
                "content_type": chunk["content_type"],
                "section": chunk["section"],
                "section_level": chunk["section_level"],
                "chunk_index": chunk["chunk_index"],
                "page_num": chunk["start_page"],
                "embedding": emb
            })

        # 分批插入（每批50筆）
        for i in range(0, len(records), 50):
            supabase.table("chunks").insert(records[i:i+50]).execute()

        # 更新文件狀態
        supabase.table("documents").update({
            "status": "ready",
            "chunk_count": len(records),
            "toc_count": len(toc)
        }).eq("id", document_id).execute()

        return {
            "success": True,
            "document_id": document_id,
            "title": title,
            "chunks_created": len(records),
            "toc_sections": len(toc),
            "pages_processed": len(pages)
        }

    except Exception as e:
        # 失敗時更新狀態
        if 'document_id' in locals():
            supabase.table("documents").update({
                "status": "error"
            }).eq("id", document_id).execute()
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        os.unlink(tmp_path)  # 清除暫存檔
