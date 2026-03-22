-- ============================================================
-- 化工系 AI 智能圖書館 - 多用戶 RLS 設定
-- 在 Supabase SQL Editor 執行此檔案
-- ============================================================

-- Step 1: 在現有資料表加入 user_id 欄位
ALTER TABLE documents ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE memory_store ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- Step 2: 加入 is_public 欄位（老師上傳的公共教材）
ALTER TABLE documents ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT false;

-- Step 3: 啟用 RLS
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_toc ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory_store ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- documents 資料表政策
-- ============================================================

-- 讀取：自己的文件 + 公共教材
CREATE POLICY "documents_select" ON documents
  FOR SELECT USING (
    user_id = auth.uid() OR is_public = true
  );

-- 新增：只能新增自己的文件
CREATE POLICY "documents_insert" ON documents
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- 更新：只能更新自己的文件
CREATE POLICY "documents_update" ON documents
  FOR UPDATE USING (user_id = auth.uid());

-- 刪除：只能刪除自己的文件
CREATE POLICY "documents_delete" ON documents
  FOR DELETE USING (user_id = auth.uid());

-- ============================================================
-- chunks 資料表政策
-- ============================================================

-- 讀取：自己的 chunk + 公共教材的 chunk
CREATE POLICY "chunks_select" ON chunks
  FOR SELECT USING (
    user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = chunks.document_id AND d.is_public = true
    )
  );

-- 新增：只能新增自己的 chunk
CREATE POLICY "chunks_insert" ON chunks
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- 刪除：只能刪除自己的 chunk
CREATE POLICY "chunks_delete" ON chunks
  FOR DELETE USING (user_id = auth.uid());

-- ============================================================
-- document_toc 資料表政策
-- ============================================================

-- 讀取：自己的目錄 + 公共教材目錄
CREATE POLICY "toc_select" ON document_toc
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = document_toc.document_id
      AND (d.user_id = auth.uid() OR d.is_public = true)
    )
  );

-- 新增
CREATE POLICY "toc_insert" ON document_toc
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = document_toc.document_id
      AND d.user_id = auth.uid()
    )
  );

-- ============================================================
-- memory_store 資料表政策
-- ============================================================

-- 讀取：自己的記憶（未來可設定共享）
CREATE POLICY "memory_select" ON memory_store
  FOR SELECT USING (user_id = auth.uid() OR user_id IS NULL);

-- 新增
CREATE POLICY "memory_insert" ON memory_store
  FOR INSERT WITH CHECK (true);

-- ============================================================
-- 更新 match_chunks RPC 函數（加入 user_id 過濾）
-- ============================================================

CREATE OR REPLACE FUNCTION match_chunks(
  query_embedding vector(1024),
  match_count int DEFAULT 5,
  filter_document_id uuid DEFAULT NULL,
  filter_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  content text,
  content_type text,
  section text,
  page_num int,
  similarity float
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
  JOIN documents d ON d.id = c.document_id
  WHERE
    (filter_document_id IS NULL OR c.document_id = filter_document_id)
    AND (
      c.user_id = filter_user_id
      OR d.is_public = true
    )
  ORDER BY c.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;
