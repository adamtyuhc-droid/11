"""
Embedding 服務 - 使用 Voyage AI voyage-3 模型
"""
import voyageai
from app.core.config import settings

# 初始化 Voyage AI 客戶端
vo = voyageai.Client(api_key=settings.VOYAGE_API_KEY)

def embed_text(text: str) -> list[float]:
    """
    將單一文字轉換為向量
    返回：1024 維的浮點數列表
    """
    result = vo.embed(
        texts=[text],
        model=settings.VOYAGE_EMBEDDING_MODEL,
        input_type="document"  # 文件用 "document"，查詢用 "query"
    )
    return result.embeddings[0]

def embed_texts_batch(texts: list[str]) -> list[list[float]]:
    """
    批次 Embedding（效率更高）
    Voyage AI 每次最多 128 筆
    """
    all_embeddings = []
    batch_size = 128

    for i in range(0, len(texts), batch_size):
        batch = texts[i:i + batch_size]
        result = vo.embed(
            texts=batch,
            model=settings.VOYAGE_EMBEDDING_MODEL,
            input_type="document"
        )
        all_embeddings.extend(result.embeddings)

    return all_embeddings

def embed_query(query: str) -> list[float]:
    """
    將使用者問題轉換為向量
    注意：查詢用 input_type="query"，與文件不同
    """
    result = vo.embed(
        texts=[query],
        model=settings.VOYAGE_EMBEDDING_MODEL,
        input_type="query"  # 查詢用 query，效果更好
    )
    return result.embeddings[0]
