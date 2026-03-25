'use client'
import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [userName, setUserName] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        router.push('/')
      } else {
        setUserName(session.user.user_metadata?.full_name || session.user.email || '')
      }
    })
  }, [router])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/')
  }

  const navItems = [
    { href: '/student/chat', label: 'AI 問答', pattern: '/student/chat' },
    { href: '/student/upload', label: '上傳講義', pattern: '/student/upload' },
    { href: '/student/examples', label: '例題庫', pattern: '/student/examples' },
    { href: '/student/notes', label: '我的筆記', pattern: '/student/notes' },
    { href: '/student/practice', label: '練習區', pattern: '/student/practice' },
  ]

  // 只有在舊版功能頁才顯示頂部 Tab 導覽
  const showTabNav = navItems.some(item => pathname.startsWith(item.pattern))

  return (
    <div className="flex flex-col h-screen bg-slate-900">
      {showTabNav && (
        <header className="h-14 bg-slate-800 border-b border-slate-700 flex items-center px-4 gap-3 flex-shrink-0">
          <div className="flex items-center gap-2 mr-2 flex-shrink-0">
            <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <span className="text-white text-sm font-semibold hidden sm:block whitespace-nowrap">化工 AI 圖書館</span>
          </div>
          <nav className="flex items-center gap-1 flex-1">
            {navItems.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  pathname.startsWith(item.pattern)
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-700'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="w-7 h-7 bg-slate-600 rounded-full flex items-center justify-center text-xs text-white font-medium">
              {userName.charAt(0).toUpperCase()}
            </div>
            <span className="text-slate-400 text-sm hidden md:block truncate max-w-[120px]">{userName}</span>
            <button
              onClick={handleLogout}
              className="text-slate-500 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-slate-700"
              title="登出"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
            </button>
          </div>
        </header>
      )}

      <main className={showTabNav ? 'flex-1 overflow-hidden' : 'h-screen overflow-hidden'}>
        {children}
      </main>
    </div>
  )
}
