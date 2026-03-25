"""
RAG 核心服務
流程：問題拆解 → 記憶庫搜尋 → 向量搜尋 → 生成回答 → 儲存記憶
"""
from app.core.database import supabase
from app.services.embedding_service import embed_query_async as embed_query, embed_texts_batch_async as embed_texts_batch
from app.services.gemini_service import decompose_query, generate_answer
from app.core.config import settings


# =====================
# 1. 向量搜尋
# =====================
async def vector_search(query_embedding: list[float], top_k: int = 5, document_id: str = None) -> list[dict]:
    """
    在 Supabase pgvector 中搜尋最相似的 chunks
    """
    # 呼叫 Supabase RPC 函數進行向量搜尋
    params = {
        "query_embedding": query_embedding,
        "match_count": top_k
    }
    if document_id:
        params["filter_document_id"] = document_id

    try:
        result = supabase.rpc("match_chunks", params).execute()
        data = result.data or []
        if not data:
            print(f"  ⚠️  vector_search: 0 結果（document_id={document_id}）")
        return data
    except Exception as e:
        print(f"  ❌ vector_search 錯誤: {type(e).__name__}: {e}")
        return []


# =====================
# 2. 記憶庫搜尋
# =====================
async def search_memory(query_embedding: list[float], threshold: float = 0.85) -> dict | None:
    """
    搜尋記憶庫，找相似的已解決問題
    threshold: 相似度門檻，越高越嚴格
    """
    result = supabase.rpc("match_memory", {
        "query_embedding": query_embedding,
        "match_threshold": threshold,
        "match_count": 1
    }).execute()

    if result.data and len(result.data) > 0:
        memory = result.data[0]
        # 更新使用次數
        supabase.table("memory_store").update({
            "usage_count": memory.get("usage_count", 0) + 1
        }).eq("id", memory["id"]).execute()
        return memory

    return None


# =====================
# 3. 儲存記憶
# =====================
async def save_to_memory(
    question: str,
    question_type: str,
    key_concepts: list[str],
    answer: str,
    source_chunk_ids: list[str],
    embedding: list[float]
):
    """
    將解決的問題儲存到記憶庫
    """
    supabase.table("memory_store").insert({
        "question_summary": question[:500],  # 限制長度
        "question_type": question_type,
        "subject_tags": key_concepts,
        "answer_summary": answer[:2000],
        "source_chunk_ids": source_chunk_ids,
        "embedding": embedding,
        "usage_count": 0
    }).execute()


# =====================
# 4. 主要 RAG 流程
# =====================
async def ask(question: str, document_id: str = None, language: str = "zh-TW", file_context: dict = None) -> dict:
    """
    完整 RAG 問答流程

    1. 拆解問題
    2. 搜尋記憶庫（快速路徑）
    3. 向量搜尋知識庫
    4. 生成回答
    5. 儲存到記憶庫
    """

    # Step 1: 拆解問題
    print(f"📝 問題：{question}")
    decomposed = await decompose_query(question)
    question_type = decomposed.get("question_type", "concept")
    sub_questions = decomposed.get("sub_questions", [question])
    key_concepts = decomposed.get("key_concepts", [])

    # Step 2: 主問題的 embedding
    query_embedding = await embed_query(question)

    # Step 3: 搜尋記憶庫
    memory_hit = await search_memory(query_embedding)
    if memory_hit:
        print(f"記憶庫命中！(相似度: {memory_hit.get('similarity', 0):.2f})")
        return {
            "answer": memory_hit["answer_summary"],
            "source": "memory",
            "question_type": question_type,
            "from_memory": True,
            "usage_count": memory_hit.get("usage_count", 0)
        }

    # Step 4: 多路向量搜尋（主問題 + 子問題）
    all_chunks = []
    seen_ids = set()

    search_queries = [question] + sub_questions[:2]  # 最多用3個查詢
    for q in search_queries:
        q_embedding = await embed_query(q)
        results = await vector_search(q_embedding, top_k=3, document_id=document_id)
        for chunk in results:
            if chunk["id"] not in seen_ids:
                all_chunks.append(chunk)
                seen_ids.add(chunk["id"])

    print(f"🔍 找到 {len(all_chunks)} 個相關段落")

    if not all_chunks:
        return {
            "answer": "抱歉，在目前的知識庫中找不到相關資料。請確認是否已上傳相關教材。",
            "source": "none",
            "question_type": question_type,
            "from_memory": False
        }

    # Step 5: 生成回答
    result = await generate_answer(question, all_chunks, language=language, file_context=file_context)

    # Step 6: 儲存到記憶庫（背景執行）
    try:
        source_ids = [c["id"] for c in all_chunks]
        await save_to_memory(
            question=question,
            question_type=question_type,
            key_concepts=key_concepts,
            answer=result["answer"],
            source_chunk_ids=source_ids,
            embedding=query_embedding
        )
        print("💾 已儲存到記憶庫")
    except Exception as e:
        print(f"⚠️  記憶庫儲存失敗：{e}")

    return {
        **result,
        "question_type": question_type,
        "sub_questions": sub_questions,
        "key_concepts": key_concepts,
        "from_memory": False,
        "chunks_used": len(all_chunks)
    }
