-- =====================================================
-- 新增 examples 和 notes 資料表
-- 在 Supabase SQL Editor 執行
-- =====================================================

-- 1. 例題庫
CREATE TABLE IF NOT EXISTS examples (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    title TEXT,
    problem TEXT,
    solution TEXT,
    answer TEXT,
    section TEXT,
    page_num INTEGER,
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS examples_document_id_idx ON examples(document_id);

-- 2. 智能筆記
CREATE TABLE IF NOT EXISTS notes (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 完成！新增了 2 張資料表：examples、notes
-- =====================================================
