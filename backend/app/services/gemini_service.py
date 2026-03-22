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
# 5. 例題擷取（Example Extraction）
# =====================
async def extract_examples_from_chunks(chunks: list[dict]) -> list[dict]:
    """
    從 chunks 中提取例題（Example/例題/範例）
    Returns list of dicts with: title, problem, solution, answer, section, page_num, tags
    """
    import json, re

    # 合併 chunk 文字，保留來源資訊
    combined_text = ""
    for chunk in chunks:
        section = chunk.get("section", "")
        page_num = chunk.get("page_num", "")
        content = chunk.get("content", "")
        combined_text += f"\n[section={section}, page={page_num}]\n{content}\n"

    prompt = f"""你是化學工程教科書的解析器。請從以下教科書段落中找出所有的例題（worked examples）。

例題的常見格式包括：
- "Example 7.1", "Example 3-2"（英文）
- "例題 3.2", "例 5.1"（中文）
- "範例 2.1"（中文）
- 任何有編號且包含完整解題過程的題目

教科書段落：
{combined_text}

請將找到的每個例題以 JSON 陣列格式回傳，格式如下：
[
  {{
    "title": "Example 7.1 或 例題 3.2（例題標題/編號）",
    "problem": "題目敘述（完整的問題陳述）",
    "solution": "解題過程（逐步說明）",
    "answer": "最終答案（數值或結論）",
    "section": "所在章節名稱（從 section= 標記取得）",
    "page_num": 頁碼數字（從 page= 標記取得，找不到則為 null）,
    "tags": ["相關主題標籤1", "主題標籤2"]
  }}
]

注意：
1. 如果找不到任何例題，回傳空陣列 []
2. tags 請填入與例題相關的化工主題，如 "熱力學", "質量傳遞", "反應動力學" 等
3. 只回傳 JSON，不要其他說明文字"""

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=prompt
    )

    text = response.text.strip()
    text = re.sub(r'```json\s*', '', text)
    text = re.sub(r'```\s*', '', text)
    return json.loads(text)


# =====================
# 6. 學習筆記生成（Study Notes Generation）
# =====================
async def generate_study_notes(messages: list[dict]) -> str:
    """
    從對話歷史生成學習筆記 (Markdown 格式)
    messages: [{"role": "user"/"assistant", "content": "..."}]
    """
    conversation_text = ""
    for msg in messages:
        role_label = "學生" if msg.get("role") == "user" else "助理"
        conversation_text += f"\n**{role_label}**：{msg.get('content', '')}\n"

    prompt = f"""你是一個化學工程學習助理。請根據以下對話記錄，整理成結構化的學習筆記。

對話記錄：
{conversation_text}

請生成繁體中文的 Markdown 格式學習筆記，包含以下章節（如果對話中有相關內容才加入）：

## 重點概念
（列出對話中討論的核心概念與定義）

## 公式整理
（列出提到的重要公式，使用 LaTeX 格式 $...$ 表示數學符號）

## 例題解析
（整理對話中出現的例題或計算範例）

## 補充說明
（其他重要的補充資訊、注意事項或延伸知識）

注意：
1. 只整理對話中實際出現的內容，不要自行添加不相關的資訊
2. 使用清晰的 Markdown 格式（標題、列表、粗體等）
3. 確保筆記適合大學化工系學生閱讀和複習
4. 直接輸出 Markdown 內容，不要額外說明"""

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=prompt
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
