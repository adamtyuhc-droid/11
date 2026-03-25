"""
系統設定 - 從 .env 載入所有環境變數
"""
import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    # === API Keys ===
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")

    # === Supabase ===
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_ANON_KEY: str = os.getenv("SUPABASE_ANON_KEY", "")
    SUPABASE_SERVICE_KEY: str = os.getenv("SUPABASE_SERVICE_KEY", "")

    # === AI 模型設定 ===
    GEMINI_MODEL: str = "gemini-2.5-pro"           # 重要問答用（最高品質）
    GEMINI_FAST_MODEL: str = "gemini-2.5-flash"     # 簡單任務用（比 Pro 便宜）
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-2-preview"
    EMBEDDING_DIMENSION: int = 1536  # 裁切至 1536（pgvector ivfflat 上限 2000）

    # === 文件處理設定 ===
    MAX_FILE_SIZE_MB: int = int(os.getenv("MAX_FILE_SIZE_MB", "50"))
    CHUNK_SIZE: int = int(os.getenv("CHUNK_SIZE", "800"))
    CHUNK_OVERLAP: int = int(os.getenv("CHUNK_OVERLAP", "100"))

    # === 系統設定 ===
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")

    def validate(self):
        """檢查必要的 API Key 是否都有設定"""
        missing = []
        if not self.GEMINI_API_KEY:
            missing.append("GEMINI_API_KEY")
        if not self.SUPABASE_URL:
            missing.append("SUPABASE_URL")
        if missing:
            raise ValueError(f"缺少必要的環境變數：{', '.join(missing)}")
        return True

settings = Settings()
