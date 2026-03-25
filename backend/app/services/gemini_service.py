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


def _safe_json_loads(text: str):
    """
    解析 Gemini 回傳的 JSON，處理 LaTeX 反斜線造成的 invalid escape 問題。
    合法 JSON escape：backslash + " / b f n r t 或 u+4hex。
    LaTeX 指令（frac, mu, Delta, unit 等）的反斜線都是非法 escape，需先轉義。
    """
    import json, re

    def _fix_escapes(s: str) -> str:
        # 1. 先把 \uXXXX 不合法的（後面不接4位hex）修掉
        s = re.sub(r'\\u(?![0-9a-fA-F]{4})', r'\\\\u', s)
        # 2. 再把所有不合法的 escape 修掉（\" \\ \/ \b \f \n \r \t 以外）
        s = re.sub(r'\\(?!["\\/bfnrtu])', r'\\\\', s)
        return s

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        try:
            return json.loads(_fix_escapes(text))
        except json.JSONDecodeError:
            # 最後手段：只對 JSON 字串值內的反斜線做轉義
            # 找出所有 "..." 字串並修正其中的反斜線
            def fix_string_value(m):
                inner = m.group(1)
                inner = _fix_escapes(inner)
                return '"' + inner + '"'
            fixed2 = re.sub(r'"((?:[^"\\]|\\.)*)"', fix_string_value, text)
            return json.loads(fixed2)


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
        model=settings.GEMINI_FAST_MODEL,  # 問題拆解用 flash（簡單 JSON，不需要 Pro）
        contents=prompt
    )

    import re
    text = response.text.strip()
    text = re.sub(r'```json\s*', '', text)
    text = re.sub(r'```\s*', '', text)
    return _safe_json_loads(text)


# =====================
# 1.5 對話標題生成
# =====================
async def generate_conversation_title(first_message: str) -> str:
    """根據對話第一條訊息生成 3-6 字標題"""
    prompt = f"""根據以下問題，生成一個 3-6 個字的對話標題（不要標點符號、不要引號）：

問題：{first_message[:200]}

只回傳標題文字，不要其他內容。"""
    try:
        response = client.models.generate_content(model=settings.GEMINI_FAST_MODEL, contents=prompt)
        title = response.text.strip().replace('"', '').replace("'", '').replace('「', '').replace('」', '')
        return title[:20] if title else "新對話"
    except Exception:
        return "新對話"


# =====================
# 2. 問答生成（RAG Answer Generation）
# =====================
async def generate_answer(question: str, context_chunks: list[dict], language: str = "zh-TW",
                          file_context: dict = None) -> dict:
    context_text = ""
    for i, chunk in enumerate(context_chunks, 1):
        context_text += f"\n【參考段落 {i}】"
        context_text += f"\n來源：{chunk.get('source', '未知')} | 章節：{chunk.get('section', '')}"
        context_text += f"\n內容：{chunk.get('content', '')}\n"

    # 檔案上傳的額外 context
    file_section = ""
    if file_context:
        if file_context.get("text"):
            file_section = f"\n\n【上傳檔案內容：{file_context.get('filename', '附件')}】\n{file_context['text'][:3000]}"

    has_rag = bool(context_text.strip())
    if has_rag:
        rules = "1. 優先根據參考資料和上傳檔案回答\n2. 如有數學公式，用 LaTeX 格式表示（用 $...$ 包住）\n3. 回答要清楚有條理，適合大學生理解\n4. 最後標注引用來源\n5. 如果資料不足以回答，明確說明"
    else:
        rules = "1. 根據上傳的檔案內容回答\n2. 如有數學公式，用 LaTeX 格式表示（用 $...$ 包住）\n3. 回答要清楚有條理，適合大學生理解"

    prompt = f"""你是一個化學工程學習助理。請根據以下資料回答問題。

問題：{question}{file_section}

{"參考資料：" + context_text if has_rag else ""}
回答規則：
{rules}

{"請用繁體中文回答。" if language == "zh-TW" else "Please respond in English."}"""

    # 如果有圖片，加入 vision 內容
    contents: list = [prompt]
    if file_context and file_context.get("images"):
        for img_bytes in file_context["images"][:3]:  # 最多3張圖
            contents.append(types.Part.from_bytes(data=img_bytes, mime_type="image/png"))

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=contents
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
async def describe_image(image_bytes: bytes, context: str = "", model: str = None) -> str:
    if model is None:
        model = settings.GEMINI_FAST_MODEL
    prompt = f"""這是化學工程教科書的一頁截圖。
{'上下文：' + context if context else ''}

請專注於頁面中的**技術性圖表**（流程圖、相圖、設備圖、示意圖、數學公式圖、表格等），忽略頁首、頁尾、大學標誌、出版社 logo、裝飾性圖案等非技術元素。

如果這頁有技術圖表，請描述：
1. 圖表類型（流程圖/相圖/設備圖/公式/表格）
2. 主要內容和關鍵數值/標注
3. 圖表的物理或化學意義
4. 如果有公式或方程式，用 LaTeX 格式表示

如果這頁**沒有**技術圖表（只有文字或裝飾），請直接回答「此頁無技術圖表」。

用繁體中文描述。"""

    image_data = base64.b64encode(image_bytes).decode()

    response = client.models.generate_content(
        model=model,  # 圖片描述用較快的模型（預設 gemini-2.0-flash）
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type="image/png")
        ]
    )

    return response.text


