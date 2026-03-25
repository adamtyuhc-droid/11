"""
執行這個腳本查看可用的 embedding 模型
python check_embedding_models.py
"""
import httpx
import os
from dotenv import load_dotenv
load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")

# 列出所有模型，過濾出支援 embedContent 的
resp = httpx.get(
    "https://generativelanguage.googleapis.com/v1beta/models",
    params={"key": API_KEY}
)
models = resp.json().get("models", [])

print("=== 支援 embedContent 的模型 ===")
for m in models:
    methods = m.get("supportedGenerationMethods", [])
    if "embedContent" in methods:
        print(f"  名稱: {m['name']}")
        print(f"  顯示: {m.get('displayName', '')}")
        print()
