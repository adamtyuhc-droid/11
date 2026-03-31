'use client'
import { useState, useEffect, useRef, useCallback, use } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import LatexRenderer from '@/components/LatexRenderer'
import LanguageToggle from '@/components/LanguageToggle'
import { useLanguage } from '@/hooks/useLanguage'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

/* ───────── Types ───────── */
type Tab = 'chat' | 'examples' | 'notes' | 'practice'
interface Conversation { id: string; title: string; updated_at: string }
interface Message {
  id: string; role: 'user' | 'assistant'; content: string
  sources?: { title: string; section: string; page: number }[]
  from_memory?: boolean; question_type?: string; filename?: string; loading?: boolean
}
interface Example {
  id: string; document_id: string; title: string; problem: string
  solution: string; answer: string; section: string; page_num: number; tags: string[]
  image_description?: string
}
interface Note { id: string; title: string; course: string; content: string; created_at: string }
interface PracticeCategory { id: string; name: string; course: string }
interface PracticeQuestion { id: string; question_num: number; question: string; answer?: string; answer_source: string }

const qTypeLabel: Record<string, string> = { concept:'概念題', calculation:'計算題', design:'設計題', comparison:'比較題' }
const qTypeColor: Record<string, string> = {
  concept: 'bg-blue-900/50 text-blue-300 border-blue-700',
  calculation: 'bg-red-900/50 text-red-300 border-red-700',
  design: 'bg-purple-900/50 text-purple-300 border-purple-700',
  comparison: 'bg-yellow-900/50 text-yellow-300 border-yellow-700',
}

