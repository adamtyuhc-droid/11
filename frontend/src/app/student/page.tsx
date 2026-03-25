'use client'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

interface Subject {
  id: string
  name: string
  color: string
  unit_count: number
  created_at: string
}

interface Unit {
  id: string
  title: string
  course: string
  section: string
  created_at: string
}

const COLORS = [
  { key: 'blue',   bg: 'bg-blue-600',   light: 'bg-blue-600/15 border-blue-700/50',   text: 'text-blue-400',   hover: 'hover:bg-blue-600/25' },
  { key: 'purple', bg: 'bg-purple-600', light: 'bg-purple-600/15 border-purple-700/50', text: 'text-purple-400', hover: 'hover:bg-purple-600/25' },
  { key: 'green',  bg: 'bg-emerald-600',light: 'bg-emerald-600/15 border-emerald-700/50',text: 'text-emerald-400',hover: 'hover:bg-emerald-600/25' },
  { key: 'red',    bg: 'bg-rose-600',   light: 'bg-rose-600/15 border-rose-700/50',   text: 'text-rose-400',   hover: 'hover:bg-rose-600/25' },
  { key: 'orange', bg: 'bg-orange-500', light: 'bg-orange-500/15 border-orange-600/50',text: 'text-orange-400', hover: 'hover:bg-orange-500/25' },
  { key: 'teal',   bg: 'bg-teal-600',   light: 'bg-teal-600/15 border-teal-700/50',   text: 'text-teal-400',   hover: 'hover:bg-teal-600/25' },
]

function getColor(key: string) {
  return COLORS.find(c => c.key === key) || COLORS[0]
}

