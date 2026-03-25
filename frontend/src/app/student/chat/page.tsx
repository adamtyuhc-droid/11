'use client'
import { useRouter } from 'next/navigation'
import ConversationSidebar from '@/components/ConversationSidebar'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

export default function ChatPage() {
  const router = useRouter()

  const handleNew = async () => {
    try {
      const res = await fetch(`${API_URL}/conversations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      if (res.ok) {
        const data = await res.json()
        router.push(`/student/chat/${data.id}`)
      }
    } catch { /* silent */ }
  }

  return (
    <div className="flex h-full">
      <ConversationSidebar />
      <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
        <div className="w-14 h-14 bg-blue-600/20 rounded-2xl flex items-center justify-center mb-5">
          <svg className="w-7 h-7 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        </div>
        <h2 className="text-white font-semibold text-lg mb-2">化工 AI 助教</h2>
        <p className="text-slate-400 text-sm mb-2 max-w-sm leading-relaxed">
          選擇左側的對話繼續，或建立新對話詢問化工問題
        </p>
        <p className="text-slate-600 text-xs mb-6 max-w-sm">
          可附加 PDF、圖片、Word、Excel 等檔案一起提問
        </p>
        <button
          onClick={handleNew}
          className="bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-xl px-6 py-3 transition-colors"
        >
          建立新對話
        </button>
      </div>
    </div>
  )
}
