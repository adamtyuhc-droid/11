"""
Embedding 服務 - 使用 Google Gemini text-embedding-004
維度：768，輸入上限：2048 tokens，完全免費
"""
from google import genai
from google.genai import types
from app.core.config import settings

# 初始化 Gemini 客戶端
_client = genai.Client(api_key=settings.GEMINI_API_KEY)
EMBEDDING_MODEL = "text-embedding-004"


def embed_text(text: str) -> list[float]:
    """
    將單一文字轉換為向量（文件用）
    返回：768 維的浮點數列表
    """
    result = _client.models.embed_content(
        model=EMBEDDING_MODEL,
        contents=text,
        config=types.EmbedContentConfig(task_type="RETRIEVAL_DOCUMENT")
    )
    return list(result.embeddings[0].values)


def embed_texts_batch(texts: list[str]) -> list[list[float]]:
    """
    批次 Embedding
    Gemini embedding API 每次一筆，這裡逐筆呼叫
    """
    all_embeddings = []
    for text in texts:
        result = _client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=text,
            config=types.EmbedContentConfig(task_type="RETRIEVAL_DOCUMENT")
        )
        all_embeddings.append(list(result.embeddings[0].values))
    return all_embeddings


def embed_query(query: str) -> list[float]:
    """
    將使用者問題轉換為向量（查詢用）
    task_type="RETRIEVAL_QUERY" 讓語意搜尋效果更好
    """
    result = _client.models.embed_content(
        model=EMBEDDING_MODEL,
        contents=query,
        config=types.EmbedContentConfig(task_type="RETRIEVAL_QUERY")
    )
    return list(result.embeddings[0].values)
