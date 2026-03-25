import type { Language } from '@/hooks/useLanguage'

interface Props {
  language: Language
  onChange: (lang: Language) => void
}

export default function LanguageToggle({ language, onChange }: Props) {
  return (
    <div className="flex bg-slate-700 rounded-lg p-0.5 text-xs border border-slate-600">
      <button
        onClick={() => onChange('zh-TW')}
        className={`px-2.5 py-1 rounded transition-colors font-medium ${
          language === 'zh-TW' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
        }`}
      >中</button>
      <button
        onClick={() => onChange('en')}
        className={`px-2.5 py-1 rounded transition-colors font-medium ${
          language === 'en' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
        }`}
      >EN</button>
    </div>
  )
}
