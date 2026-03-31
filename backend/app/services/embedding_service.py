"""
Embedding 服務 - 使用 Google Gemini Embedding 2 Preview
並發處理（最多 10 並發）+ 429 退避重試，1536維
Google Cloud 計費後限制 1500 RPM，10 並發安全無虞
預期效果：126 chunks 從 63 秒 → 約 10-15 秒（提速 4-6 倍）
"""
import asyncio
import sys
import httpx
from app.core.config import settings

# Windows 上 ProactorEventLoop 與 httpx 在背景執行緒有衝突，改用 SelectorEventLoop
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

EMBEDDING_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2-preview:embedContent"
OUTPUT_DIM = 1536
MAX_CONCURRENCY = 10  # 最多 10 個並發（1500 RPM / 60s = 25/s，10 並發保守安全）


async def _call_embed_async(client: httpx.AsyncClient, text: str, task_type: str) -> list[float]:
    """單一 async embedding 請求，含 429 / 5xx 退避重試"""
    body = {
        "model": "models/gemini-embedding-2-preview",
        "content": {"parts": [{"text": text}]},
        "taskType": task_type,
        "outputDimensionality": OUTPUT_DIM,
    }
    for attempt in range(6):
        resp = await client.post(
            EMBEDDING_URL,
            params={"key": settings.GEMINI_API_KEY},
            json=body,
            timeout=30,
        )
        if resp.status_code == 429:
            wait = 5 * (attempt + 1)  # 5s, 10s, 15s, 20s, 25s, 30s
            print(f"  ⏳ Rate limit，等待 {wait}s...")
            await asyncio.sleep(wait)
            continue
        if resp.status_code in (500, 502, 503, 504):
            wait = 2 ** attempt  # 指數退避：1, 2, 4, 8, 16, 32s
            print(f"  ⏳ 伺服器錯誤 {resp.status_code}，等待 {wait}s（第 {attempt + 1} 次）...")
            await asyncio.sleep(wait)
            continue
        resp.raise_for_status()
        return resp.json()["embedding"]["values"]
    raise Exception("Embedding API 超過重試上限")


async def _embed_batch_async(texts: list[str], task_type: str) -> list[list[float]]:
    """並發批次 Embedding，Semaphore 控制最多 MAX_CONCURRENCY 個並發"""
    semaphore = asyncio.Semaphore(MAX_CONCURRENCY)
    total = len(texts)
    results: list = [None] * total
    completed = [0]

    async with httpx.AsyncClient() as client:
        async def embed_one(i: int, text: str):
            async with semaphore:
                result = await _call_embed_async(client, text, task_type)
                results[i] = result
                completed[0] += 1
                if completed[0] % 10 == 0 or completed[0] == total:
                    print(f"  [Embedding] {completed[0]}/{total}")

        await asyncio.gather(*[embed_one(i, t) for i, t in enumerate(texts)])

    return results


# =====================
# 公開介面（同步，供 _process_document thread 使用）
# =====================

def embed_text(text: str) -> list[float]:
    """單一文字 embedding"""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(_embed_batch_async([text], "RETRIEVAL_DOCUMENT"))[0]
    finally:
        loop.close()


def embed_texts_batch(texts: list[str]) -> list[list[float]]:
    """批次 embedding（同步介面，內部用 async 並發加速）"""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(_embed_batch_async(texts, "RETRIEVAL_DOCUMENT"))
    finally:
        loop.close()


def embed_query(query: str) -> list[float]:
    """查詢 embedding（同步介面）"""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(_embed_batch_async([query], "RETRIEVAL_QUERY"))[0]
    finally:
        loop.close()


# =====================
# 公開介面（async，供 async 環境使用）
# =====================

async def embed_texts_batch_async(texts: list[str]) -> list[list[float]]:
    """批次 embedding（async 介面）"""
    return await _embed_batch_async(texts, "RETRIEVAL_DOCUMENT")


async def embed_query_async(query: str) -> list[float]:
    """查詢 embedding（async 介面）"""
    result = await _embed_batch_async([query], "RETRIEVAL_QUERY")
    return result[0]
