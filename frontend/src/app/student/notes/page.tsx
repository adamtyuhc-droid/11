'use client'
import { useState, useEffect } from 'react'
import LanguageToggle from '@/components/LanguageToggle'
import { useLanguage } from '@/hooks/useLanguage'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Note {
  id: string
  title: string
  course: string
  content: string
  created_at: string
}

interface Message {
  role: 'user' | 'assistant'
  content: string
}

interface Document {
  id: string
  title: string
  course: string
  status: string
}

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([])
  const [documents, setDocuments] = useState<Document[]>([])
  const [selectedCourse, setSelectedCourse] = useState<string>('')
  const [selectedNote, setSelectedNote] = useState<Note | null>(null)
  const [generating, setGenerating] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [showGenForm, setShowGenForm] = useState(false)
  const [noteTitle, setNoteTitle] = useState('')
  const [noteCourse, setNoteCourse] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const { language, setLanguage } = useLanguage()

  useEffect(() => {
    fetchNotes()
    fetchDocuments()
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

  const fetchNotes = async (course?: string) => {
    setLoading(true)
    try {
      const url = course ? `${API_URL}/notes/list?course=${encodeURIComponent(course)}` : `${API_URL}/notes/list`
      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        setNotes(data.notes || [])
      }
    } catch { /* silent */ }
    setLoading(false)
  }

  // 科目清單（從 documents + 現有 notes 合併取 distinct）
  const docCourses = [...new Set(documents.filter(d => d.status === 'ready').map(d => d.course).filter(Boolean))]
  const noteCourses = [...new Set(notes.map(n => n.course).filter(Boolean))]
  const allCourses = [...new Set([...docCourses, ...noteCourses])]

  const handleCourseFilter = (course: string) => {
    setSelectedCourse(course)
    fetchNotes(course || undefined)
  }

  const handleAddMessage = () => {
    const text = chatInput.trim()
    if (!text) return
    setMessages(prev => [...prev, { role: 'user', content: text }])
    setChatInput('')
  }

  const handleRemoveMessage = (index: number) => {
    setMessages(prev => prev.filter((_, i) => i !== index))
  }

  const handleGenerate = async () => {
    if (!noteTitle.trim()) { setError('請輸入筆記標題'); return }
    if (messages.length === 0) { setError('請至少加入一條對話內容'); return }
    setError('')
    setGenerating(true)

    try {
      const res = await fetch(`${API_URL}/notes/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: noteTitle, messages, language, course: noteCourse }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || '生成失敗')
      const data = await res.json()
      const newNote = { id: data.id, title: data.title, content: data.content, course: data.course || '', created_at: new Date().toISOString() }
      setNotes(prev => [newNote, ...prev])
      setSelectedNote(newNote)
      setShowGenForm(false)
      setNoteTitle('')
      setNoteCourse('')
      setMessages([])
    } catch (e: unknown) {
      setError('❌ ' + (e instanceof Error ? e.message : '生成失敗'))
    }
    setGenerating(false)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('確定刪除這篇筆記？')) return
    setDeleting(id)
    try {
      await fetch(`${API_URL}/notes/${id}`, { method: 'DELETE' })
      setNotes(prev => prev.filter(n => n.id !== id))
      if (selectedNote?.id === id) setSelectedNote(null)
    } catch { /* silent */ }
    setDeleting(null)
  }

  // 簡單 Markdown 轉 HTML（標題、粗體、列表）
  const renderMarkdown = (md: string) => {
    return md
      .replace(/^### (.+)$/gm, '<h3 class="text-base font-semibold text-blue-400 mt-5 mb-2">$1</h3>')
      .replace(/^## (.+)$/gm, '<h2 class="text-lg font-bold text-white mt-6 mb-3 pb-1 border-b border-slate-700">$1</h2>')
      .replace(/^# (.+)$/gm, '<h1 class="text-xl font-bold text-white mt-4 mb-3">$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong class="text-white font-semibold">$1</strong>')
      .replace(/\$(.+?)\$/g, '<code class="text-amber-300 font-mono text-xs bg-slate-800 px-1 rounded">$1</code>')
      .replace(/^- (.+)$/gm, '<li class="ml-4 text-slate-300 text-sm list-disc">$1</li>')
      .replace(/^(\d+)\. (.+)$/gm, '<li class="ml-4 text-slate-300 text-sm list-decimal">$2</li>')
      .replace(/\n\n/g, '</p><p class="mb-2">')
      .replace(/\n/g, '<br/>')
  }

  return (
    <div className="flex h-full">
      {/* 左側：筆記列表 */}
      <div className={`flex flex-col border-r border-slate-700 ${selectedNote ? 'w-72 flex-shrink-0' : 'flex-1'}`}>
        <div className="px-4 py-4 border-b border-slate-700 bg-slate-800/50 flex items-center justify-between">
          <div>
            <h1 className="text-white font-semibold">智能筆記</h1>
            <p className="text-slate-400 text-xs mt-0.5">AI 從對話自動生成學習筆記</p>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle language={language} onChange={setLanguage} />
            <button
              onClick={() => { setShowGenForm(true); setSelectedNote(null) }}
              className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-3 py-1.5 text-xs transition-colors flex items-center gap-1"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              新筆記
            </button>
          </div>
        </div>

        {/* 科目篩選 */}
        {allCourses.length > 0 && (
          <div className="px-4 pt-3 pb-2 border-b border-slate-700/50">
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => handleCourseFilter('')}
                className={`text-xs px-2.5 py-1 rounded-full transition-colors border ${
                  selectedCourse === '' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-600 text-slate-400 hover:text-white'
                }`}
              >全部</button>
              {allCourses.map(c => (
                <button
                  key={c}
                  onClick={() => handleCourseFilter(c)}
                  className={`text-xs px-2.5 py-1 rounded-full transition-colors border ${
                    selectedCourse === c ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-600 text-slate-400 hover:text-white'
                  }`}
                >{c}</button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-32 text-slate-500 text-sm">載入中...</div>
          ) : notes.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-slate-500 text-sm px-4 text-center">
              <svg className="w-10 h-10 mb-2 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              尚無筆記，點擊「新筆記」讓 AI 幫你整理重點
            </div>
          ) : (
            notes.map(note => (
              <button
                key={note.id}
                onClick={() => { setSelectedNote(note); setShowGenForm(false) }}
                className={`w-full text-left px-4 py-3 border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors group ${selectedNote?.id === note.id ? 'bg-slate-700/50 border-l-2 border-l-blue-500' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-white text-sm font-medium truncate">{note.title}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className="text-slate-500 text-xs">{new Date(note.created_at).toLocaleDateString('zh-TW')}</p>
                      {note.course && (
                        <span className="text-xs bg-slate-700 text-slate-400 px-1.5 py-0.5 rounded-full">{note.course}</span>
                      )}
                    </div>
                    <p className="text-slate-500 text-xs mt-1 line-clamp-2">{note.content.slice(0, 80)}...</p>
                  </div>
                  <button
                    onClick={e => { e.stopPropagation(); handleDelete(note.id) }}
                    disabled={deleting === note.id}
                    className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 p-1 rounded transition-all flex-shrink-0"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* 右側：生成表單 或 筆記內容 */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {showGenForm ? (
          <div className="flex-1 overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50 flex items-center justify-between">
              <h2 className="text-white font-semibold">生成新筆記</h2>
              <button onClick={() => setShowGenForm(false)} className="text-slate-400 hover:text-white">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-6 py-6 space-y-5 max-w-2xl">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 text-sm mb-1.5 block">筆記標題</label>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={e => setNoteTitle(e.target.value)}
                    placeholder="例：第七章 質傳重點整理"
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-slate-300 text-sm mb-1.5 block">科目（選填）</label>
                  <input
                    type="text"
                    value={noteCourse}
                    onChange={e => setNoteCourse(e.target.value)}
                    placeholder={docCourses[0] || '例：流體輸送'}
                    list="course-options"
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  <datalist id="course-options">
                    {allCourses.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="text-slate-300 text-sm mb-1.5 block">
                  貼入對話內容
                  <span className="text-slate-500 ml-1">（把 AI 問答的問題和回答貼進來）</span>
                </label>
                <div className="space-y-2 mb-2">
                  {messages.map((msg, i) => (
                    <div key={i} className={`flex gap-2 items-start rounded-xl px-3 py-2 text-sm ${msg.role === 'user' ? 'bg-blue-900/30 border border-blue-800' : 'bg-slate-700 border border-slate-600'}`}>
                      <span className={`text-xs font-medium flex-shrink-0 mt-0.5 ${msg.role === 'user' ? 'text-blue-400' : 'text-slate-400'}`}>
                        {msg.role === 'user' ? '問' : '答'}
                      </span>
                      <p className="text-slate-200 flex-1 text-xs leading-relaxed line-clamp-3">{msg.content}</p>
                      <button onClick={() => handleRemoveMessage(i)} className="text-slate-500 hover:text-red-400 flex-shrink-0">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <textarea
                    value={chatInput}
                    onChange={e => setChatInput(e.target.value)}
                    placeholder="貼上一段問題或回答..."
                    rows={3}
                    className="flex-1 bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-blue-500 resize-none"
                  />
                  <button
                    onClick={handleAddMessage}
                    disabled={!chatInput.trim()}
                    className="bg-slate-600 hover:bg-slate-500 disabled:opacity-50 text-white rounded-xl px-3 text-sm self-end py-2 transition-colors"
                  >
                    加入
                  </button>
                </div>
              </div>

              {error && <p className="text-red-400 text-sm">{error}</p>}

              <button
                onClick={handleGenerate}
                disabled={generating}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl py-3 text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                {generating ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    AI 生成筆記中...
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                    </svg>
                    AI 生成學習筆記
                  </>
                )}
              </button>
            </div>
          </div>
        ) : selectedNote ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50 flex items-center justify-between">
              <div>
                <h2 className="text-white font-semibold">{selectedNote.title}</h2>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-slate-400 text-xs">{new Date(selectedNote.created_at).toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                  {selectedNote.course && (
                    <span className="text-xs bg-slate-700 text-slate-300 border border-slate-600 px-2 py-0.5 rounded-full">{selectedNote.course}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDelete(selectedNote.id)}
                  className="text-slate-400 hover:text-red-400 p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
                <button
                  onClick={() => setSelectedNote(null)}
                  className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-6">
              <div
                className="prose-slate text-slate-300 text-sm leading-relaxed max-w-none"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(selectedNote.content) }}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
            <svg className="w-16 h-16 mb-4 text-slate-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            <p className="text-sm">選擇左側筆記查看，或點擊「新筆記」讓 AI 幫你整理</p>
          </div>
        )}
      </div>
    </div>
  )
}
