"""
API：學生問答介面
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.services.rag_service import ask

router = APIRouter(prefix="/chat", tags=["問答"])


class QuestionRequest(BaseModel):
    question: str
    document_id: str | None = None  # 可指定只搜尋某本書


class QuestionResponse(BaseModel):
    answer: str
    question_type: str
    from_memory: bool
    sources: list[dict] = []
    sub_questions: list[str] = []
    key_concepts: list[str] = []
    chunks_used: int = 0


@router.post("/ask", response_model=QuestionResponse)
async def ask_question(request: QuestionRequest):
    """
    學生問答主要 API
    """
    if not request.question.strip():
        raise HTTPException(status_code=400, detail="問題不能為空")

    if len(request.question) > 1000:
        raise HTTPException(status_code=400, detail="問題太長（最多1000字）")

    result = await ask(
        question=request.question,
        document_id=request.document_id
    )

    return QuestionResponse(**result)
