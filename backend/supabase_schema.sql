-- ========================================
-- 化工系 AI 智能圖書館 - Supabase 資料庫設定
-- 在 Supabase SQL Editor 執行這個檔案
-- ========================================

-- 啟用 pgvector 擴充套件
CREATE EXTENSION IF NOT EXISTS vector;

-- =====================
-- 1. 文件表（原文書、講義）
-- =====================
CREATE TABLE documents (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title TEXT NOT NULL,
    course TEXT NOT NULL,
    teacher TEXT DEFAULT '',
    file_name TEXT,
    status TEXT DEFAULT 'processing',  -- processing | ready | error
    chunk_count INTEGER DEFAULT 0,
    toc_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- 2. 目錄表
-- =====================
CREATE TABLE document_toc (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    level INTEGER,          -- 1=大標, 2=小標, 3=子標
    title TEXT,
    page INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- 3. 向量段落表（核心）
-- =====================
CREATE TABLE chunks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    content_type TEXT DEFAULT 'text',   -- text | figure | formula | table
    section TEXT,
    section_level INTEGER DEFAULT 1,
    chunk_index INTEGER DEFAULT 0,
    page_num INTEGER,
    embedding vector(1024),             -- voyage-3 是 1024 維
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- 4. 記憶庫（自我學習）
-- =====================
CREATE TABLE memory_store (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    question_summary TEXT NOT NULL,
    question_type TEXT,                 -- concept | calculation | design | comparison
    subject_tags TEXT[],
    answer_summary TEXT,
    source_chunk_ids UUID[],
    embedding vector(1024),
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_used_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- 5. 建立向量搜尋索引（加速查詢）
-- =====================
CREATE INDEX ON chunks USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100);

CREATE INDEX ON memory_store USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 50);

-- =====================
-- 6. 向量搜尋 RPC 函數
-- =====================

-- 搜尋知識庫 chunks
CREATE OR REPLACE FUNCTION match_chunks(
    query_embedding vector(1024),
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

-- 搜尋記憶庫
CREATE OR REPLACE FUNCTION match_memory(
    query_embedding vector(1024),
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

-- =====================
-- 完成！
-- =====================
-- 執行後你會有：
-- ✅ 4 張資料表
-- ✅ 向量搜尋索引
-- ✅ 2 個 RPC 搜尋函數
