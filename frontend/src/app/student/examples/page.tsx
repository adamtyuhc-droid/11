'use client'
import { useState, useEffect } from 'react'
import LatexRenderer from '@/components/LatexRenderer'
import LanguageToggle from '@/components/LanguageToggle'
import { useLanguage } from '@/hooks/useLanguage'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Example {
  id: string
  document_id: string
  title: string
  problem: string
  solution: string
  answer: string
  section: string
  page_num: number
  tags: string[]
  image_description?: string
  created_at: string
}

interface Document {
  id: string
  title: string
  course: string
  chunk_count: number
  status: string
}

interface Category { id: string; name: string; course: string }

export default function ExamplesPage() {
  const [examples, setExamples] = useState<Example[]>([])
  const [documents, setDocuments] = useState<Document[]>([])
  const [selectedCourse, setSelectedCourse] = useState<string>('')
  const [selectedDoc, setSelectedDoc] = useState<string>('')
  const [selectedExample, setSelectedExample] = useState<Example | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const { language, setLanguage } = useLanguage()

  // Save to practice
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [practiceCategories, setPracticeCategories] = useState<Category[]>([])
  const [selectedCatId, setSelectedCatId] = useState('')
  const [savingToPractice, setSavingToPractice] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

  useEffect(() => {
    fetchDocuments()
    fetchExamples()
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

  const fetchExamples = async (docId?: string, course?: string) => {
    setLoading(true)
    try {
      let url = `${API_URL}/examples/list`
      if (docId) url += `?document_id=${docId}`
      else if (course) url += `?course=${encodeURIComponent(course)}`
      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        setExamples(data.examples || [])
      }
    } catch { /* silent */ }
    setLoading(false)
  }

  // 所有科目（從 documents 取 distinct course）
  const courses = [...new Set(documents.filter(d => d.status === 'ready').map(d => d.course).filter(Boolean))]

  // 當前科目底下的文件
  const filteredDocs = selectedCourse
    ? documents.filter(d => d.course === selectedCourse && d.status === 'ready')
    : documents.filter(d => d.status === 'ready')

  const handleCourseChange = (course: string) => {
    setSelectedCourse(course)
    setSelectedDoc('')
    fetchExamples(undefined, course || undefined)
  }

  const handleDocChange = (docId: string) => {
    setSelectedDoc(docId)
    fetchExamples(docId || undefined, docId ? undefined : selectedCourse || undefined)
  }

  const fetchPracticeCategories = async () => {
    try {
      const res = await fetch(`${API_URL}/practice/categories`)
      if (res.ok) setPracticeCategories((await res.json()).categories || [])
    } catch { /* silent */ }
  }

  const handleOpenSave = () => {
    if (!selectedExample) return
    setSaveMsg('')
    setSelectedCatId('')
    fetchPracticeCategories()
    setShowSaveDialog(true)
  }

  const handleSaveToPractice = async () => {
    if (!selectedExample || !selectedCatId) return
    setSavingToPractice(true)
    setSaveMsg('')
    try {
      const res = await fetch(`${API_URL}/practice/questions/from-example`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_id: selectedCatId,
          question: `${selectedExample.title}\n\n${selectedExample.problem}`,
          answer: [selectedExample.solution, selectedExample.answer].filter(Boolean).join('\n\n'),
        }),
      })
      if (res.ok) {
        setSaveMsg('✅ 已存入練習區')
        setTimeout(() => setShowSaveDialog(false), 1200)
      } else {
        setSaveMsg('❌ 儲存失敗')
      }
    } catch {
      setSaveMsg('❌ 儲存失敗')
    }
    setSavingToPractice(false)
  }

  const handleExtract = async () => {
    if (!selectedDoc) {
      setError('請先選擇要提取例題的教材')
      return
    }
    setExtracting(true)
    setError('')
    setSuccessMsg('')
    try {
      const res = await fetch(`${API_URL}/examples/extract/${selectedDoc}?language=${language}`, {
        method: 'POST',
      })
      if (!res.ok) throw new Error((await res.json()).detail || '提取失敗')
      const data = await res.json()
      setSuccessMsg(`✅ 成功提取 ${data.extracted_count} 道例題`)
      fetchExamples(selectedDoc)
    } catch (e: unknown) {
      setError('❌ ' + (e instanceof Error ? e.message : '提取失敗'))
    }
    setExtracting(false)
  }

  const filtered = examples.filter(ex => {
    if (!searchQuery) return true
    const q = searchQuery.toLowerCase()
    return (
      ex.title?.toLowerCase().includes(q) ||
      ex.problem?.toLowerCase().includes(q) ||
      ex.section?.toLowerCase().includes(q) ||
      ex.tags?.some(t => t.toLowerCase().includes(q))
    )
  })

  return (
    <div className="flex h-full">
      {/* 左側：列表 */}
      <div className={`flex flex-col border-r border-slate-700 ${selectedExample ? 'w-80 flex-shrink-0' : 'flex-1'}`}>
        {/* Header */}
        <div className="px-4 py-4 border-b border-slate-700 bg-slate-800/50 flex items-center justify-between">
          <div>
            <h1 className="text-white font-semibold">例題庫</h1>
            <p className="text-slate-400 text-xs mt-0.5">AI 自動從教材提取的例題</p>
          </div>
          <LanguageToggle language={language} onChange={setLanguage} />
        </div>

        {/* 控制列 */}
        <div className="px-4 py-3 space-y-2 border-b border-slate-700">
          {/* 科目篩選 */}
          <select
            value={selectedCourse}
            onChange={e => handleCourseChange(e.target.value)}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="">所有科目</option>
            {courses.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          {/* 教材篩選 */}
          <select
            value={selectedDoc}
            onChange={e => handleDocChange(e.target.value)}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="">{selectedCourse ? `${selectedCourse} 所有教材` : '所有教材'}</option>
            {filteredDocs.map(d => (
              <option key={d.id} value={d.id}>{d.title}</option>
            ))}
          </select>

          <button
            onClick={handleExtract}
            disabled={extracting || !selectedDoc}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-lg px-3 py-2 text-sm transition-colors flex items-center justify-center gap-2"
          >
            {extracting ? (
              <>
                <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                AI 提取中...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                AI 自動提取例題
              </>
            )}
          </button>

          {error && <p className="text-red-400 text-xs">{error}</p>}
          {successMsg && <p className="text-green-400 text-xs">{successMsg}</p>}

          {/* 搜尋 */}
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="搜尋例題..."
              className="w-full bg-slate-700 border border-slate-600 rounded-lg pl-9 pr-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* 例題列表 */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-32 text-slate-500 text-sm">載入中...</div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-slate-500 text-sm px-4 text-center">
              <svg className="w-10 h-10 mb-2 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              {examples.length === 0 ? '尚無例題，請先選擇教材並點擊「AI 自動提取例題」' : '找不到符合的例題'}
            </div>
          ) : (
            <div>
              <div className="px-4 py-2 text-slate-500 text-xs">{filtered.length} 道例題</div>
              {filtered.map(ex => (
                <button
                  key={ex.id}
                  onClick={() => setSelectedExample(ex)}
                  className={`w-full text-left px-4 py-3 border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors ${selectedExample?.id === ex.id ? 'bg-slate-700/50 border-l-2 border-l-blue-500' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-white text-sm font-medium truncate">{ex.title || '未命名例題'}</p>
                      <p className="text-slate-500 text-xs mt-0.5 truncate">{ex.section}</p>
                      <p className="text-slate-400 text-xs mt-1 line-clamp-2">{ex.problem}</p>
                    </div>
                    {ex.page_num && (
                      <span className="text-slate-600 text-xs flex-shrink-0">p.{ex.page_num}</span>
                    )}
                  </div>
                  {ex.tags && ex.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {ex.tags.slice(0, 3).map((tag, i) => (
                        <span key={i} className="text-xs bg-slate-700 text-slate-400 px-1.5 py-0.5 rounded">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 存入練習區 Dialog */}
      {showSaveDialog && selectedExample && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-sm">
            <h3 className="text-white font-semibold mb-1">存入練習區</h3>
            <p className="text-slate-400 text-sm mb-4 truncate">「{selectedExample.title}」</p>
            {practiceCategories.length === 0 ? (
              <div className="bg-slate-700/50 rounded-xl p-4 text-slate-400 text-sm text-center mb-4">
                尚無類別，請先到練習區建立類別
              </div>
            ) : (
              <div className="mb-4">
                <label className="text-slate-400 text-xs mb-1.5 block">選擇類別</label>
                <select
                  value={selectedCatId}
                  onChange={e => setSelectedCatId(e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                >
                  <option value="">請選擇...</option>
                  {practiceCategories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}{c.course ? ` — ${c.course}` : ''}</option>
                  ))}
                </select>
              </div>
            )}
            {saveMsg && <p className={`text-sm mb-3 ${saveMsg.startsWith('✅') ? 'text-green-400' : 'text-red-400'}`}>{saveMsg}</p>}
            <div className="flex gap-3">
              <button
                onClick={() => setShowSaveDialog(false)}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded-xl py-2.5 transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleSaveToPractice}
                disabled={savingToPractice || !selectedCatId}
                className="flex-1 bg-green-700 hover:bg-green-600 disabled:opacity-50 text-white text-sm rounded-xl py-2.5 transition-colors"
              >
                {savingToPractice ? '儲存中...' : '存入'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 右側：例題詳情 */}
      {selectedExample && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50 flex items-center justify-between">
            <div>
              <h2 className="text-white font-semibold">{selectedExample.title}</h2>
              <p className="text-slate-400 text-xs">{selectedExample.section} {selectedExample.page_num ? `· p.${selectedExample.page_num}` : ''}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleOpenSave}
                className="flex items-center gap-1.5 text-xs bg-green-800/40 hover:bg-green-700/50 text-green-300 border border-green-700/50 px-3 py-1.5 rounded-lg transition-colors"
                title="存入練習區"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                存入練習區
              </button>
              <button
                onClick={() => setSelectedExample(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-700"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
            {/* 題目 */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-5 h-5 bg-blue-600 rounded text-white text-xs flex items-center justify-center font-bold">題</span>
                <h3 className="text-slate-300 text-sm font-medium">題目</h3>
              </div>
              <div className="bg-slate-800 border border-slate-700 rounded-xl px-5 py-4">
                <LatexRenderer content={selectedExample.problem} className="text-white text-sm" />
              </div>
            </div>

            {/* 圖片描述 */}
            {selectedExample.image_description && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-5 h-5 bg-purple-600 rounded text-white text-xs flex items-center justify-center font-bold">圖</span>
                  <h3 className="text-slate-300 text-sm font-medium">圖表說明</h3>
                </div>
                <div className="bg-purple-900/20 border border-purple-800/50 rounded-xl px-5 py-4">
                  <LatexRenderer content={selectedExample.image_description} className="text-purple-200 text-sm" />
                </div>
              </div>
            )}

            {/* 解題過程 */}
            {selectedExample.solution && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-5 h-5 bg-amber-600 rounded text-white text-xs flex items-center justify-center font-bold">解</span>
                  <h3 className="text-slate-300 text-sm font-medium">解題過程</h3>
                </div>
                <div className="bg-slate-800 border border-slate-700 rounded-xl px-5 py-4">
                  <LatexRenderer content={selectedExample.solution} className="text-slate-200 text-sm" />
                </div>
              </div>
            )}

            {/* 答案 */}
            {selectedExample.answer && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-5 h-5 bg-green-600 rounded text-white text-xs flex items-center justify-center font-bold">答</span>
                  <h3 className="text-slate-300 text-sm font-medium">最終答案</h3>
                </div>
                <div className="bg-green-900/20 border border-green-800 rounded-xl px-5 py-4">
                  <LatexRenderer content={selectedExample.answer} className="text-green-300 text-sm" />
                </div>
              </div>
            )}

            {/* 標籤 */}
            {selectedExample.tags && selectedExample.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedExample.tags.map((tag, i) => (
                  <span key={i} className="text-xs bg-slate-700 text-slate-300 border border-slate-600 px-2.5 py-1 rounded-full">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
