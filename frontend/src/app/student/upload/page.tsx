'use client'
import { useState, useRef } from 'react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface UploadedDoc {
  id: string
  title: string
  chunks: number
  pages: number
  uploadedAt: string
}

export default function UploadPage() {
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [docs, setDocs] = useState<UploadedDoc[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = async (file: File) => {
    if (!file.name.endsWith('.pdf')) {
      setError('只支援 PDF 格式')
      return
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('檔案大小不能超過 50MB')
      return
    }

    setUploading(true)
    setError('')
    setSuccess('')
    setProgress('正在上傳檔案...')

    const formData = new FormData()
    formData.append('file', file)

    try {
      setProgress('解析 PDF 並建立向量索引中（約需 1-3 分鐘）...')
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
        title: data.title || file.name.replace('.pdf', ''),
        chunks: data.chunks_created,
        pages: data.pages || 0,
        uploadedAt: new Date().toLocaleString('zh-TW'),
      }, ...prev])
    } catch (e: unknown) {
      setError('❌ ' + (e instanceof Error ? e.message : '上傳失敗，請檢查後端服務'))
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
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50">
        <h1 className="text-white font-semibold">上傳講義</h1>
        <p className="text-slate-400 text-sm">上傳 PDF 後，AI 將自動建立向量索引，供問答使用</p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
        {/* 上傳區域 */}
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => !uploading && fileRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-colors ${
            dragging
              ? 'border-blue-500 bg-blue-900/20'
              : uploading
              ? 'border-slate-600 bg-slate-800/30 cursor-not-allowed'
              : 'border-slate-600 hover:border-blue-500 hover:bg-slate-800/50'
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".pdf"
            className="hidden"
            onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
          />

          {uploading ? (
            <div className="space-y-3">
              <div className="flex justify-center">
                <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              </div>
              <p className="text-blue-400 font-medium">{progress}</p>
              <p className="text-slate-500 text-sm">請勿關閉此頁面</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex justify-center">
                <div className="w-16 h-16 bg-slate-700 rounded-2xl flex items-center justify-center">
                  <svg className="w-8 h-8 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
              </div>
              <div>
                <p className="text-white font-medium">拖曳 PDF 到此處，或點擊選擇檔案</p>
                <p className="text-slate-500 text-sm mt-1">支援 PDF 格式，最大 50MB</p>
              </div>
            </div>
          )}
        </div>

        {/* 錯誤/成功訊息 */}
        {error && (
          <div className="bg-red-900/30 border border-red-700 rounded-xl px-4 py-3 text-red-400 text-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="bg-green-900/30 border border-green-700 rounded-xl px-4 py-3 text-green-400 text-sm">
            {success}
          </div>
        )}

        {/* 說明 */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 space-y-2">
          <p className="text-slate-300 text-sm font-medium">上傳說明</p>
          <ul className="text-slate-500 text-xs space-y-1">
            <li>• 系統會自動識別 PDF 目錄結構，依章節切割內容</li>
            <li>• 建立向量索引後，可在「AI 問答」頁面提問</li>
            <li>• 公共教材由老師上傳，你也可上傳自己的額外筆記</li>
            <li>• 上傳完成後，資料永久保存於知識庫</li>
          </ul>
        </div>

        {/* 已上傳列表 */}
        {docs.length > 0 && (
          <div>
            <h2 className="text-slate-300 text-sm font-medium mb-3">本次上傳</h2>
            <div className="space-y-2">
              {docs.map(doc => (
                <div key={doc.id} className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 flex items-center gap-3">
                  <div className="w-10 h-10 bg-red-900/50 rounded-lg flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-medium truncate">{doc.title}</p>
                    <p className="text-slate-500 text-xs">{doc.chunks} 個段落 · {doc.uploadedAt}</p>
                  </div>
                  <span className="text-green-400 text-xs bg-green-900/30 px-2 py-0.5 rounded-full border border-green-800">
                    已索引
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
