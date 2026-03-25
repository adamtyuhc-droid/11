'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Conversation {
  id: string
  title: string
  updated_at: string
}

interface Props {
  activeId?: string
  refreshKey?: number
}

export default function ConversationSidebar({ activeId, refreshKey }: Props) {
  const router = useRouter()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)

  const fetchConversations = async () => {
    try {
      const res = await fetch(`${API_URL}/conversations/list`)
      if (res.ok) {
        const data = await res.json()
        setConversations(data.conversations || [])
      }
    } catch { /* silent */ }
    setLoading(false)
  }

  useEffect(() => {
    fetchConversations()
  }, [activeId, refreshKey])

  const handleNew = async () => {
    setCreating(true)
    try {
      const res = await fetch(`${API_URL}/conversations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      if (res.ok) {
        const data = await res.json()
        router.push(`/student/chat/${data.id}`)
      }
    } catch { /* silent */ }
    setCreating(false)
  }

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault()
    e.stopPropagation()
    await fetch(`${API_URL}/conversations/${id}`, { method: 'DELETE' }).catch(() => {})
    setConversations(prev => prev.filter(c => c.id !== id))
    if (activeId === id) {
      router.push('/student/chat')
    }
  }

  const formatTime = (iso: string) => {
    const d = new Date(iso)
    const now = new Date()
    const diff = now.getTime() - d.getTime()
    const mins = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)
    if (mins < 1) return '剛才'
    if (mins < 60) return `${mins} 分鐘前`
    if (hours < 24) return `${hours} 小時前`
    if (days < 7) return `${days} 天前`
    return d.toLocaleDateString('zh-TW', { month: 'short', day: 'numeric' })
  }

  return (
    <div className="w-60 flex-shrink-0 border-r border-slate-700 flex flex-col bg-slate-800/30">
      <div className="p-3 border-b border-slate-700">
        <button
          onClick={handleNew}
          disabled={creating}
          className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-lg px-3 py-2 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          新對話
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {loading ? (
          <div className="text-slate-500 text-xs text-center py-8">載入中...</div>
        ) : conversations.length === 0 ? (
          <div className="text-slate-500 text-xs text-center py-8 px-4">尚無對話記錄</div>
        ) : (
          conversations.map(conv => (
            <Link
              key={conv.id}
              href={`/student/chat/${conv.id}`}
              className={`group flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-slate-700/50 transition-colors ${
                activeId === conv.id ? 'bg-slate-700/70 border-l-2 border-l-blue-500' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className={`text-sm truncate leading-snug ${activeId === conv.id ? 'text-white' : 'text-slate-300'}`}>
                  {conv.title || '新對話'}
                </p>
                <p className="text-slate-600 text-xs mt-0.5">{formatTime(conv.updated_at)}</p>
              </div>
              <button
                onClick={e => handleDelete(e, conv.id)}
                className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all flex-shrink-0 mt-0.5 p-0.5 rounded"
                title="刪除對話"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </Link>
          ))
        )}
      </div>
    </div>
  )
}