export default function SubjectHomePage() {
  const router = useRouter()
  const [userName, setUserName] = useState('')
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loading, setLoading] = useState(true)

  // Add subject
  const [showAddInput, setShowAddInput] = useState(false)
  const [newSubjectName, setNewSubjectName] = useState('')
  const [newSubjectColor, setNewSubjectColor] = useState('blue')
  const [creating, setCreating] = useState(false)
  const addInputRef = useRef<HTMLInputElement>(null)

  // Units modal
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null)
  const [units, setUnits] = useState<Unit[]>([])
  const [unitsLoading, setUnitsLoading] = useState(false)

  // All documents (for assigning to subject)
  const [allDocs, setAllDocs] = useState<{id:string;title:string;course:string}[]>([])
  const [showAssignModal, setShowAssignModal] = useState(false)
  const [assigning, setAssigning] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        router.push('/')
      } else {
        setUserName(session.user.user_metadata?.full_name || session.user.email || '')
      }
    })
    fetchSubjects()
  }, [router])

  useEffect(() => {
    if (showAddInput) addInputRef.current?.focus()
  }, [showAddInput])

  const fetchSubjects = async () => {
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/subjects`)
      if (res.ok) {
        const data = await res.json()
        setSubjects(data.subjects || [])
      }
    } catch { /* silent */ }
    setLoading(false)
  }

  const fetchUnits = async (subject: Subject) => {
    setSelectedSubject(subject)
    setUnitsLoading(true)
    setUnits([])
    try {
      const res = await fetch(`${API_URL}/subjects/${subject.id}/units`)
      if (res.ok) {
        const data = await res.json()
        setUnits(data.units || [])
      }
    } catch { /* silent */ }
    setUnitsLoading(false)
  }

  const fetchAllDocs = async () => {
    try {
      const res = await fetch(`${API_URL}/upload/documents`)
      if (res.ok) {
        const data = await res.json()
        setAllDocs((data.documents || []).filter((d: {status:string}) => d.status === 'ready'))
      }
    } catch { /* silent */ }
  }

  const handleCreateSubject = async () => {
    if (!newSubjectName.trim()) return
    setCreating(true)
    try {
      const res = await fetch(`${API_URL}/subjects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newSubjectName.trim(), color: newSubjectColor }),
      })
      if (res.ok) {
        setNewSubjectName('')
        setShowAddInput(false)
        await fetchSubjects()
      }
    } catch { /* silent */ }
    setCreating(false)
  }

  const handleDeleteSubject = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    await fetch(`${API_URL}/subjects/${id}`, { method: 'DELETE' }).catch(() => {})
    setSubjects(prev => prev.filter(s => s.id !== id))
  }

  const handleAssignDoc = async (docId: string) => {
    if (!selectedSubject) return
    setAssigning(docId)
    try {
      await fetch(`${API_URL}/subjects/documents/${docId}/subject`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject_id: selectedSubject.id }),
      })
      await fetchUnits(selectedSubject)
      await fetchSubjects()
    } catch { /* silent */ }
    setAssigning(null)
    setShowAssignModal(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/')
  }

  return (
    <div className="flex flex-col h-screen bg-slate-900 overflow-hidden">
      {/* Header */}
      <header className="h-14 bg-slate-800 border-b border-slate-700 flex items-center px-6 gap-4 flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center">
            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <span className="text-white font-semibold">化工 AI 圖書館</span>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-slate-600 rounded-full flex items-center justify-center text-xs text-white font-medium">
            {userName.charAt(0).toUpperCase()}
          </div>
          <span className="text-slate-400 text-sm hidden md:block">{userName}</span>
          <button onClick={handleLogout} className="text-slate-500 hover:text-white p-1.5 rounded-lg hover:bg-slate-700 transition-colors" title="登出">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main */}
      <div className="flex-1 overflow-y-auto p-8">
        <div className="max-w-5xl mx-auto">
          <div className="mb-8">
            <h1 className="text-white text-2xl font-bold mb-1">選擇科目</h1>
            <p className="text-slate-500 text-sm">點擊科目進入單元，開始 AI 輔助學習</p>
          </div>

          {loading ? (
            <div className="text-slate-500 text-sm text-center py-20">載入中...</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {subjects.map(subject => {
                const c = getColor(subject.color)
                return (
                  <div
                    key={subject.id}
                    onClick={() => fetchUnits(subject)}
                    className={`group relative border rounded-2xl p-5 cursor-pointer transition-all ${c.light} ${c.hover}`}
                  >
                    <div className={`w-10 h-10 ${c.bg} rounded-xl flex items-center justify-center mb-3`}>
                      <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                      </svg>
                    </div>
                    <p className="text-white font-semibold text-sm leading-snug mb-1">{subject.name}</p>
                    <p className={`text-xs ${c.text}`}>{subject.unit_count} 個單元</p>
                    <div
                      onClick={e => handleDeleteSubject(e, subject.id)}
                      className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all p-1 rounded-lg hover:bg-slate-700/50 cursor-pointer"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </div>
                  </div>
                )
              })}

              {/* 新增科目卡片 */}
              {!showAddInput ? (
                <div
                  onClick={() => setShowAddInput(true)}
                  className="border border-dashed border-slate-700 hover:border-slate-500 rounded-2xl p-5 cursor-pointer transition-all flex flex-col items-center justify-center gap-2 text-slate-600 hover:text-slate-400 min-h-[120px]"
                >
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  <span className="text-sm font-medium">新增科目</span>
                </div>
              ) : (
                <div className="border border-slate-600 rounded-2xl p-4 bg-slate-800/50">
                  <input
                    ref={addInputRef}
                    value={newSubjectName}
                    onChange={e => setNewSubjectName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleCreateSubject(); if (e.key === 'Escape') { setShowAddInput(false); setNewSubjectName('') }}}
                    placeholder="輸入科目名稱..."
                    className="w-full bg-transparent text-white text-sm placeholder-slate-600 outline-none mb-3"
                  />
                  {/* 顏色選擇 */}
                  <div className="flex gap-1.5 mb-3">
                    {COLORS.map(c => (
                      <div
                        key={c.key}
                        onClick={() => setNewSubjectColor(c.key)}
                        className={`w-5 h-5 ${c.bg} rounded-full cursor-pointer transition-transform ${newSubjectColor === c.key ? 'ring-2 ring-white ring-offset-1 ring-offset-slate-800 scale-110' : 'opacity-60 hover:opacity-100'}`}
                      />
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleCreateSubject}
                      disabled={creating || !newSubjectName.trim()}
                      className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs rounded-lg py-1.5 transition-colors"
                    >
                      {creating ? '建立中...' : '建立'}
                    </button>
                    <button
                      onClick={() => { setShowAddInput(false); setNewSubjectName('') }}
                      className="text-slate-500 hover:text-white text-xs px-2 py-1.5 rounded-lg hover:bg-slate-700 transition-colors"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Units Modal */}
      {selectedSubject && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 ${getColor(selectedSubject.color).bg} rounded-lg flex items-center justify-center`}>
                  <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-white font-semibold">{selectedSubject.name}</h2>
                  <p className="text-slate-500 text-xs">選擇單元進入學習介面</p>
                </div>
              </div>
              <button onClick={() => setSelectedSubject(null)} className="text-slate-500 hover:text-white p-1.5 rounded-lg hover:bg-slate-700 transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Units List */}
            <div className="max-h-80 overflow-y-auto px-4 py-3">
              {unitsLoading ? (
                <div className="text-slate-500 text-sm text-center py-8">載入中...</div>
              ) : units.length === 0 ? (
                <div className="text-slate-500 text-sm text-center py-8">
                  <p className="mb-1">此科目尚無單元</p>
                  <p className="text-xs text-slate-600">點擊下方「加入文件」指定已上傳的講義</p>
                </div>
              ) : (
                units.map(unit => (
                  <div
                    key={unit.id}
                    onClick={() => {
                      setSelectedSubject(null)
                      router.push(`/student/learn/${unit.id}?subjectName=${encodeURIComponent(selectedSubject.name)}&unitName=${encodeURIComponent(unit.title)}`)
                    }}
                    className="flex items-center gap-3 p-3 rounded-xl hover:bg-slate-700/60 cursor-pointer transition-colors group"
                  >
                    <div className="w-9 h-9 bg-slate-700 rounded-xl flex items-center justify-center flex-shrink-0">
                      <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-medium truncate">{unit.title}</p>
                      {unit.course && <p className="text-slate-500 text-xs">{unit.course}</p>}
                    </div>
                    <svg className="w-4 h-4 text-slate-600 group-hover:text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                ))
              )}
            </div>

            {/* Actions */}
            <div className="px-4 py-3 border-t border-slate-700 flex gap-2">
              <button
                onClick={async () => { await fetchAllDocs(); setShowAssignModal(true) }}
                className="flex-1 flex items-center justify-center gap-2 border border-slate-600 hover:border-slate-500 text-slate-400 hover:text-white text-sm rounded-xl py-2 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                加入文件
              </button>
              <button
                onClick={() => router.push('/student/upload')}
                className="flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-xl py-2 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                上傳新文件
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Document Modal */}
      {showAssignModal && selectedSubject && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-slate-800 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
              <h3 className="text-white font-semibold text-sm">選擇要加入的文件</h3>
              <button onClick={() => setShowAssignModal(false)} className="text-slate-500 hover:text-white p-1 rounded-lg hover:bg-slate-700 transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-3">
              {allDocs.filter(d => !units.find(u => u.id === d.id)).length === 0 ? (
                <p className="text-slate-500 text-sm text-center py-6">沒有可加入的文件（所有文件已在此科目）</p>
              ) : (
                allDocs.filter(d => !units.find(u => u.id === d.id)).map(doc => (
                  <div
                    key={doc.id}
                    onClick={() => handleAssignDoc(doc.id)}
                    className="flex items-center gap-3 p-3 rounded-xl hover:bg-slate-700/60 cursor-pointer transition-colors"
                  >
                    <div className="w-8 h-8 bg-slate-700 rounded-lg flex items-center justify-center flex-shrink-0">
                      <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm truncate">{doc.title}</p>
                      {doc.course && <p className="text-slate-500 text-xs">{doc.course}</p>}
                    </div>
                    {assigning === doc.id && <span className="text-slate-500 text-xs">加入中...</span>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
