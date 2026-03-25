"""
多格式檔案內容提取服務
支援：PDF, 圖片, Word, Excel, CSV, PowerPoint, 純文字
不 embedding，直接回傳文字/圖片 bytes 給 Gemini 使用
"""
import io
from fastapi import UploadFile


async def extract_file_content(file: UploadFile) -> dict:
    """
    從上傳的檔案提取文字和圖片
    Returns:
        {
            "type": "pdf|image|docx|xlsx|csv|pptx|text",
            "text": "提取的文字內容",
            "images": [bytes, ...],  # 圖片 bytes list（圖片類型才有）
            "filename": "檔名"
        }
    """
    filename = file.filename or ""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    content = await file.read()

    # 圖片類型
    if ext in ("png", "jpg", "jpeg", "webp", "gif", "bmp"):
        return {"type": "image", "text": "", "images": [content], "filename": filename}

    # PDF
    if ext == "pdf":
        return {"type": "pdf", "text": _extract_pdf(content), "images": [], "filename": filename}

    # Word
    if ext == "docx":
        return {"type": "docx", "text": _extract_docx(content), "images": [], "filename": filename}

    # Excel
    if ext in ("xlsx", "xls"):
        return {"type": "xlsx", "text": _extract_xlsx(content), "images": [], "filename": filename}

    # CSV
    if ext == "csv":
        return {"type": "csv", "text": content.decode("utf-8", errors="replace"), "images": [], "filename": filename}

    # PowerPoint
    if ext in ("pptx", "ppt"):
        return {"type": "pptx", "text": _extract_pptx(content), "images": [], "filename": filename}

    # 純文字/Markdown
    if ext in ("txt", "md", "py", "js", "ts", "json", "xml", "html", "css"):
        return {"type": "text", "text": content.decode("utf-8", errors="replace"), "images": [], "filename": filename}

    # 未知格式：嘗試當文字讀
    try:
        text = content.decode("utf-8", errors="replace")
        return {"type": "text", "text": text, "images": [], "filename": filename}
    except Exception:
        return {"type": "unknown", "text": f"[無法讀取檔案：{filename}]", "images": [], "filename": filename}


def _extract_pdf(content: bytes) -> str:
    try:
        import pdfplumber
        text_parts = []
        with pdfplumber.open(io.BytesIO(content)) as pdf:
            for page in pdf.pages:
                t = page.extract_text()
                if t:
                    text_parts.append(t)
        return "\n\n".join(text_parts)
    except Exception as e:
        return f"[PDF 提取失敗：{e}]"


def _extract_docx(content: bytes) -> str:
    try:
        from docx import Document
        doc = Document(io.BytesIO(content))
        return "\n".join(p.text for p in doc.paragraphs if p.text.strip())
    except Exception as e:
        return f"[Word 提取失敗：{e}]"


def _extract_xlsx(content: bytes) -> str:
    try:
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        parts = []
        for sheet in wb.worksheets:
            parts.append(f"[工作表：{sheet.title}]")
            for row in sheet.iter_rows(values_only=True):
                cells = [str(c) if c is not None else "" for c in row]
                if any(cells):
                    parts.append("\t".join(cells))
        return "\n".join(parts)
    except Exception as e:
        return f"[Excel 提取失敗：{e}]"


def _extract_pptx(content: bytes) -> str:
    try:
        from pptx import Presentation
        prs = Presentation(io.BytesIO(content))
        parts = []
        for i, slide in enumerate(prs.slides, 1):
            parts.append(f"[投影片 {i}]")
            for shape in slide.shapes:
                if shape.has_text_frame:
                    for para in shape.text_frame.paragraphs:
                        t = para.text.strip()
                        if t:
                            parts.append(t)
        return "\n".join(parts)
    except Exception as e:
        return f"[PPT 提取失敗：{e}]"
