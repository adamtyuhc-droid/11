"""
API：學生問答介面（支援文字 + 檔案上傳）
"""
from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from typing import Optional
from pydantic import BaseModel
from app.services.rag_service import ask
from app.services.file_service import extract_file_content

router = APIRouter(prefix="/chat", tags=["問答"])


class QuestionResponse(BaseModel):
    answer: str
    question_type: str
    from_memory: bool
    sources: list[dict] = []
    sub_questions: list[str] = []
    key_concepts: list[str] = []
    chunks_used: int = 0


@router.post("/ask", response_model=QuestionResponse)
async def ask_question(
    question: str = Form(...),
    language: str = Form(default="zh-TW"),
    document_id: Optional[str] = Form(default=None),
    conversation_id: Optional[str] = Form(default=None),
    file: Optional[UploadFile] = File(default=None),
):
    """
    學生問答主要 API
    支援純文字問題，或附加檔案（圖片/PDF/Word/Excel/PPT/CSV/TXT）
    """
    if not question.strip():
        raise HTTPException(status_code=400, detail="問題不能為空")
    if len(question) > 2000:
        raise HTTPException(status_code=400, detail="問題太長（最多2000字）")

    # 提取上傳檔案內容
    file_context = None
    if file and file.filename:
        try:
            file_context = await extract_file_content(file)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"檔案讀取失敗：{e}")

    result = await ask(
        question=question,
        document_id=document_id,
        language=language,
        file_context=file_context,
    )

    return QuestionResponse(**result)