export default function LearnPage({ params }: { params: Promise<{ unit_id: string }> }) {
  const { unit_id: unitId } = use(params)
  const router = useRouter()
  const searchParams = useSearchParams()
  const subjectName = searchParams.get('subjectName') || ''
  const unitName = searchParams.get('unitName') || '學習介面'
  const { language, setLanguage } = useLanguage()
  const [activeTab, setActiveTab] = useState<Tab>('chat')

  /* ── Chat state ── */
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [convLoading, setConvLoading] = useState(true)
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [chatInput, setChatInput] = useState('')
  const [sending, setSending] = useState(false)
  const [initLoading, setInitLoading] = useState(false)
  const [attachedFile, setAttachedFile] = useState<File | null>(null)
  const [titled, setTitled] = useState(false)
  const chatFileRef = useRef<HTMLInputElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  /* ── Examples state ── */
  const [examples, setExamples] = useState<Example[]>([])
  const [exLoading, setExLoading] = useState(false)
  const [selectedEx, setSelectedEx] = useState<Example | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [exSearch, setExSearch] = useState('')
  const [exMsg, setExMsg] = useState('')

  /* ── Notes state ── */
  const [notes, setNotes] = useState<Note[]>([])
  const [notesLoading, setNotesLoading] = useState(false)
  const [selectedNote, setSelectedNote] = useState<Note | null>(null)
  const [noteTitle, setNoteTitle] = useState('')
  const [noteMessages, setNoteMessages] = useState<{role:string;content:string}[]>([])
  const [noteInput, setNoteInput] = useState('')
  const [generating, setGenerating] = useState(false)
  const [showNoteForm, setShowNoteForm] = useState(false)

  /* ── Practice state ── */
  const [practiceCategories, setPracticeCategories] = useState<PracticeCategory[]>([])
  const [pracLoading, setPracLoading] = useState(false)
  const [selectedCat, setSelectedCat] = useState<PracticeCategory | null>(null)
  const [practiceQs, setPracticeQs] = useState<PracticeQuestion[]>([])
  const [qsLoading, setQsLoading] = useState(false)
  const [selectedQ, setSelectedQ] = useState<PracticeQuestion | null>(null)
  const [showAnswer, setShowAnswer] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [creatingCat, setCreatingCat] = useState(false)

  /* ── Chat helpers ── */
  const fetchConversations = useCallback(async () => {
    setConvLoading(true)
    try {
      const r = await fetch(`${API_URL}/conversations/list`)
      if (r.ok) setConversations((await r.json()).conversations || [])
    } catch { /* silent */ }
    setConvLoading(false)
  }, [])

  const loadConversation = useCallback(async (id: string) => {
    setSelectedConvId(id); setInitLoading(true); setMessages([])
    try {
      const r = await fetch(`${API_URL}/conversations/${id}`)
      if (r.ok) {
        const data = await r.json()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setMessages((data.messages || []).map((m: any, i: number) => ({ id: String(i), ...m })))
        setTitled(data.title && data.title !== '新對話')
      }
    } catch { /* silent */ }
    setInitLoading(false)
  }, [])

  const newConversation = async () => {
    try {
      const r = await fetch(`${API_URL}/conversations`, { method:'POST', headers:{'Content-Type':'application/json'}, body:'{}' })
      if (r.ok) { const d = await r.json(); await fetchConversations(); loadConversation(d.id) }
    } catch { /* silent */ }
  }

  const deleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    await fetch(`${API_URL}/conversations/${id}`, { method:'DELETE' }).catch(() => {})
    setConversations(prev => prev.filter(c => c.id !== id))
    if (selectedConvId === id) { setSelectedConvId(null); setMessages([]) }
  }

  const saveMessages = useCallback(async (msgs: Message[], convId: string) => {
    const payload = msgs.filter(m => !m.loading).map(m => ({
      role: m.role, content: m.content, sources: m.sources,
      from_memory: m.from_memory, question_type: m.question_type, filename: m.filename,
    }))
    await fetch(`${API_URL}/conversations/${convId}/messages`, {
      method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ messages: payload }),
    }).catch(() => {})
  }, [])

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault()
    if ((!chatInput.trim() && !attachedFile) || sending || !selectedConvId) return
    const questionText = chatInput.trim() || `[附件：${attachedFile!.name}]`
    const currentFile = attachedFile
    const userMsg: Message = { id: Date.now().toString(), role:'user', content: questionText, filename: currentFile?.name }
    const loadingMsg: Message = { id: (Date.now()+1).toString(), role:'assistant', content:'', loading:true }
    const prevMsgs = [...messages]
    setMessages(prev => [...prev, userMsg, loadingMsg])
    setChatInput(''); setAttachedFile(null); setSending(true)
    try {
      const fd = new FormData()
      fd.append('question', questionText); fd.append('language', language)
      fd.append('conversation_id', selectedConvId); fd.append('document_id', unitId)
      if (currentFile) fd.append('file', currentFile)
      const res = await fetch(`${API_URL}/chat/ask`, { method:'POST', body:fd })
      if (!res.ok) throw new Error()
      const data = await res.json()
      const aMsg: Message = { id: loadingMsg.id, role:'assistant', content: data.answer, sources: data.sources, from_memory: data.from_memory, question_type: data.question_type }
      const finalMsgs = [...prevMsgs, userMsg, aMsg]
      setMessages(finalMsgs)
      await saveMessages(finalMsgs, selectedConvId)
      if (!titled) {
        fetch(`${API_URL}/conversations/${selectedConvId}/auto-title`, {
          method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ first_message: questionText }),
        }).then(() => fetchConversations()).catch(() => {})
        setTitled(true)
      }
    } catch {
      setMessages(prev => prev.map(m => m.id === loadingMsg.id ? { ...m, content:'❌ 發生錯誤，請重試', loading:false } : m))
    }
    setSending(false)
  }

  /* ── Examples helpers ── */
  const fetchExamples = useCallback(async () => {
    setExLoading(true)
    try {
      const r = await fetch(`${API_URL}/examples/list?document_id=${unitId}`)
      if (r.ok) setExamples((await r.json()).examples || [])
    } catch { /* silent */ }
    setExLoading(false)
  }, [unitId])

  const extractExamples = async () => {
    setExtracting(true); setExMsg('')
    try {
      const r = await fetch(`${API_URL}/examples/extract/${unitId}?language=${language}`, { method:'POST' })
      if (!r.ok) throw new Error((await r.json()).detail || '提取失敗')
      const d = await r.json(); setExMsg(`✅ 提取 ${d.extracted_count} 道例題`); fetchExamples()
    } catch (e) { setExMsg('❌ ' + (e instanceof Error ? e.message : '提取失敗')) }
    setExtracting(false)
  }

  const filteredEx = examples.filter(ex => {
    if (!exSearch) return true
    const q = exSearch.toLowerCase()
    return ex.title?.toLowerCase().includes(q) || ex.problem?.toLowerCase().includes(q) || ex.section?.toLowerCase().includes(q)
  })

  /* ── Notes helpers ── */
  const fetchNotes = useCallback(async () => {
    setNotesLoading(true)
    try {
      const r = await fetch(`${API_URL}/notes/list`)
      if (r.ok) setNotes((await r.json()).notes || [])
    } catch { /* silent */ }
    setNotesLoading(false)
  }, [])

  const generateNote = async () => {
    if (!noteTitle.trim() || noteMessages.length === 0) return
    setGenerating(true)
    try {
      const r = await fetch(`${API_URL}/notes/generate`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ title: noteTitle, messages: noteMessages, language }),
      })
      if (!r.ok) throw new Error()
      const d = await r.json()
      const n = { id: d.id, title: d.title, content: d.content, course: d.course||'', created_at: new Date().toISOString() }
      setNotes(prev => [n, ...prev]); setSelectedNote(n); setShowNoteForm(false); setNoteTitle(''); setNoteMessages([])
    } catch { /* silent */ }
    setGenerating(false)
  }

  const deleteNote = async (id: string) => {
    if (!confirm('確定刪除？')) return
    await fetch(`${API_URL}/notes/${id}`, { method:'DELETE' }).catch(() => {})
    setNotes(prev => prev.filter(n => n.id !== id))
    if (selectedNote?.id === id) setSelectedNote(null)
  }

  const renderMd = (md: string) => md
    .replace(/^### (.+)$/gm, '<h3 class="text-base font-semibold text-blue-400 mt-5 mb-2">$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 class="text-lg font-bold text-white mt-6 mb-3 pb-1 border-b border-slate-700">$1</h2>')
    .replace(/^# (.+)$/gm, '<h1 class="text-xl font-bold text-white mt-4 mb-3">$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-white font-semibold">$1</strong>')
    .replace(/^- (.+)$/gm, '<li class="ml-4 text-slate-300 text-sm list-disc">$1</li>')
    .replace(/\n\n/g, '</p><p class="mb-2">').replace(/\n/g, '<br/>')

  /* ── Practice helpers ── */
  const fetchCategories = useCallback(async () => {
    setPracLoading(true)
    try {
      const r = await fetch(`${API_URL}/practice/categories`)
      if (r.ok) setPracticeCategories((await r.json()).categories || [])
    } catch { /* silent */ }
    setPracLoading(false)
  }, [])

  const fetchCategoryQuestions = async (catId: string) => {
    setQsLoading(true); setPracticeQs([]); setSelectedQ(null); setShowAnswer(false)
    try {
      const r = await fetch(`${API_URL}/practice/questions/category/${catId}`)
      if (r.ok) setPracticeQs((await r.json()).questions || [])
    } catch { /* silent */ }
    setQsLoading(false)
  }

  const createCategory = async () => {
    if (!newCatName.trim()) return
    setCreatingCat(true)
    try {
      const fd = new FormData(); fd.append('name', newCatName.trim())
      const r = await fetch(`${API_URL}/practice/categories`, { method:'POST', body:fd })
      if (r.ok) { setNewCatName(''); await fetchCategories() }
    } catch { /* silent */ }
    setCreatingCat(false)
  }

  /* ── Effects ── */
  useEffect(() => { fetchConversations() }, [fetchConversations])
  useEffect(() => { if (activeTab==='examples') fetchExamples() }, [activeTab, fetchExamples])
  useEffect(() => { if (activeTab==='notes') fetchNotes() }, [activeTab, fetchNotes])
  useEffect(() => { if (activeTab==='practice') fetchCategories() }, [activeTab, fetchCategories])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior:'smooth' }) }, [messages])

  const formatTime = (iso: string) => {
    const d = new Date(iso), now = new Date(), diff = now.getTime() - d.getTime()
    const m = Math.floor(diff/60000), h = Math.floor(diff/3600000), dy = Math.floor(diff/86400000)
    if (m < 1) return '剛才'; if (m < 60) return `${m}分鐘前`
    if (h < 24) return `${h}小時前`; if (dy < 7) return `${dy}天前`
    return d.toLocaleDateString('zh-TW', { month:'short', day:'numeric' })
  }

  const tabs = [
    { key:'chat' as Tab, label:'AI 問答' },
    { key:'examples' as Tab, label:'例題庫' },
    { key:'notes' as Tab, label:'我的筆記' },
    { key:'practice' as Tab, label:'練習區' },
  ]

  /* ── Render ── */
  return (
    <div className="flex flex-col h-screen bg-slate-900 overflow-hidden">
      {/* Header */}
      <header className="h-14 bg-slate-800 border-b border-slate-700 flex items-center px-4 gap-3 flex-shrink-0">
        <button onClick={() => router.push('/student')}
          className="flex items-center gap-1.5 text-slate-400 hover:text-white text-sm transition-colors flex-shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          返回
        </button>
        <div className="h-5 w-px bg-slate-700 flex-shrink-0" />
        <p className="text-white text-sm font-medium truncate max-w-[180px] flex-shrink-0">
          {subjectName && <span className="text-slate-500 mr-1">{subjectName} /</span>}{unitName}
        </p>
        <div className="h-5 w-px bg-slate-700 flex-shrink-0" />
        <nav className="flex items-center gap-1 flex-1">
          {tabs.map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${activeTab===t.key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}>
              {t.label}
            </button>
          ))}
        </nav>
        <LanguageToggle language={language} onChange={setLanguage} />
      </header>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT PANEL */}
        <div className="w-64 flex-shrink-0 border-r border-slate-700 flex flex-col bg-slate-800/30 overflow-hidden">

          {activeTab === 'chat' && (
            <>
              <div className="p-3 border-b border-slate-700">
                <button onClick={newConversation} className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg py-2 transition-colors">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                  新對話
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-1">
                {convLoading ? <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
                : conversations.length === 0 ? <div className="text-slate-500 text-xs text-center py-8 px-4">尚無對話記錄</div>
                : conversations.map(conv => (
                  <div key={conv.id} onClick={() => loadConversation(conv.id)}
                    className={`group flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-slate-700/50 cursor-pointer transition-colors ${selectedConvId===conv.id ? 'bg-slate-700/70 border-l-2 border-l-blue-500' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm truncate ${selectedConvId===conv.id ? 'text-white' : 'text-slate-300'}`}>{conv.title || '新對話'}</p>
                      <p className="text-slate-600 text-xs mt-0.5">{formatTime(conv.updated_at)}</p>
                    </div>
                    <button onClick={e => deleteConversation(e, conv.id)}
                      className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all flex-shrink-0 mt-0.5 p-0.5 rounded">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'examples' && (
            <>
              <div className="p-3 border-b border-slate-700 space-y-2">
                <button onClick={extractExamples} disabled={extracting}
                  className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-lg py-2 transition-colors">
                  {extracting ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />AI 提取中...</> : <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>AI 提取例題</>}
                </button>
                {exMsg && <p className={`text-xs text-center ${exMsg.startsWith('✅') ? 'text-green-400' : 'text-red-400'}`}>{exMsg}</p>}
                <div className="relative">
                  <input value={exSearch} onChange={e => setExSearch(e.target.value)} placeholder="搜尋例題..."
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg pl-8 pr-3 py-1.5 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-blue-500" />
                  <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {exLoading ? <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
                : filteredEx.length === 0 ? <div className="text-slate-500 text-xs text-center py-8 px-4">{examples.length===0 ? '尚無例題，點擊「AI 提取例題」' : '找不到符合的例題'}</div>
                : filteredEx.map(ex => (
                  <button key={ex.id} onClick={() => setSelectedEx(ex)}
                    className={`w-full text-left px-3 py-2.5 border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors ${selectedEx?.id===ex.id ? 'bg-slate-700/50 border-l-2 border-l-blue-500' : ''}`}>
                    <p className="text-white text-xs font-medium truncate">{ex.title || '未命名'}</p>
                    <p className="text-slate-500 text-xs truncate mt-0.5">{ex.section}</p>
                    <p className="text-slate-400 text-xs mt-1 line-clamp-2">{ex.problem}</p>
                  </button>
                ))}
              </div>
            </>
          )}

          {activeTab === 'notes' && (
            <>
              <div className="p-3 border-b border-slate-700">
                <button onClick={() => { setShowNoteForm(true); setSelectedNote(null) }}
                  className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg py-2 transition-colors">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                  新增筆記
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                {notesLoading ? <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
                : notes.length === 0 ? <div className="text-slate-500 text-xs text-center py-8 px-4">尚無筆記</div>
                : notes.map(n => (
                  <div key={n.id} onClick={() => { setSelectedNote(n); setShowNoteForm(false) }}
                    className={`group flex items-start justify-between gap-2 px-3 py-2.5 border-b border-slate-700/50 hover:bg-slate-800/50 cursor-pointer transition-colors ${selectedNote?.id===n.id ? 'bg-slate-700/50 border-l-2 border-l-blue-500' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-white text-xs font-medium truncate">{n.title}</p>
                      <p className="text-slate-600 text-xs mt-0.5">{new Date(n.created_at).toLocaleDateString('zh-TW')}</p>
                    </div>
                    <button onClick={e => { e.stopPropagation(); deleteNote(n.id) }}
                      className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all flex-shrink-0 p-0.5 rounded">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'practice' && (
            <>
              <div className="p-3 border-b border-slate-700 space-y-2">
                <input value={newCatName} onChange={e => setNewCatName(e.target.value)}
                  onKeyDown={e => e.key==='Enter' && createCategory()} placeholder="輸入類別名稱 + Enter"
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-1.5 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-blue-500" />
                <button onClick={createCategory} disabled={creatingCat||!newCatName.trim()}
                  className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs rounded-lg py-1.5 transition-colors">
                  {creatingCat ? '建立中...' : '＋ 新增類別'}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                {pracLoading ? <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
                : practiceCategories.length===0 ? <div className="text-slate-500 text-xs text-center py-8 px-4">尚無類別</div>
                : practiceCategories.map(cat => (
                  <button key={cat.id} onClick={() => { setSelectedCat(cat); fetchCategoryQuestions(cat.id) }}
                    className={`w-full text-left px-3 py-2.5 border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors ${selectedCat?.id===cat.id ? 'bg-slate-700/50 border-l-2 border-l-blue-500' : ''}`}>
                    <p className="text-white text-xs font-medium truncate">{cat.name}</p>
                    {cat.course && <p className="text-slate-500 text-xs">{cat.course}</p>}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* RIGHT PANEL */}
        <div className="flex-1 flex flex-col overflow-hidden">

          {/* ── Chat panel ── */}
          {activeTab === 'chat' && !selectedConvId && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
              <div className="w-12 h-12 bg-blue-600/20 rounded-2xl flex items-center justify-center mb-4">
                <svg className="w-6 h-6 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
              </div>
              <p className="text-white font-medium mb-1">選擇或建立對話</p>
              <p className="text-slate-500 text-sm mb-5">從左側選擇，或點擊「新對話」</p>
              <button onClick={newConversation} className="bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-xl px-5 py-2.5 transition-colors">建立新對話</button>
            </div>
          )}
          {activeTab === 'chat' && selectedConvId && (
            <>
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
                {initLoading ? <div className="flex items-center justify-center h-32 text-slate-500 text-sm">載入中...</div>
                : messages.length===0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center pb-20">
                    <p className="text-slate-300 font-medium mb-1">開始提問</p>
                    <p className="text-slate-500 text-sm">詢問關於此教材的問題</p>
                  </div>
                ) : messages.map(msg => (
                  <div key={msg.id} className={`flex ${msg.role==='user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role==='assistant' && (
                      <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0 mr-2.5 mt-1">
                        <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17H3a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2h-2" /></svg>
                      </div>
                    )}
                    <div className="max-w-2xl">
                      {msg.loading ? (
                        <div className="bg-slate-800 rounded-2xl px-5 py-4 border border-slate-700">
                          <div className="flex items-center gap-2 text-slate-400">
                            <div className="flex gap-1">{[0,150,300].map(d => <span key={d} className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:`${d}ms`}} />)}</div>
                            <span className="text-sm">AI 思考中...</span>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className={`rounded-2xl px-5 py-4 ${msg.role==='user' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-100 border border-slate-700'}`}>
                            {msg.filename && msg.role==='user' && (
                              <div className="flex items-center gap-1.5 mb-2 text-blue-200 text-xs">
                                <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
                                <span className="truncate">{msg.filename}</span>
                              </div>
                            )}
                            {msg.role==='assistant' && (msg.question_type||msg.from_memory) && (
                              <div className="flex gap-2 mb-3">
                                {msg.question_type && <span className={`text-xs px-2 py-0.5 rounded-full border ${qTypeColor[msg.question_type]||'bg-slate-700 text-slate-300 border-slate-600'}`}>{qTypeLabel[msg.question_type]||msg.question_type}</span>}
                                {msg.from_memory && <span className="text-xs px-2 py-0.5 rounded-full bg-green-900/50 text-green-300 border border-green-700">⚡ 快取</span>}
                              </div>
                            )}
                            {msg.role==='assistant' ? <LatexRenderer content={msg.content} className="text-sm text-slate-100" /> : <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>}
                          </div>
                          {msg.sources && msg.sources.length>0 && (
                            <div className="mt-2 space-y-1">
                              {msg.sources.map((s,i) => (
                                <div key={i} className="flex items-center gap-2 text-xs text-slate-500 bg-slate-800/50 rounded-lg px-3 py-1.5 border border-slate-700/50">
                                  <svg className="w-3 h-3 text-slate-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13" /></svg>
                                  <span className="truncate">{s.title}</span>
                                  {s.section && <><span className="text-slate-600">›</span><span className="truncate">{s.section}</span></>}
                                  {s.page && <span className="text-slate-600 ml-auto flex-shrink-0">p.{s.page}</span>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
              <div className="px-6 py-4 border-t border-slate-700 bg-slate-800/50 flex-shrink-0">
                {attachedFile && (
                  <div className="flex items-center gap-2 mb-2 bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2">
                    <svg className="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
                    <span className="text-slate-300 text-sm flex-1 truncate">{attachedFile.name}</span>
                    <button onClick={() => { setAttachedFile(null); if(chatFileRef.current) chatFileRef.current.value='' }} className="text-slate-500 hover:text-white">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                  </div>
                )}
                <form onSubmit={sendChat}>
                  <div className="flex gap-2 items-end">
                    <input ref={chatFileRef} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.txt,.md,.csv" onChange={e => setAttachedFile(e.target.files?.[0]||null)} />
                    <button type="button" onClick={() => chatFileRef.current?.click()} className="text-slate-400 hover:text-white p-2.5 rounded-xl hover:bg-slate-700 transition-colors flex-shrink-0">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
                    </button>
                    <textarea value={chatInput} onChange={e => setChatInput(e.target.value)}
                      onKeyDown={e => { if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); sendChat(e as unknown as React.FormEvent) }}}
                      onPaste={e => {
                        const cbd = e.nativeEvent.clipboardData || (e as unknown as {clipboardData: DataTransfer}).clipboardData
                        if (!cbd) return
                        // Check files first (Windows screenshots)
                        const fileList = Array.from(cbd.files || [])
                        const imgFile = fileList.find(f => f.type.startsWith('image/'))
                        if (imgFile) {
                          const named = new File([imgFile], `貼上圖片_${Date.now()}.png`, { type: imgFile.type })
                          setAttachedFile(named)
                          e.preventDefault()
                          return
                        }
                        // Fallback: check items
                        const items = Array.from(cbd.items || [])
                        const imgItem = items.find(i => i.type.startsWith('image/'))
                        if (imgItem) {
                          const file = imgItem.getAsFile()
                          if (file) {
                            const named = new File([file], `貼上圖片_${Date.now()}.png`, { type: file.type })
                            setAttachedFile(named)
                            e.preventDefault()
                          }
                        }
                      }}
                      placeholder="輸入化工問題... (Enter 送出，可貼上圖片)" rows={1}
                      className="flex-1 bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors resize-none text-sm" style={{maxHeight:'120px'}} />
                    <button type="submit" disabled={sending||(!chatInput.trim()&&!attachedFile)}
                      className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl px-4 py-3 transition-colors flex-shrink-0">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}

          {/* ── Examples panel ── */}
          {activeTab === 'examples' && (
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {!selectedEx ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <p className="text-slate-400 font-medium mb-1">選擇例題</p>
                  <p className="text-slate-500 text-sm">從左側選擇例題查看詳情</p>
                </div>
              ) : (
                <div className="max-w-3xl">
                  <h2 className="text-white font-bold text-lg mb-1">{selectedEx.title}</h2>
                  <div className="flex items-center gap-3 mb-3">
                    {selectedEx.section && <span className="text-slate-400 text-sm">{selectedEx.section}</span>}
                    {selectedEx.page_num && <span className="text-slate-500 text-sm">p.{selectedEx.page_num}</span>}
                  </div>
                  {selectedEx.tags?.length>0 && (
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {selectedEx.tags.map((t,i) => <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-blue-900/30 text-blue-300 border border-blue-800/50">{t}</span>)}
                    </div>
                  )}
                  {selectedEx.problem && (
                    <div className="bg-slate-800 rounded-xl p-4 mb-4 border border-slate-700">
                      <p className="text-slate-400 text-xs font-medium mb-2 uppercase tracking-wide">題目</p>
                      <LatexRenderer content={selectedEx.problem} className="text-slate-100 text-sm" />
                    </div>
                  )}
                  {selectedEx.image_description && (
                    <div className="bg-slate-800/50 rounded-xl p-4 mb-4 border border-slate-700/50">
                      <p className="text-slate-500 text-xs font-medium mb-2 uppercase tracking-wide">圖表說明</p>
                      <LatexRenderer content={selectedEx.image_description} className="text-slate-300 text-sm" />
                    </div>
                  )}
                  {selectedEx.solution && (
                    <div className="bg-emerald-900/20 rounded-xl p-4 mb-4 border border-emerald-800/30">
                      <p className="text-emerald-400 text-xs font-medium mb-2 uppercase tracking-wide">解題過程</p>
                      <LatexRenderer content={selectedEx.solution} className="text-slate-100 text-sm" />
                    </div>
                  )}
                  {selectedEx.answer && (
                    <div className="bg-blue-900/20 rounded-xl p-4 border border-blue-800/30">
                      <p className="text-blue-400 text-xs font-medium mb-2 uppercase tracking-wide">最終答案</p>
                      <LatexRenderer content={selectedEx.answer} className="text-slate-100 text-sm font-medium" />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Notes panel ── */}
          {activeTab === 'notes' && (
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {showNoteForm ? (
                <div className="max-w-2xl">
                  <h2 className="text-white font-semibold mb-4">新增 AI 筆記</h2>
                  <div className="space-y-3">
                    <input value={noteTitle} onChange={e => setNoteTitle(e.target.value)} placeholder="筆記標題"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 text-sm" />
                    <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
                      <p className="text-slate-400 text-xs mb-3">加入對話內容讓 AI 整理成筆記：</p>
                      <div className="space-y-2 mb-3 max-h-48 overflow-y-auto">
                        {noteMessages.map((m,i) => (
                          <div key={i} className={`flex items-start gap-2 ${m.role==='user'?'flex-row-reverse':''}`}>
                            <div className={`text-xs px-3 py-2 rounded-xl flex-1 ${m.role==='user'?'bg-blue-600/30 text-blue-200':'bg-slate-700 text-slate-300'}`}>{m.content}</div>
                            <button onClick={() => setNoteMessages(prev => prev.filter((_,j)=>j!==i))} className="text-slate-600 hover:text-red-400 mt-1 flex-shrink-0">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>
                          </div>
                        ))}
                      </div>
                      <input value={noteInput} onChange={e => setNoteInput(e.target.value)}
                        onKeyDown={e => { if(e.key==='Enter'&&noteInput.trim()){ setNoteMessages(prev=>[...prev,{role:'user',content:noteInput.trim()}]); setNoteInput('') }}}
                        placeholder="輸入對話內容 + Enter"
                        className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-1.5 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-blue-500" />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={generateNote} disabled={generating||!noteTitle.trim()||noteMessages.length===0}
                        className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-xl py-2.5 transition-colors">
                        {generating ? 'AI 生成中...' : '✨ AI 生成筆記'}
                      </button>
                      <button onClick={() => setShowNoteForm(false)} className="text-slate-500 hover:text-white text-sm px-4 py-2.5 rounded-xl hover:bg-slate-700 transition-colors">取消</button>
                    </div>
                  </div>
                </div>
              ) : !selectedNote ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <p className="text-slate-400 font-medium mb-1">選擇筆記</p>
                  <p className="text-slate-500 text-sm">從左側選擇，或點擊「新增筆記」</p>
                </div>
              ) : (
                <div className="max-w-3xl">
                  <h2 className="text-white font-bold text-xl mb-4">{selectedNote.title}</h2>
                  <div className="text-slate-300 text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMd(selectedNote.content) }} />
                </div>
              )}
            </div>
          )}

          {/* ── Practice panel ── */}
          {activeTab === 'practice' && !selectedCat && (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
              <p className="text-slate-400 font-medium mb-1">選擇練習類別</p>
              <p className="text-slate-500 text-sm">從左側選擇類別</p>
            </div>
          )}
          {activeTab === 'practice' && selectedCat && (
            <div className="flex flex-1 overflow-hidden">
              {/* Question list */}
              <div className="w-60 flex-shrink-0 border-r border-slate-700 flex flex-col overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-700">
                  <p className="text-white font-medium text-sm truncate">{selectedCat.name}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{practiceQs.length} 道題目</p>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {qsLoading ? <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
                  : practiceQs.length===0 ? <div className="text-slate-500 text-xs text-center py-8 px-4">此類別尚無題目</div>
                  : practiceQs.map(q => (
                    <button key={q.id} onClick={() => { setSelectedQ(q); setShowAnswer(false) }}
                      className={`w-full text-left px-3 py-3 border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors ${selectedQ?.id===q.id ? 'bg-slate-700/50 border-l-2 border-l-blue-500' : ''}`}>
                      <p className="text-slate-400 text-xs mb-0.5">題目 {q.question_num}</p>
                      <p className="text-white text-xs line-clamp-3">{q.question}</p>
                    </button>
                  ))}
                </div>
              </div>
              {/* Question detail */}
              <div className="flex-1 overflow-y-auto p-6">
                {!selectedQ ? (
                  <div className="flex items-center justify-center h-full text-slate-400 text-sm">從左側選擇題目</div>
                ) : (
                  <div className="max-w-2xl">
                    <p className="text-slate-500 text-xs mb-2">題目 {selectedQ.question_num}</p>
                    <div className="bg-slate-800 rounded-xl p-5 border border-slate-700 mb-4">
                      <LatexRenderer content={selectedQ.question} className="text-slate-100 text-sm leading-relaxed" />
                    </div>
                    {!showAnswer ? (
                      <button onClick={() => setShowAnswer(true)}
                        className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded-xl px-5 py-2.5 transition-colors">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        顯示解答
                      </button>
                    ) : (
                      <div className="bg-emerald-900/20 rounded-xl p-5 border border-emerald-800/30">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-emerald-400 text-xs font-medium uppercase tracking-wide">解答</p>
                          <span className="text-slate-600 text-xs">{selectedQ.answer_source==='ai' ? 'AI 生成' : '來源文件'}</span>
                        </div>
                        <LatexRenderer content={selectedQ.answer||'（無解答）'} className="text-slate-100 text-sm leading-relaxed" />
                      </div>
                    )}
                    <div className="flex gap-2 mt-4">
                      {selectedQ.question_num > 1 && (
                        <button onClick={() => { const p=practiceQs.find(q=>q.question_num===(selectedQ?.question_num??1)-1); if(p){setSelectedQ(p);setShowAnswer(false)} }}
                          className="flex items-center gap-1.5 text-slate-400 hover:text-white text-sm px-3 py-2 rounded-xl hover:bg-slate-700 transition-colors">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>上一題
                        </button>
                      )}
                      {selectedQ.question_num < practiceQs.length && (
                        <button onClick={() => { const n=practiceQs.find(q=>q.question_num===(selectedQ?.question_num??0)+1); if(n){setSelectedQ(n);setShowAnswer(false)} }}
                          className="flex items-center gap-1.5 text-slate-400 hover:text-white text-sm px-3 py-2 rounded-xl hover:bg-slate-700 transition-colors ml-auto">
                          下一題<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>{/* end right */}
      </div>{/* end body */}
    </div>
  )
}
