'use client'
import { useState, useRef, useEffect } from 'react'

interface Source {
  title: string
  section: string
  page: number
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Source[]
  from_memory?: boolean
  question_type?: string
  loading?: boolean
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

const questionTypeLabel: Record<string, string> = {
  concept: '概念題',
  calculation: '計算題',
  design: '設計題',
  comparison: '比較題',
}

const questionTypeColor: Record<string, string> = {
  concept: 'bg-blue-900/50 text-blue-300 border-blue-700',
  calculation: 'bg-red-900/50 text-red-300 border-red-700',
  design: 'bg-purple-900/50 text-purple-300 border-purple-700',
  comparison: 'bg-yellow-900/50 text-yellow-300 border-yellow-700',
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '0',
      role: 'assistant',
      content: '你好！我是化工系 AI 助教。你可以問我任何化工相關的問題，我會根據你上傳的講義和教材來回答。\n\n試著問我：「什麼是 Reynolds number？」或「請解釋 Bernoulli 方程式」',
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || loading) return

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim(),
    }
    const loadingMsg: Message = {
      id: (Date.now() + 1).toString(),
      role: 'assistant',
      content: '',
      loading: true,
    }

    setMessages(prev => [...prev, userMsg, loadingMsg])
    setInput('')
    setLoading(true)

    try {
      const res = await fetch(`${API_URL}/chat/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: userMsg.content, document_id: null }),
      })

      if (!res.ok) throw new Error('伺服器錯誤')
      const data = await res.json()

      setMessages(prev => prev.map(msg =>
        msg.id === loadingMsg.id
          ? {
              ...msg,
              content: data.answer,
              sources: data.sources,
              from_memory: data.from_memory,
              question_type: data.question_type,
              loading: false,
            }
          : msg
      ))
    } catch {
      setMessages(prev => prev.map(msg =>
        msg.id === loadingMsg.id
          ? { ...msg, content: '❌ 發生錯誤，請確認後端服務是否運行中。', loading: false }
          : msg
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
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-700 bg-slate-800/50">
        <h1 className="text-white font-semibold">AI 問答</h1>
        <p className="text-slate-400 text-sm">基於你的講義和教材回答問題</p>
      </div>

      {/* 對話區 */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
        {messages.map(msg => (
          <div key={msg.id} className={`message-enter flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0 mr-3 mt-1">
                <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17H3a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2h-2" />
                </svg>
              </div>
            )}

            <div className={`max-w-2xl ${msg.role === 'user' ? 'order-first' : ''}`}>
              {msg.loading ? (
                <div className="bg-slate-800 rounded-2xl px-5 py-4 border border-slate-700">
                  <div className="flex items-center gap-2 text-slate-400">
                    <div className="flex gap-1">
                      <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:'0ms'}}></span>
                      <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:'150ms'}}></span>
                      <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{animationDelay:'300ms'}}></span>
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
                    {/* 標籤列 */}
                    {msg.role === 'assistant' && (msg.question_type || msg.from_memory) && (
                      <div className="flex gap-2 mb-3">
                        {msg.question_type && (
                          <span className={`text-xs px-2 py-0.5 rounded-full border ${questionTypeColor[msg.question_type] || 'bg-slate-700 text-slate-300 border-slate-600'}`}>
                            {questionTypeLabel[msg.question_type] || msg.question_type}
                          </span>
                        )}
                        {msg.from_memory && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-green-900/50 text-green-300 border border-green-700">
                            ⚡ 快取回答
                          </span>
                        )}
                      </div>
                    )}

                    {/* 內容 */}
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                  </div>

                  {/* 來源引用 */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {msg.sources.map((source, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs text-slate-500 bg-slate-800/50 rounded-lg px-3 py-1.5 border border-slate-700/50">
                          <svg className="w-3 h-3 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253" />
                          </svg>
                          <span>{source.title}</span>
                          {source.section && <span className="text-slate-600">›</span>}
                          {source.section && <span>{source.section}</span>}
                          {source.page && <span className="text-slate-600 ml-auto">p.{source.page}</span>}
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

      {/* 輸入區 */}
      <div className="px-6 py-4 border-t border-slate-700 bg-slate-800/50">
        <form onSubmit={handleSubmit}>
          <div className="flex gap-3 items-end">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="輸入你的化工問題... (Enter 送出，Shift+Enter 換行)"
              rows={1}
              className="flex-1 bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors resize-none text-sm"
              style={{ maxHeight: '120px' }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl px-4 py-3 transition-colors flex-shrink-0"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          </div>
        </form>
        <p className="text-slate-600 text-xs mt-2 text-center">AI 回答基於你上傳的教材內容，請以教材為準</p>
      </div>
    </div>
  )
}
