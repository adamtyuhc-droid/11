"""
Supabase 資料庫連線
"""
from supabase import create_client, Client
from app.core.config import settings

def get_supabase() -> Client:
    """取得 Supabase 客戶端（一般查詢用）"""
    return create_client(settings.SUPABASE_URL, settings.SUPABASE_ANON_KEY)

def get_supabase_admin() -> Client:
    """取得 Supabase 管理員客戶端（上傳/寫入用）"""
    return create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_KEY)

# 全域客戶端
supabase: Client = get_supabase_admin()