# =====================
# 5. 例題擷取（Example Extraction）
# =====================
async def extract_examples_from_chunks(chunks: list[dict], language: str = "zh-TW") -> list[dict]:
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
3. 所有數學公式、方程式、變數請用 LaTeX 格式表示，inline 公式用 $...$ 包住，獨立公式用 $$...$$ 包住
4. 重要：JSON 字串中的反斜線必須使用雙反斜線，例如寫 \\frac 而非 \frac，寫 \\mu 而非 \mu
5. 只回傳 JSON，不要其他說明文字
6. {"solution 和 problem 請用繁體中文撰寫" if language == "zh-TW" else "Write problem and solution in English"}"""

    response = client.models.generate_content(
        model=settings.GEMINI_FAST_MODEL,  # 例題擷取用 flash（pattern matching，不需深度推理）
        contents=prompt
    )

    text = response.text.strip()
    text = re.sub(r'```json\s*', '', text)
    text = re.sub(r'```\s*', '', text)
    return _safe_json_loads(text)


# =====================
# 6. 學習筆記生成（Study Notes Generation）
# =====================
async def generate_study_notes(messages: list[dict], language: str = "zh-TW") -> str:
    """
    從對話歷史生成學習筆記 (Markdown 格式)
    messages: [{"role": "user"/"assistant", "content": "..."}]
    """
    conversation_text = ""
    for msg in messages:
        role_label = "學生" if msg.get("role") == "user" else "助理"
        conversation_text += f"\n**{role_label}**：{msg.get('content', '')}\n"

    lang_instruction = "請生成繁體中文的 Markdown 格式學習筆記" if language == "zh-TW" else "Please generate the study notes in English Markdown format"
    prompt = f"""你是一個化學工程學習助理。請根據以下對話記錄，整理成結構化的學習筆記。

對話記錄：
{conversation_text}

{lang_instruction}，包含以下章節（如果對話中有相關內容才加入）：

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
        model=settings.GEMINI_FAST_MODEL,  # 學習筆記整理用 flash（結構化任務，不需要 Pro）
        contents=prompt
    )

    return response.text


# =====================
# 3.5 練習題目提取
# =====================
async def extract_practice_questions(text: str, filename: str = "") -> list[dict]:
    """
    從任意文件文字中提取練習題目（考古題/作業題/段考題）
    Returns: [{"question": "...", "answer": "..."}, ...]
    answer 為 None 表示原始文件無解答
    """
    import re
    prompt = f"""你是一個題目解析器。請從以下文件中提取所有題目。

文件名：{filename}
文件內容：
{text[:6000]}

請找出所有題目（選擇題、計算題、問答題、填充題等），以 JSON 陣列格式回傳：
[
  {{
    "question": "完整題目敘述（包含題號、條件、問題）",
    "answer": "解答（如果文件有附解答則填入，否則填 null）"
  }}
]

注意：
1. 保留題目的完整內容，包括所有條件和數據
2. 如有數學公式用 LaTeX ($...$) 表示，JSON 中反斜線用雙反斜線（\\\\frac）
3. 如果文件沒有解答，answer 填 null
4. 只回傳 JSON，不要其他說明"""

    response = client.models.generate_content(model=settings.GEMINI_FAST_MODEL, contents=prompt)
    import re as _re
    text_out = response.text.strip()
    text_out = _re.sub(r'```json\s*', '', text_out)
    text_out = _re.sub(r'```\s*', '', text_out)
    try:
        return _safe_json_loads(text_out)
    except Exception:
        return []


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
        model=settings.GEMINI_FAST_MODEL,  # 目錄解析用 flash（格式固定，不需要 Pro）
        contents=prompt
    )

    import re
    text = response.text.strip()
    text = re.sub(r'```json\s*', '', text)
    text = re.sub(r'```\s*', '', text)
    return _safe_json_loads(text)
