'use client'
import { useState, useRef, useEffect } from 'react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Document {
  id: string
  title: string
  course: string
  status: 'processing' | 'ready' | 'error'
  chunk_count: number
  created_at: string
}

export default function UploadPage() {
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [course, setCourse] = useState('')
  const [documents, setDocuments] = useState<Document[]>([])
  const [deleting, setDeleting] = useState<string | null>(null)
  const [enableImages, setEnableImages] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const pollTimers = useRef<Record<string, ReturnType<typeof setInterval>>>({})

  useEffect(() => {
    fetchDocuments()
    return () => { Object.values(pollTimers.current).forEach(clearInterval) }
  }, [])

  const fetchDocuments = async () => {
    try {
      const res = await fetch(`${API_URL}/upload/documents`)
      if (res.ok) {
        const data = await res.json()
        setDocuments(data.documents || [])
      }
    } catch { /* silent */ }
  }

  const startPolling = (id: string) => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/upload/status/${id}`)
        if (!res.ok) return
        const data = await res.json()
        setDocuments(prev => prev.map(d =>
          d.id === id ? { ...d, status: data.status, chunk_count: data.chunk_count } : d
        ))
        if (data.status === 'ready' || data.status === 'error') {
          clearInterval(pollTimers.current[id])
          delete pollTimers.current[id]
        }
      } catch { /* silent */ }
    }, 3000)
    pollTimers.current[id] = timer
  }

  const isImageFile = (file: File) => /\.(png|jpg|jpeg|webp|gif)$/i.test(file.name)
  const isPdfFile = (file: File) => file.name.toLowerCase().endsWith('.pdf')

  const handleFile = (file: File) => {
    if (!isPdfFile(file) && !isImageFile(file)) { setError('支援 PDF 或圖片（PNG/JPG/WEBP/GIF）'); return }
    if (file.size > 50 * 1024 * 1024) { setError('檔案大小不能超過 50MB'); return }
    setError('')
    setTitle(file.name.replace(/\.[^.]+$/, ''))
    setPendingFile(file)
  }

  const handleUpload = async () => {
    if (!pendingFile) return
    setUploading(true)
    setError('')

    const formData = new FormData()
    formData.append('file', pendingFile)
    if (title.trim()) formData.append('title', title.trim())
    formData.append('course', course.trim() || '未分類')
    if (isPdfFile(pendingFile)) formData.append('enable_images', String(enableImages))

    const endpoint = isImageFile(pendingFile) ? `${API_URL}/upload/image` : `${API_URL}/upload/document`

    try {
      const res = await fetch(endpoint, { method: 'POST', body: formData })
      if (!res.ok) throw new Error((await res.json()).detail || '上傳失敗')
      const data = await res.json()
      const newDoc: Document = {
        id: data.document_id,
        title: title || pendingFile.name.replace('.pdf', ''),
        course: course || '未分類',
        status: 'processing',
        chunk_count: 0,
        created_at: new Date().toISOString(),
      }
      setDocuments(prev => [newDoc, ...prev])
      startPolling(data.document_id)
      setPendingFile(null)
      setTitle('')
      setCourse('')
    } catch (e: unknown) {
      setError('❌ ' + (e instanceof Error ? e.message : '上傳失敗'))
    }
    setUploading(false)
  }

  const handleDelete = async (doc: Document) => {
    if (!confirm(`確定刪除「${doc.title}」？\n此操作無法復原，所有 chunk 和索引都會一起刪除。`)) return
    setDeleting(doc.id)
    try {
      const res = await fetch(`${API_URL}/upload/document/${doc.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).detail)
      setDocuments(prev => prev.filter(d => d.id !== doc.id))
      if (pollTimers.current[doc.id]) {
        clearInterval(pollTimers.current[doc.id])
        delete pollTimers.current[doc.id]
      }
    } catch (e: unknown) {
      alert('刪除失敗：' + (e instanceof Error ? e.message : '未知錯誤'))
    }
    setDeleting(null)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  const statusBadge = (doc: Document) => {
    if (doc.status === 'ready') return (
      <span className="text-xs bg-green-900/40 text-green-400 border border-green-800 px-2 py-0.5 rounded-full whitespace-nowrap">
        ✅ 已索引 {doc.chunk_count ? `· ${doc.chunk_count}段` : ''}
      </span>
    )
    if (doc.status === 'error') return (
      <span className="text-xs bg-red-900/40 text-red-400 border border-red-800 px-2 py-0.5 rounded-full">❌ 失敗</span>
    )
    return (
      <span className="text-xs bg-blue-900/40 text-blue-400 border border-blue-800 px-2 py-0.5 rounded-full flex items-center gap-1 whitespace-nowrap">
        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-pulse inline-block"></span>建立中...
      </span>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50">
        <h1 className="text-white font-semibold">上傳講義</h1>
        <p className="text-slate-400 text-sm">上傳後 AI 在背景建立索引，無需等待</p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">

        {/* 上傳區 */}
        {!pendingFile ? (
          <div
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-colors ${
              dragging ? 'border-blue-500 bg-blue-900/20' : 'border-slate-600 hover:border-blue-500 hover:bg-slate-800/50'
            }`}
          >
            <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif" className="hidden"
              onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
            <div className="flex justify-center mb-3">
              <div className="w-14 h-14 bg-slate-700 rounded-2xl flex items-center justify-center">
                <svg className="w-7 h-7 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </div>
            </div>
            <p className="text-white font-medium">拖曳檔案到此處，或點擊選擇</p>
            <p className="text-slate-500 text-sm mt-1">支援 PDF、PNG、JPG、WEBP，最大 50MB</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 flex items-center gap-3">
              <div className="w-10 h-10 bg-red-900/50 rounded-lg flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm truncate">{pendingFile.name}</p>
                <p className="text-slate-500 text-xs">{(pendingFile.size / 1024 / 1024).toFixed(1)} MB</p>
              </div>
              <button onClick={() => { setPendingFile(null); setTitle(''); setCourse('') }}
                className="text-slate-500 hover:text-red-400 flex-shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div>
              <label className="text-slate-300 text-sm mb-1.5 block">教材標題</label>
              <input type="text" value={title} onChange={e => setTitle(e.target.value)}
                placeholder="例：化工單操第一章"
                className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-slate-300 text-sm mb-1.5 block">課程名稱 <span className="text-slate-500">（選填）</span></label>
              <input type="text" value={course} onChange={e => setCourse(e.target.value)}
                placeholder="例：化工單操"
                className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500" />
            </div>
            {/* 圖片分析開關（僅 PDF） */}
            {pendingFile && isPdfFile(pendingFile) && <label className="flex items-center gap-3 cursor-pointer select-none">
              <div
                onClick={() => setEnableImages(v => !v)}
                className={`relative w-10 h-5 rounded-full transition-colors ${enableImages ? 'bg-blue-600' : 'bg-slate-600'}`}
              >
                <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${enableImages ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </div>
              <div>
                <p className="text-slate-300 text-sm">深度圖片分析</p>
                <p className="text-slate-500 text-xs">{enableImages ? '⚠️ 較慢，每張圖會呼叫 AI 分析（建議圖多的教材才開）' : '關閉（建議，速度快，文字教材效果一樣好）'}</p>
              </div>
            </label>}

            <button onClick={handleUpload} disabled={uploading}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl py-3 text-sm font-medium transition-colors flex items-center justify-center gap-2">
              {uploading
                ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />上傳中...</>
                : <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                    </svg>上傳並建立索引
                  </>}
            </button>
          </div>
        )}

        {error && <div className="bg-red-900/30 border border-red-700 rounded-xl px-4 py-3 text-red-400 text-sm">{error}</div>}

        {/* 已上傳的文件列表 */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-slate-300 text-sm font-medium">知識庫文件</h2>
            <button onClick={fetchDocuments} className="text-slate-500 hover:text-slate-300 text-xs flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              重新整理
            </button>
          </div>

          {documents.length === 0 ? (
            <div className="text-slate-600 text-sm text-center py-8">尚無文件</div>
          ) : (
            <div className="space-y-2">
              {documents.map(doc => (
                <div key={doc.id} className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 flex items-center gap-3 group">
                  <div className="w-9 h-9 bg-red-900/40 rounded-lg flex items-center justify-center flex-shrink-0">
                    <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-medium truncate">{doc.title}</p>
                    <p className="text-slate-500 text-xs">{doc.course} · {new Date(doc.created_at).toLocaleDateString('zh-TW')}</p>
                  </div>
                  {statusBadge(doc)}
                  <button
                    onClick={() => handleDelete(doc)}
                    disabled={deleting === doc.id}
                    className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-900/20 transition-all flex-shrink-0"
                    title="刪除文件"
                  >
                    {deleting === doc.id
                      ? <div className="w-4 h-4 border-2 border-red-400 border-t-transparent rounded-full animate-spin" />
                      : <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                    }
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 space-y-1">
          <p className="text-slate-300 text-sm font-medium">說明</p>
          <ul className="text-slate-500 text-xs space-y-1">
            <li>• 上傳後 AI 在背景建立索引，可離開此頁面</li>
            <li>• 游標移到文件上可看到 🗑️ 刪除按鈕</li>
            <li>• 刪除後所有 chunk 和向量索引一起移除</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
