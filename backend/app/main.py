"""
FastAPI 主程式入口
啟動指令：uvicorn app.main:app --reload
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import upload, chat, examples, notes, conversations, practice, subjects
from app.core.config import settings

app = FastAPI(
    title="化工系 AI 智能圖書館",
    description="基於 RAG 的化工知識問答系統",
    version="1.0.0"
)

# CORS 設定（允許前端連線）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "https://你的前端網域.vercel.app"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 註冊路由
app.include_router(upload.router)
app.include_router(chat.router)
app.include_router(examples.router)
app.include_router(notes.router)
app.include_router(conversations.router)
app.include_router(practice.router)
app.include_router(subjects.router)


@app.get("/")
async def root():
    return {
        "message": "化工系 AI 智能圖書館 API",
        "status": "running",
        "docs": "/docs"
    }


@app.get("/health")
async def health_check():
    """檢查 API Keys 是否設定正確"""
    try:
        settings.validate()
        return {"status": "ok", "environment": settings.ENVIRONMENT}
    except ValueError as e:
        return {"status": "error", "message": str(e)}
