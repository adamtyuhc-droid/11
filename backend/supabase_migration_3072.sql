-- =====================================================
-- 遷移到 Gemini Embedding 2 Preview (1536維)
-- 在 Supabase SQL Editor 執行
-- =====================================================

TRUNCATE TABLE memory_store;
TRUNCATE TABLE chunks;

DROP INDEX IF EXISTS chunks_embedding_idx;
DROP INDEX IF EXISTS memory_store_embedding_idx;

ALTER TABLE chunks
  ALTER COLUMN embedding TYPE vector(1536) USING NULL;

ALTER TABLE memory_store
  ALTER COLUMN embedding TYPE vector(1536) USING NULL;

CREATE INDEX chunks_embedding_idx ON chunks
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

CREATE INDEX memory_store_embedding_idx ON memory_store
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 50);

CREATE OR REPLACE FUNCTION match_chunks(
    query_embedding vector(1536),
    match_count INT DEFAULT 5,
    filter_document_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID, document_id UUID, content TEXT,
    content_type TEXT, section TEXT, page_num INTEGER, similarity FLOAT
)
LANGUAGE plpgsql AS $$
BEGIN
    RETURN QUERY
    SELECT c.id, c.document_id, c.content, c.content_type, c.section, c.page_num,
           1 - (c.embedding <=> query_embedding) AS similarity
    FROM chunks c
    WHERE (filter_document_id IS NULL OR c.document_id = filter_document_id)
    ORDER BY c.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

CREATE OR REPLACE FUNCTION match_memory(
    query_embedding vector(1536),
    match_threshold FLOAT DEFAULT 0.85,
    match_count INT DEFAULT 1
)
RETURNS TABLE (
    id UUID, question_summary TEXT, answer_summary TEXT,
    usage_count INTEGER, similarity FLOAT
)
LANGUAGE plpgsql AS $$
BEGIN
    RETURN QUERY
    SELECT m.id, m.question_summary, m.answer_summary, m.usage_count,
           1 - (m.embedding <=> query_embedding) AS similarity
    FROM memory_store m
    WHERE 1 - (m.embedding <=> query_embedding) > match_threshold
    ORDER BY m.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- 完成！gemini-embedding-2-preview 1536維
