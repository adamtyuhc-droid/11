'use client'
import { useState, useRef, useEffect, useCallback, use } from 'react'
import LatexRenderer from '@/components/LatexRenderer'
import LanguageToggle from '@/components/LanguageToggle'
import ConversationSidebar from '@/components/ConversationSidebar'
import { useLanguage } from '@/hooks/useLanguage'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Source { title: string; section: string; page: number }
interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Source[]
  from_memory?: boolean
  question_type?: string
  filename?: string
  loading?: boolean
}

const questionTypeLabel: Record<string, string> = {
  concept: '概念題', calculation: '計算題', design: '設計題', comparison: '比較題',
}
const questionTypeColor: Record<string, string> = {
  concept: 'bg-blue-900/50 text-blue-300 border-blue-700',
  calculation: 'bg-red-900/50 text-red-300 border-red-700',
  design: 'bg-purple-900/50 text-purple-300 border-purple-700',
  comparison: 'bg-yellow-900/50 text-yellow-300 border-yellow-700',
}

export default function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: conversationId } = use(params)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [initLoading, setInitLoading] = useState(true)
  const [attachedFile, setAttachedFile] = useState<File | null>(null)
  const [titled, setTitled] = useState(false)
  const [sidebarRefresh, setSidebarRefresh] = useState(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { language, setLanguage } = useLanguage()

  useEffect(() => {
    setInitLoading(true)
    setMessages([])
    fetch(`${API_URL}/conversations/${conversationId}`)
      .then(r => r.json())
      .then(data => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const msgs: Message[] = (data.messages || []).map((m: any, i: number) => ({
          id: String(i),
          role: m.role,
          content: m.content,
          sources: m.sources,
          from_memory: m.from_memory,
          question_type: m.question_type,
          filename: m.filename,
        }))
        setMessages(msgs)
        setTitled(data.title && data.title !== '新對話')
      })
      .catch(() => {})
      .finally(() => setInitLoading(false))
  }, [conversationId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const saveMessages = useCallback(async (msgs: Message[]) => {
    const payload = msgs.filter(m => !m.loading).map(m => ({
      role: m.role,
      content: m.content,
      sources: m.sources,
      from_memory: m.from_memory,
      question_type: m.question_type,
      filename: m.filename,
    }))
    await fetch(`${API_URL}/conversations/${conversationId}/messages`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: payload }),
    }).catch(() => {})
  }, [conversationId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if ((!input.trim() && !attachedFile) || loading) return

    const questionText = input.trim() || `[附件：${attachedFile!.name}]`
    const currentFile = attachedFile
    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: questionText,
      filename: currentFile?.name,
    }
    const loadingMsg: Message = {
      id: (Date.now() + 1).toString(),
      role: 'assistant',
      content: '',
      loading: true,
    }

    setMessages(prev => [...prev, userMsg, loadingMsg])
    setInput('')
    setAttachedFile(null)
    setLoading(true)

    try {
      const formData = new FormData()
      formData.append('question', questionText)
      formData.append('language', language)
      formData.append('conversation_id', conversationId)
      if (currentFile) formData.append('file', currentFile)

      const res = await fetch(`${API_URL}/chat/ask`, { method: 'POST', body: formData })
      if (!res.ok) throw new Error('伺服器錯誤')
      const data = await res.json()

      const assistantMsg: Message = {
        id: loadingMsg.id,
        role: 'assistant',
        content: data.answer,
        sources: data.sources,
        from_memory: data.from_memory,
        question_type: data.question_type,
        loading: false,
      }

      const finalMsgs = [...messages, userMsg, assistantMsg]
      setMessages(finalMsgs)
      await saveMessages(finalMsgs)

      // Auto-title on first exchange
      if (!titled) {
        fetch(`${API_URL}/conversations/${conversationId}/auto-title`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ first_message: questionText }),
        }).catch(() => {})
        setTitled(true)
        setSidebarRefresh(r => r + 1)
      }
    } catch {
      setMessages(prev => prev.map(m =>
        m.id === loadingMsg.id
          ? { ...m, content: '❌ 發生錯誤，請確認後端服務是否運行中。', loading: false }
          : m
      ))
    }
    setLoading(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit(e as unknown as React.FormEvent)
    }
  }

  return (
    <div className="flex h-full">
      <ConversationSidebar activeId={conversationId} refreshKey={sidebarRefresh} />

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-3 border-b border-slate-700 bg-slate-800/50 flex items-center justify-between flex-shrink-0">
          <div>
            <h1 className="text-white font-semibold text-sm">AI 問答</h1>
            <p className="text-slate-500 text-xs">基於講義和教材回答問題，可附加檔案提問</p>
          </div>
          <LanguageToggle language={language} onChange={setLanguage} />
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
          {initLoading ? (
            <div className="flex items-center justify-center h-32 text-slate-500 text-sm">載入中...</div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center pb-20">
              <div className="w-12 h-12 bg-blue-600/20 rounded-2xl flex items-center justify-center mb-3">
                <svg className="w-6 h-6 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              </div>
              <p className="text-slate-300 font-medium mb-1">開始提問</p>
              <p className="text-slate-500 text-sm max-w-xs">試著問「什麼是 Reynolds number？」或附加一份 PDF 進行提問</p>
            </div>
          ) : (
            messages.map(msg => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0 mr-3 mt-1">
                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17H3a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2h-2" />
                    </svg>
                  </div>
                )}
                <div className="max-w-2xl">
                  {msg.loading ? (
                    <div className="bg-slate-800 rounded-2xl px-5 py-4 border border-slate-700">
                      <div className="flex items-center gap-2 text-slate-400">
                        <div className="flex gap-1">
                          <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:'0ms'}} />
                          <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:'150ms'}} />
                          <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:'300ms'}} />
                        </div>
                        <span className="text-sm">AI 思考中...</span>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className={`rounded-2xl px-5 py-4 ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-800 text-slate-100 border border-slate-700'
                      }`}>
                        {msg.filename && msg.role === 'user' && (
                          <div className="flex items-center gap-1.5 mb-2 text-blue-200 text-xs">
                            <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                            </svg>
                            <span className="truncate">{msg.filename}</span>
                          </div>
                        )}
                        {msg.role === 'assistant' && (msg.question_type || msg.from_memory) && (
                          <div className="flex gap-2 mb-3">
                            {msg.question_type && (
                              <span className={`text-xs px-2 py-0.5 rounded-full border ${questionTypeColor[msg.question_type] || 'bg-slate-700 text-slate-300 border-slate-600'}`}>
                                {questionTypeLabel[msg.question_type] || msg.question_type}
                              </span>
                            )}
                            {msg.from_memory && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-green-900/50 text-green-300 border border-green-700">⚡ 快取</span>
                            )}
                          </div>
                        )}
                        {msg.role === 'assistant'
                          ? <LatexRenderer content={msg.content} className="text-sm text-slate-100" />
                          : <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                        }
                      </div>
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {msg.sources.map((s, i) => (
                            <div key={i} className="flex items-center gap-2 text-xs text-slate-500 bg-slate-800/50 rounded-lg px-3 py-1.5 border border-slate-700/50">
                              <svg className="w-3 h-3 text-slate-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253" />
                              </svg>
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
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <div className="px-6 py-4 border-t border-slate-700 bg-slate-800/50 flex-shrink-0">
          {attachedFile && (
            <div className="flex items-center gap-2 mb-3 bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2">
              <svg className="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
              <span className="text-slate-300 text-sm truncate flex-1">{attachedFile.name}</span>
              <button
                onClick={() => { setAttachedFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}
                className="text-slate-500 hover:text-white transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
          <form onSubmit={handleSubmit}>
            <div className="flex gap-2 items-end">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.docx,.xlsx,.xls,.pptx,.ppt,.txt,.md,.csv"
                onChange={e => setAttachedFile(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-slate-400 hover:text-white p-2.5 rounded-xl hover:bg-slate-700 transition-colors flex-shrink-0"
                title="附加檔案 (PDF/圖片/Word/Excel/PPT)"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
              </button>
              <textarea
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="輸入化工問題... (Enter 送出，Shift+Enter 換行)"
                rows={1}
                className="flex-1 bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors resize-none text-sm"
                style={{ maxHeight: '120px' }}
              />
              <button
                type="submit"
                disabled={loading || (!input.trim() && !attachedFile)}
                className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl px-4 py-3 transition-colors flex-shrink-0"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </div>
          </form>
          <p className="text-slate-600 text-xs mt-2 text-center">AI 回答基於上傳的教材，請以教材為準</p>
        </div>
      </div>
    </div>
  )
}
