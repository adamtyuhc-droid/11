'use client'
import { useState, useRef } from 'react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface UploadedDoc {
  id: string
  title: string
  chunks: number
  uploadedAt: string
}

export default function UploadPage() {
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [docs, setDocs] = useState<UploadedDoc[]>([])
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [course, setCourse] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    if (!file.name.endsWith('.pdf')) { setError('只支援 PDF 格式'); return }
    if (file.size > 50 * 1024 * 1024) { setError('檔案大小不能超過 50MB'); return }
    setError('')
    setTitle(file.name.replace('.pdf', ''))
    setPendingFile(file)
  }

  const handleUpload = async () => {
    if (!pendingFile) return
    setUploading(true)
    setError('')
    setSuccess('')
    setProgress('正在上傳並建立向量索引（約需 1-3 分鐘）...')

    const formData = new FormData()
    formData.append('file', pendingFile)
    if (title.trim()) formData.append('title', title.trim())
    formData.append('course', course.trim() || '未分類')

    try {
      const res = await fetch(`${API_URL}/upload/document`, {
        method: 'POST',
        body: formData,
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.detail || '上傳失敗')
      }
      const data = await res.json()
      setSuccess(`✅ 上傳成功！共建立 ${data.chunks_created} 個知識段落`)
      setDocs(prev => [{
        id: data.document_id,
        title: title || pendingFile.name.replace('.pdf', ''),
        chunks: data.chunks_created,
        uploadedAt: new Date().toLocaleString('zh-TW'),
      }, ...prev])
      setPendingFile(null)
      setTitle('')
      setCourse('')
    } catch (e: unknown) {
      setError('❌ ' + (e instanceof Error ? e.message : '上傳失敗，請確認後端服務是否運行'))
    }
    setUploading(false)
    setProgress('')
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50">
        <h1 className="text-white font-semibold">上傳講義</h1>
        <p className="text-slate-400 text-sm">上傳 PDF 後，AI 將自動建立向量索引，供問答使用</p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">

        {/* Step 1：選擇檔案 */}
        {!pendingFile ? (
          <div
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-colors ${
              dragging ? 'border-blue-500 bg-blue-900/20' : 'border-slate-600 hover:border-blue-500 hover:bg-slate-800/50'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
            />
            <div className="flex justify-center mb-4">
              <div className="w-16 h-16 bg-slate-700 rounded-2xl flex items-center justify-center">
                <svg className="w-8 h-8 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </div>
            </div>
            <p className="text-white font-medium">拖曳 PDF 到此處，或點擊選擇</p>
            <p className="text-slate-500 text-sm mt-1">支援 PDF 格式，最大 50MB</p>
          </div>
        ) : (
          /* Step 2：填寫資訊並上傳 */
          <div className="space-y-4">
            {/* 檔案預覽 */}
            <div className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 flex items-center gap-3">
              <div className="w-10 h-10 bg-red-900/50 rounded-lg flex items-center justify-center">
                <svg className="w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm truncate">{pendingFile.name}</p>
                <p className="text-slate-500 text-xs">{(pendingFile.size / 1024 / 1024).toFixed(1)} MB</p>
              </div>
              <button
                onClick={() => { setPendingFile(null); setTitle(''); setCourse('') }}
                className="text-slate-500 hover:text-red-400"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div>
              <label className="text-slate-300 text-sm mb-1.5 block">教材標題</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="例：化工熱力學第三版"
                className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-slate-300 text-sm mb-1.5 block">課程名稱 <span className="text-slate-500">（選填）</span></label>
              <input
                type="text"
                value={course}
                onChange={e => setCourse(e.target.value)}
                placeholder="例：化工熱力學"
                className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              onClick={handleUpload}
              disabled={uploading}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl py-3 text-sm font-medium transition-colors flex items-center justify-center gap-2"
            >
              {uploading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {progress}
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  開始上傳並建立索引
                </>
              )}
            </button>
          </div>
        )}

        {error && (
          <div className="bg-red-900/30 border border-red-700 rounded-xl px-4 py-3 text-red-400 text-sm">{error}</div>
        )}
        {success && (
          <div className="bg-green-900/30 border border-green-700 rounded-xl px-4 py-3 text-green-400 text-sm">{success}</div>
        )}

        {/* 說明 */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 space-y-1.5">
          <p className="text-slate-300 text-sm font-medium">上傳說明</p>
          <ul className="text-slate-500 text-xs space-y-1">
            <li>• 系統自動識別 PDF 目錄，依章節切割知識段落</li>
            <li>• 建立索引後即可在「AI 問答」頁面提問</li>
            <li>• 可至「例題庫」頁面讓 AI 自動提取例題</li>
          </ul>
        </div>

        {/* 本次上傳記錄 */}
        {docs.length > 0 && (
          <div>
            <h2 className="text-slate-400 text-sm font-medium mb-2">本次上傳</h2>
            <div className="space-y-2">
              {docs.map(doc => (
                <div key={doc.id} className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 bg-green-900/30 rounded-lg flex items-center justify-center">
                    <svg className="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <p className="text-white text-sm">{doc.title}</p>
                    <p className="text-slate-500 text-xs">{doc.chunks} 個段落 · {doc.uploadedAt}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
