-- =====================================================
-- Phase 2 Migration: 對話持久化 + 練習區
-- 在 Supabase SQL Editor 執行
-- =====================================================

-- 1. 對話記錄表
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL DEFAULT '新對話',
  messages JSONB NOT NULL DEFAULT '[]',
  document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 練習區：題目類別
CREATE TABLE IF NOT EXISTS practice_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  course TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. 練習區：上傳的檔案
CREATE TABLE IF NOT EXISTS practice_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES practice_categories(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  original_name TEXT,
  storage_path TEXT,
  status TEXT DEFAULT 'processing',   -- processing | ready | error
  question_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. 練習區：提取出的題目（file_id 可為 NULL，用於從例題庫存入的題目）
CREATE TABLE IF NOT EXISTS practice_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID REFERENCES practice_files(id) ON DELETE CASCADE,   -- 可為 NULL
  category_id UUID REFERENCES practice_categories(id) ON DELETE CASCADE,
  question_num INTEGER,
  question TEXT NOT NULL,
  answer TEXT,
  answer_source TEXT DEFAULT 'ai',    -- 'file'（原始有解答）或 'ai'（AI生成）
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. 建立索引加速查詢
CREATE INDEX IF NOT EXISTS conversations_updated_idx ON conversations (updated_at DESC);
CREATE INDEX IF NOT EXISTS practice_questions_file_idx ON practice_questions (file_id);
CREATE INDEX IF NOT EXISTS practice_questions_category_idx ON practice_questions (category_id);
CREATE INDEX IF NOT EXISTS practice_files_category_idx ON practice_files (category_id);

-- =====================================================
-- 完成！現在可以使用對話持久化和練習區功能
-- =====================================================
