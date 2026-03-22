-- =====================================================
-- 從 Voyage AI (1024維) 遷移到 Gemini Embedding (768維)
-- 在 Supabase SQL Editor 執行
-- 警告：這會清空所有 chunks 和 memory_store 資料！
-- =====================================================

-- 1. 清空舊資料（維度不同，舊向量無法繼續用）
TRUNCATE TABLE memory_store;
TRUNCATE TABLE chunks;

-- 2. 刪除舊的向量索引
DROP INDEX IF EXISTS chunks_embedding_idx;
DROP INDEX IF EXISTS memory_store_embedding_idx;

-- 3. 修改 chunks 表的向量維度
ALTER TABLE chunks
  ALTER COLUMN embedding TYPE vector(768)
  USING embedding::text::vector(768);

-- 4. 修改 memory_store 表的向量維度
ALTER TABLE memory_store
  ALTER COLUMN embedding TYPE vector(768)
  USING embedding::text::vector(768);

-- 5. 重建向量搜尋索引（768維）
CREATE INDEX chunks_embedding_idx ON chunks
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

CREATE INDEX memory_store_embedding_idx ON memory_store
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 50);

-- 6. 更新 match_chunks RPC 函數
CREATE OR REPLACE FUNCTION match_chunks(
    query_embedding vector(768),
    match_count INT DEFAULT 5,
    filter_document_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    document_id UUID,
    content TEXT,
    content_type TEXT,
    section TEXT,
    page_num INTEGER,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id,
        c.document_id,
        c.content,
        c.content_type,
        c.section,
        c.page_num,
        1 - (c.embedding <=> query_embedding) AS similarity
    FROM chunks c
    WHERE
        (filter_document_id IS NULL OR c.document_id = filter_document_id)
    ORDER BY c.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- 7. 更新 match_memory RPC 函數
CREATE OR REPLACE FUNCTION match_memory(
    query_embedding vector(768),
    match_threshold FLOAT DEFAULT 0.85,
    match_count INT DEFAULT 1
)
RETURNS TABLE (
    id UUID,
    question_summary TEXT,
    answer_summary TEXT,
    usage_count INTEGER,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        m.id,
        m.question_summary,
        m.answer_summary,
        m.usage_count,
        1 - (m.embedding <=> query_embedding) AS similarity
    FROM memory_store m
    WHERE 1 - (m.embedding <=> query_embedding) > match_threshold
    ORDER BY m.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- =====================================================
-- 完成！現在可以用 Gemini text-embedding-004 (768維) 了
-- 記得重新上傳 PDF 以重建向量索引
-- =====================================================
