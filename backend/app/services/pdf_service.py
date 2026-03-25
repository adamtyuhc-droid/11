"""
PDF 解析服務
處理：目錄識別、文字擷取、公式/圖片偵測、段落切割
"""
import pdfplumber
import fitz  # PyMuPDF
import io
from PIL import Image
from app.core.config import settings


# =====================
# 1. 目錄識別
# =====================
def extract_toc(pdf_path: str) -> list[dict]:
    """
    從 PDF 擷取目錄結構
    返回：[{level, title, page}, ...]
    """
    toc = []

    # 方法1：用 PyMuPDF 直接讀取 PDF 書籤（最準確）
    doc = fitz.open(pdf_path)
    pdf_toc = doc.get_toc()  # [[level, title, page], ...]

    if pdf_toc:
        for item in pdf_toc:
            toc.append({
                "level": item[0],
                "title": item[1],
                "page": item[2]
            })
        print(f"✅ 從 PDF 書籤找到 {len(toc)} 個目錄項目")
    else:
        # 方法2：從第一頁文字嘗試識別目錄（備用）
        print("⚠️  PDF 無書籤，嘗試從文字識別目錄...")
        toc = _extract_toc_from_text(doc)

    doc.close()
    return toc


def _extract_toc_from_text(doc) -> list[dict]:
    """備用：從 PDF 文字識別目錄頁"""
    import re
    toc = []

    # 掃描前 20 頁找目錄
    for page_num in range(min(20, len(doc))):
        page = doc[page_num]
        text = page.get_text()

        # 偵測常見目錄格式
        lines = text.split('\n')
        for line in lines:
            line = line.strip()
            # 匹配 "Chapter X" 或 "X.X Title ... 頁碼"
            if re.match(r'^(Chapter|CHAPTER|\d+\.\d*)\s+.{3,}', line):
                # 嘗試提取頁碼
                page_match = re.search(r'(\d+)\s*$', line)
                page_num_ref = int(page_match.group(1)) if page_match else 0
                title = re.sub(r'\s*\d+\s*$', '', line).strip()

                level = 1 if line.lower().startswith('chapter') else 2
                toc.append({
                    "level": level,
                    "title": title,
                    "page": page_num_ref
                })

    return toc


# =====================
# 2. 文字與圖片擷取
# =====================
def extract_pages(pdf_path: str) -> list[dict]:
    """
    逐頁擷取 PDF 內容（文字 + 圖片位置）
    返回：[{page_num, text, has_images, has_tables}, ...]
    """
    pages = []

    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            page_data = {
                "page_num": i + 1,
                "text": page.extract_text() or "",
                "has_images": len(page.images) > 0,
                "has_tables": len(page.extract_tables()) > 0,
                "image_count": len(page.images)
            }
            pages.append(page_data)

    print(f"✅ 共擷取 {len(pages)} 頁")
    return pages


def extract_images_from_page(pdf_path: str, page_num: int) -> list[bytes]:
    """
    將指定頁面渲染成 PNG（整頁截圖，比提取嵌入圖片更準確）
    讓 AI 能看到完整的圖表和文字上下文，不會只看到 logo
    """
    doc = fitz.open(pdf_path)
    page = doc[page_num - 1]  # 0-indexed
    # 150 DPI：品質夠好又不會太大（約 1240x1700 px 的 A4）
    mat = fitz.Matrix(150 / 72, 150 / 72)
    pix = page.get_pixmap(matrix=mat)
    img_bytes = pix.tobytes("png")
    doc.close()
    return [img_bytes]


# =====================
# 3. 智慧段落切割（Chunking）
# =====================
def chunk_by_toc(pages: list[dict], toc: list[dict], chunk_size: int = None) -> list[dict]:
    """
    依照目錄結構切割文字成 chunks
    每個 chunk 包含：內容 + 章節資訊 + 頁碼
    """
    if chunk_size is None:
        chunk_size = settings.CHUNK_SIZE

    chunks = []

    # 如果有目錄，按章節切割
    if toc:
        for i, section in enumerate(toc):
            # 決定此章節的頁面範圍
            start_page = section["page"]
            end_page = toc[i + 1]["page"] - 1 if i + 1 < len(toc) else 9999

            # 收集此章節的所有文字
            section_text = ""
            for page in pages:
                if start_page <= page["page_num"] <= end_page:
                    section_text += page["text"] + "\n"

            # 如果章節太長，進一步切割
            if len(section_text) > chunk_size:
                sub_chunks = _split_text(section_text, chunk_size, settings.CHUNK_OVERLAP)
                for j, sub in enumerate(sub_chunks):
                    chunks.append({
                        "content": sub,
                        "section": section["title"],
                        "section_level": section["level"],
                        "chunk_index": j,
                        "start_page": start_page,
                        "end_page": end_page,
                        "content_type": "text"
                    })
            elif section_text.strip():
                chunks.append({
                    "content": section_text.strip(),
                    "section": section["title"],
                    "section_level": section["level"],
                    "chunk_index": 0,
                    "start_page": start_page,
                    "end_page": end_page,
                    "content_type": "text"
                })
    else:
        # 沒有目錄，直接按字數切割
        all_text = "\n".join(p["text"] for p in pages)
        sub_chunks = _split_text(all_text, chunk_size, settings.CHUNK_OVERLAP)
        for j, sub in enumerate(sub_chunks):
            chunks.append({
                "content": sub,
                "section": "未知章節",
                "section_level": 1,
                "chunk_index": j,
                "start_page": 1,
                "end_page": len(pages),
                "content_type": "text"
            })

    print(f"✅ 切割成 {len(chunks)} 個 chunks")
    return chunks


def _split_text(text: str, chunk_size: int, overlap: int) -> list[str]:
    """按字數切割文字，保留 overlap 確保上下文連續"""
    chunks = []
    start = 0
    text_len = len(text)

    while start < text_len:
        end = min(start + chunk_size, text_len)

        # 盡量在句號或換行處切割
        if end < text_len:
            for sep in ['\n\n', '\n', '. ', '。']:
                last_sep = text.rfind(sep, start, end)
                if last_sep > start + chunk_size // 2:
                    end = last_sep + len(sep)
                    break

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)

        start = max(start + 1, end - overlap)

    return chunks
