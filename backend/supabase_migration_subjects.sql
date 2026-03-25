-- Migration: 新增科目表 (subjects) 和文件科目關聯
-- 在 Supabase SQL Editor 執行此檔案

-- 科目表（學生自建）
CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  color TEXT DEFAULT 'blue',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 在 documents 加科目關聯（可為 null = 未分類）
ALTER TABLE documents ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL;
