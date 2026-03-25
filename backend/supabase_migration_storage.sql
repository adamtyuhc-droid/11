-- =====================================================
-- Migration：加入 Supabase Storage 支援 + 例題圖片欄位
-- 在 Supabase SQL Editor 執行
-- =====================================================

-- 1. documents 表加入 storage_path 欄位
--    記錄 PDF 在 pdf-files bucket 的路徑，格式：{document_id}/{filename}.pdf
ALTER TABLE documents
ADD COLUMN IF NOT EXISTS storage_path TEXT;

-- 2. examples 表加入 image_description 欄位
--    儲存對應頁圖片的 Gemini 描述（按需提取，不是每個例題都有）
ALTER TABLE examples
ADD COLUMN IF NOT EXISTS image_description TEXT DEFAULT '';

-- =====================================================
-- Supabase Storage Bucket 設定（需在 Storage UI 手動建立）
-- =====================================================
-- 步驟：
-- 1. 進入 Supabase Dashboard → Storage
-- 2. 點 "New bucket"
-- 3. Bucket name: pdf-files
-- 4. Public bucket: OFF（私有，需要 service key 才能存取）
-- 5. 按 Save
--
-- 說明：
-- - 上傳路徑格式：{document_id}/{filename}.pdf
-- - 後端用 SUPABASE_SERVICE_KEY 存取（已設定）
-- - 刪除文件時會同時刪除 Storage 中的 PDF
-- =====================================================

-- 完成！
SELECT 'Migration 完成：documents.storage_path, examples.image_description 已加入' as status;
