import { useState, useEffect } from 'react'

export type Language = 'zh-TW' | 'en'

export function useLanguage() {
  const [language, setLanguageState] = useState<Language>('zh-TW')

  useEffect(() => {
    const saved = localStorage.getItem('preferred_language')
    if (saved === 'en' || saved === 'zh-TW') setLanguageState(saved)
  }, [])

  const setLanguage = (lang: Language) => {
    localStorage.setItem('preferred_language', lang)
    setLanguageState(lang)
  }

  return { language, setLanguage }
}
