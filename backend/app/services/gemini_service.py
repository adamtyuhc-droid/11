"""
Gemini 服務 - 使用 Google GenAI 新版 SDK
處理：問答生成、問題拆解、圖形/公式識別
"""
from google import genai
from google.genai import types
from app.core.config import settings
import base64

# 初始化 Gemini 客戶端
client = genai.Client(api_key=settings.GEMINI_API_KEY)


# =====================
# 1. 問題拆解（Query Decomposition）
# =====================
async def decompose_query(question: str) -> dict:
    prompt = f"""你是一個化學工程專家。
請將以下問題拆解成 2-4 個子問題，用於精準檢索化工教科書內容。

原始問題：{question}

請用以下 JSON 格式回答：
{{
  "original": "原始問題",
  "question_type": "concept（概念）/ calculation（計算）/ design（設計）/ comparison（比較）",
  "sub_questions": [
    "子問題1（定義/基礎）",
    "子問題2（原理/機制）",
    "子問題3（應用/計算，如果有）"
  ],
  "key_concepts": ["關鍵概念1", "關鍵概念2"]
}}

只回傳 JSON，不要其他文字。"""

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=prompt
    )

    import json, re
    text = response.text.strip()
    text = re.sub(r'```json\s*', '', text)
    text = re.sub(r'```\s*', '', text)
    return json.loads(text)


# =====================
# 2. 問答生成（RAG Answer Generation）
# =====================
async def generate_answer(question: str, context_chunks: list[dict]) -> dict:
    context_text = ""
    for i, chunk in enumerate(context_chunks, 1):
        context_text += f"\n【參考段落 {i}】"
        context_text += f"\n來源：{chunk.get('source', '未知')} | 章節：{chunk.get('section', '')}"
        context_text += f"\n內容：{chunk.get('content', '')}\n"

    prompt = f"""你是一個化學工程學習助理。請根據以下教科書段落回答問題。

問題：{question}

參考資料：
{context_text}

回答規則：
1. 只能根據參考資料回答，不要自行發揮
2. 如有數學公式，用 LaTeX 格式表示（用 $...$ 包住）
3. 回答要清楚有條理，適合大學生理解
4. 最後標注引用來源
5. 如果參考資料不足以回答，明確說明

請用繁體中文回答。"""

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=prompt
    )

    return {
        "answer": response.text,
        "sources": [
            {
                "title": c.get("source", ""),
                "section": c.get("section", ""),
                "page": c.get("page_num", "")
            }
            for c in context_chunks
        ]
    }


# =====================
# 3. 圖形/公式識別（Vision）
# =====================
async def describe_image(image_bytes: bytes, context: str = "") -> str:
    prompt = f"""這是一個化學工程教科書中的圖片。
{'上下文：' + context if context else ''}

請詳細描述：
1. 圖片類型（流程圖/相圖/設備圖/數學公式/化學反應式）
2. 主要內容和關鍵數值
3. 物理/化學意義
4. 如果有公式，用 LaTeX 格式表示

用繁體中文描述。"""

    image_data = base64.b64encode(image_bytes).decode()

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type="image/png")
        ]
    )

    return response.text


# =====================
# 4. 目錄識別輔助
# =====================
async def extract_toc_structure(toc_text: str) -> list[dict]:
    prompt = f"""以下是化工教科書的目錄內容，請解析成結構化格式：

{toc_text}

回傳 JSON 格式：
[
  {{"level": 1, "title": "Chapter 1: Introduction", "page": 1}},
  {{"level": 2, "title": "1.1 Basic Concepts", "page": 5}}
]

只回傳 JSON 陣列。"""

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=prompt
    )

    import json, re
    text = response.text.strip()
    text = re.sub(r'```json\s*', '', text)
    text = re.sub(r'```\s*', '', text)
    return json.loads(text)
