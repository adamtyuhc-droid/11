'use client'
import { useState, useEffect, useRef } from 'react'
import LatexRenderer from '@/components/LatexRenderer'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Category { id: string; name: string; course: string; created_at: string }
interface PracticeFile {
  id: string; category_id: string; display_name: string; original_name: string
  status: 'processing' | 'ready' | 'error'; question_count: number; created_at: string
}
interface Question {
  id: string; file_id: string | null; question_num: number; question: string
  answer: string | null; answer_source: 'file' | 'ai'
}

// Virtual file representing directly-saved questions (from examples)
const DIRECT_FILE_ID = '__direct__'

type View = 'categories' | 'files' | 'practice'

export default function PracticePage() {
  const [view, setView] = useState<View>('categories')
  const [categories, setCategories] = useState<Category[]>([])
  const [files, setFiles] = useState<PracticeFile[]>([])
  const [directCount, setDirectCount] = useState(0)
  const [questions, setQuestions] = useState<Question[]>([])
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null)
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null)
  const [selectedFileName, setSelectedFileName] = useState('')
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(null)
  const [revealedAnswers, setRevealedAnswers] = useState<Set<string>>(new Set())

  // New category dialog
  const [showNewCategory, setShowNewCategory] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [newCatCourse, setNewCatCourse] = useState('')
  const [creatingCat, setCreatingCat] = useState(false)

  // File rename dialog
  const [renamingFile, setRenamingFile] = useState<PracticeFile | null>(null)
  const [renameValue, setRenameValue] = useState('')

  // File upload
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploadingFile, setUploadingFile] = useState(false)

  // Polling for processing files
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    fetchCategories()
  }, [])

  useEffect(() => {
    if (view !== 'files' || !selectedCategory) return
    const hasProcessing = files.some(f => f.status === 'processing')
    if (hasProcessing) {
      pollingRef.current = setInterval(() => {
        fetchFiles(selectedCategory.id)
      }, 3000)
    }
    return () => { if (pollingRef.current) clearInterval(pollingRef.current) }
  }, [files, view, selectedCategory])

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${API_URL}/practice/categories`)
      if (res.ok) setCategories((await res.json()).categories || [])
    } catch { /* silent */ }
  }

  const fetchFiles = async (categoryId: string) => {
    try {
      const [filesRes, directRes] = await Promise.all([
        fetch(`${API_URL}/practice/files/${categoryId}`),
        fetch(`${API_URL}/practice/questions/direct/${categoryId}`),
      ])
      if (filesRes.ok) setFiles((await filesRes.json()).files || [])
      if (directRes.ok) setDirectCount((await directRes.json()).total || 0)
    } catch { /* silent */ }
  }

  const fetchQuestions = async (fileId: string, categoryId: string) => {
    try {
      let url: string
      if (fileId === DIRECT_FILE_ID) {
        url = `${API_URL}/practice/questions/direct/${categoryId}`
      } else {
        url = `${API_URL}/practice/questions/${fileId}`
      }
      const res = await fetch(url)
      if (res.ok) setQuestions((await res.json()).questions || [])
    } catch { /* silent */ }
  }

  const handleSelectCategory = (cat: Category) => {
    setSelectedCategory(cat)
    setFiles([])
    setDirectCount(0)
    fetchFiles(cat.id)
    setView('files')
  }

  const handleSelectFile = (fileId: string, fileName: string) => {
    setSelectedFileId(fileId)
    setSelectedFileName(fileName)
    setQuestions([])
    setSelectedQuestion(null)
    setRevealedAnswers(new Set())
    if (selectedCategory) fetchQuestions(fileId, selectedCategory.id)
    setView('practice')
  }

  const handleCreateCategory = async () => {
    if (!newCatName.trim()) return
    setCreatingCat(true)
    try {
      const formData = new FormData()
      formData.append('name', newCatName.trim())
      formData.append('course', newCatCourse.trim())
      const res = await fetch(`${API_URL}/practice/categories`, { method: 'POST', body: formData })
      if (res.ok) {
        await fetchCategories()
        setShowNewCategory(false)
        setNewCatName('')
        setNewCatCourse('')
      }
    } catch { /* silent */ }
    setCreatingCat(false)
  }

  const handleDeleteCategory = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (!confirm('確定要刪除此類別及其所有題目嗎？')) return
    await fetch(`${API_URL}/practice/categories/${id}`, { method: 'DELETE' }).catch(() => {})
    setCategories(prev => prev.filter(c => c.id !== id))
  }

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !selectedCategory) return
    setUploadingFile(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('display_name', '')
      const res = await fetch(`${API_URL}/practice/files/${selectedCategory.id}`, { method: 'POST', body: formData })
      if (res.ok) await fetchFiles(selectedCategory.id)
    } catch { /* silent */ }
    setUploadingFile(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleRenameFile = async () => {
    if (!renamingFile || !renameValue.trim()) return
    const formData = new FormData()
    formData.append('display_name', renameValue.trim())
    await fetch(`${API_URL}/practice/files/${renamingFile.id}/rename`, { method: 'PUT', body: formData }).catch(() => {})
    setFiles(prev => prev.map(f => f.id === renamingFile.id ? { ...f, display_name: renameValue.trim() } : f))
    setRenamingFile(null)
  }

  const handleDeleteFile = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (!confirm('確定要刪除此檔案及其所有題目嗎？')) return
    await fetch(`${API_URL}/practice/files/${id}`, { method: 'DELETE' }).catch(() => {})
    setFiles(prev => prev.filter(f => f.id !== id))
  }

  const toggleAnswer = (questionId: string) => {
    setRevealedAnswers(prev => {
      const next = new Set(prev)
      if (next.has(questionId)) next.delete(questionId)
      else next.add(questionId)
      return next
    })
  }

  return (
    <div className="flex flex-col h-full">
      {/* Breadcrumb */}
      <div className="px-6 py-3 border-b border-slate-700 bg-slate-800/50 flex items-center gap-2 text-sm flex-shrink-0">
        <button
          onClick={() => setView('categories')}
          className={`transition-colors ${view === 'categories' ? 'text-white font-medium' : 'text-blue-400 hover:text-blue-300'}`}
        >
          練習區
        </button>
        {selectedCategory && (
          <>
            <svg className="w-4 h-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <button
              onClick={() => setView('files')}
              className={`transition-colors ${view === 'files' ? 'text-white font-medium' : 'text-blue-400 hover:text-blue-300'}`}
            >
              {selectedCategory.name}
            </button>
          </>
        )}
        {view === 'practice' && selectedFileName && (
          <>
            <svg className="w-4 h-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <span className="text-white font-medium">{selectedFileName}</span>
          </>
        )}
      </div>

      <div className="flex-1 overflow-hidden">
        {/* ===== View: Categories ===== */}
        {view === 'categories' && (
          <div className="h-full overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-semibold text-lg">題目類別</h2>
                <p className="text-slate-400 text-sm mt-0.5">建立類別來管理考古題、段考、作業等練習題</p>
              </div>
              <button
                onClick={() => setShowNewCategory(true)}
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-xl px-4 py-2 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                新增類別
              </button>
            </div>

            {categories.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mb-4">
                  <svg className="w-8 h-8 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                </div>
                <p className="text-slate-400 font-medium mb-1">尚無題目類別</p>
                <p className="text-slate-600 text-sm">點擊「新增類別」建立第一個類別</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {categories.map(cat => (
                  <div
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat)}
                    className="group relative bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-600 rounded-2xl p-5 cursor-pointer transition-all"
                  >
                    <div className="w-10 h-10 bg-blue-600/20 rounded-xl flex items-center justify-center mb-3">
                      <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                    </div>
                    <p className="text-white font-medium text-sm leading-snug">{cat.name}</p>
                    {cat.course && <p className="text-slate-500 text-xs mt-1">{cat.course}</p>}
                    <div
                      onClick={e => handleDeleteCategory(e, cat.id)}
                      className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all p-1 rounded-lg hover:bg-slate-600 cursor-pointer"
                      title="刪除類別"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== View: Files ===== */}
        {view === 'files' && selectedCategory && (
          <div className="h-full overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-semibold text-lg">{selectedCategory.name}</h2>
                <p className="text-slate-400 text-sm mt-0.5">上傳考試/作業檔案，AI 自動提取題目</p>
              </div>
              <div>
                <input ref={fileInputRef} type="file" className="hidden"
                  accept=".pdf,.docx,.xlsx,.xls,.pptx,.ppt,.txt"
                  onChange={handleUploadFile}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-xl px-4 py-2 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  {uploadingFile ? '上傳中...' : '上傳檔案'}
                </button>
              </div>
            </div>

            {files.length === 0 && directCount === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mb-4">
                  <svg className="w-8 h-8 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                </div>
                <p className="text-slate-400 font-medium mb-1">尚無題目</p>
                <p className="text-slate-600 text-sm">上傳 PDF 或 Word 檔案，AI 將自動提取題目<br />或從例題庫存入題目</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {/* Virtual card for directly-saved questions */}
                {directCount > 0 && (
                  <div
                    onClick={() => handleSelectFile(DIRECT_FILE_ID, '來自例題庫')}
                    className="group relative bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-purple-500/60 rounded-2xl p-5 cursor-pointer transition-all"
                  >
                    <div className="w-10 h-10 bg-purple-600/20 rounded-xl flex items-center justify-center mb-3">
                      <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                    </div>
                    <p className="text-white text-sm font-medium">來自例題庫</p>
                    <p className="text-slate-500 text-xs mt-1">{directCount} 題</p>
                  </div>
                )}

                {/* Uploaded files */}
                {files.map(file => (
                  <div
                    key={file.id}
                    onClick={() => file.status === 'ready' && handleSelectFile(file.id, file.display_name)}
                    className={`group relative bg-slate-800 border rounded-2xl p-5 transition-all ${
                      file.status === 'ready'
                        ? 'hover:bg-slate-700 border-slate-700 hover:border-slate-600 cursor-pointer'
                        : 'border-slate-700 opacity-70 cursor-default'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${
                      file.status === 'ready' ? 'bg-green-600/20' :
                      file.status === 'error' ? 'bg-red-600/20' : 'bg-amber-600/20'
                    }`}>
                      {file.status === 'processing' ? (
                        <div className="w-5 h-5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                      ) : file.status === 'error' ? (
                        <svg className="w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                        </svg>
                      )}
                    </div>
                    <p className="text-white text-sm font-medium leading-snug line-clamp-2">{file.display_name}</p>
                    <p className="text-slate-500 text-xs mt-1">
                      {file.status === 'processing' ? 'AI 提取中...' :
                       file.status === 'error' ? '提取失敗' :
                       `${file.question_count} 題`}
                    </p>

                    {file.status === 'ready' && (
                      <div className="absolute top-3 right-3 hidden group-hover:flex gap-1">
                        <div
                          onClick={e => { e.stopPropagation(); setRenamingFile(file); setRenameValue(file.display_name) }}
                          className="text-slate-500 hover:text-blue-400 p-1 rounded-lg hover:bg-slate-600 transition-all cursor-pointer"
                          title="改名"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </div>
                        <div
                          onClick={e => handleDeleteFile(e, file.id)}
                          className="text-slate-500 hover:text-red-400 p-1 rounded-lg hover:bg-slate-600 transition-all cursor-pointer"
                          title="刪除"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== View: Practice ===== */}
        {view === 'practice' && (
          <div className="flex h-full">
            {/* Left: question list */}
            <div className="w-64 flex-shrink-0 border-r border-slate-700 flex flex-col bg-slate-800/30">
              <div className="px-4 py-3 border-b border-slate-700">
                <p className="text-slate-400 text-xs">{questions.length} 道題目</p>
              </div>
              <div className="flex-1 overflow-y-auto py-1">
                {questions.length === 0 ? (
                  <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
                ) : questions.map(q => (
                  <button
                    key={q.id}
                    onClick={() => setSelectedQuestion(q)}
                    className={`w-full text-left px-4 py-3 border-b border-slate-700/50 hover:bg-slate-700/50 transition-colors ${
                      selectedQuestion?.id === q.id ? 'bg-slate-700/70 border-l-2 border-l-blue-500' : ''
                    }`}
                  >
                    <p className={`text-sm font-medium ${selectedQuestion?.id === q.id ? 'text-white' : 'text-slate-300'}`}>
                      題目 {q.question_num}
                    </p>
                    <p className="text-slate-500 text-xs mt-0.5 line-clamp-2">{q.question.slice(0, 60)}...</p>
                    {revealedAnswers.has(q.id) && (
                      <span className="text-green-500 text-xs mt-1 block">已查看解答</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Right: question detail */}
            <div className="flex-1 overflow-y-auto p-6">
              {!selectedQuestion ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <div className="w-12 h-12 bg-slate-800 rounded-2xl flex items-center justify-center mb-3">
                    <svg className="w-6 h-6 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <p className="text-slate-400 font-medium mb-1">選擇題目開始練習</p>
                  <p className="text-slate-600 text-sm">點擊左側題目查看內容</p>
                </div>
              ) : (
                <div className="max-w-3xl space-y-6">
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                      {selectedQuestion.question_num}
                    </span>
                    <h3 className="text-white font-semibold">題目 {selectedQuestion.question_num}</h3>
                  </div>

                  <div className="bg-slate-800 border border-slate-700 rounded-2xl px-6 py-5">
                    <LatexRenderer content={selectedQuestion.question} className="text-slate-100 text-sm leading-relaxed" />
                  </div>

                  {selectedQuestion.answer ? (
                    !revealedAnswers.has(selectedQuestion.id) ? (
                      <button
                        onClick={() => toggleAnswer(selectedQuestion.id)}
                        className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-blue-600 rounded-2xl px-6 py-4 text-slate-400 hover:text-white text-sm transition-all flex items-center justify-center gap-2"
                      >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                        顯示解答
                      </button>
                    ) : (
                      <div className="bg-green-900/20 border border-green-800/50 rounded-2xl px-6 py-5">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 bg-green-600 rounded text-white text-xs flex items-center justify-center font-bold">答</span>
                            <h4 className="text-green-300 text-sm font-medium">
                              解答{selectedQuestion.answer_source === 'ai' && <span className="ml-2 text-xs text-green-600">（AI 生成）</span>}
                            </h4>
                          </div>
                          <button
                            onClick={() => toggleAnswer(selectedQuestion.id)}
                            className="text-green-700 hover:text-green-500 text-xs flex items-center gap-1 transition-colors"
                          >
                            隱藏
                          </button>
                        </div>
                        <LatexRenderer content={selectedQuestion.answer} className="text-green-200 text-sm leading-relaxed" />
                      </div>
                    )
                  ) : (
                    <div className="bg-slate-800 border border-slate-700 rounded-2xl px-6 py-4 text-slate-500 text-sm text-center">
                      此題無提供解答
                    </div>
                  )}

                  {/* Navigation */}
                  <div className="flex items-center justify-between pt-2">
                    <button
                      onClick={() => {
                        const idx = questions.findIndex(q => q.id === selectedQuestion.id)
                        if (idx > 0) setSelectedQuestion(questions[idx - 1])
                      }}
                      disabled={questions.findIndex(q => q.id === selectedQuestion.id) === 0}
                      className="flex items-center gap-2 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-default text-sm transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                      </svg>
                      上一題
                    </button>
                    <span className="text-slate-600 text-xs">
                      {questions.findIndex(q => q.id === selectedQuestion.id) + 1} / {questions.length}
                    </span>
                    <button
                      onClick={() => {
                        const idx = questions.findIndex(q => q.id === selectedQuestion.id)
                        if (idx < questions.length - 1) setSelectedQuestion(questions[idx + 1])
                      }}
                      disabled={questions.findIndex(q => q.id === selectedQuestion.id) === questions.length - 1}
                      className="flex items-center gap-2 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-default text-sm transition-colors"
                    >
                      下一題
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* New Category Dialog */}
      {showNewCategory && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-sm">
            <h3 className="text-white font-semibold mb-4">新增題目類別</h3>
            <div className="space-y-3">
              <div>
                <label className="text-slate-400 text-xs mb-1 block">類別名稱 *</label>
                <input
                  value={newCatName}
                  onChange={e => setNewCatName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleCreateCategory()}
                  placeholder="例：考古題、段考、作業"
                  autoFocus
                  className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>
              <div>
                <label className="text-slate-400 text-xs mb-1 block">科目（選填）</label>
                <input
                  value={newCatCourse}
                  onChange={e => setNewCatCourse(e.target.value)}
                  placeholder="例：化工熱力學"
                  className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => { setShowNewCategory(false); setNewCatName(''); setNewCatCourse('') }}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded-xl py-2.5 transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleCreateCategory}
                disabled={creatingCat || !newCatName.trim()}
                className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-xl py-2.5 transition-colors"
              >
                {creatingCat ? '建立中...' : '建立'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename File Dialog */}
      {renamingFile && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-sm">
            <h3 className="text-white font-semibold mb-4">重新命名</h3>
            <input
              value={renameValue}
              onChange={e => setRenameValue(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleRenameFile()}
              autoFocus
              className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-blue-500 text-sm"
            />
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setRenamingFile(null)}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded-xl py-2.5 transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleRenameFile}
                disabled={!renameValue.trim()}
                className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-xl py-2.5 transition-colors"
              >
                確認
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
