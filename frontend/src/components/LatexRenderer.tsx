'use client'
import { useEffect, useRef } from 'react'

interface Props {
  content: string
  className?: string
}

export default function LatexRenderer({ content, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!ref.current) return

    import('katex').then(({ default: katex }) => {
      if (!ref.current) return

      // 正確順序：先擷取 LaTeX → render → 再 HTML escape 其餘文字
      // 用 placeholder 替換 LaTeX 區塊，避免 HTML escape 污染公式
      const placeholders: string[] = []

      const withPlaceholders = content
        // 1. display math $$...$$（先處理，避免被 inline 吃掉）
        .replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
          const id = placeholders.length
          try {
            placeholders.push(
              `<span class="katex-block">${katex.renderToString(math.trim(), {
                displayMode: true,
                throwOnError: false,
              })}</span>`
            )
          } catch {
            placeholders.push(`<code>$$${math}$$</code>`)
          }
          return `\x00LATEX${id}\x00`
        })
        // 2. inline math $...$
        .replace(/\$([^$\n]+?)\$/g, (_, math) => {
          const id = placeholders.length
          try {
            placeholders.push(
              katex.renderToString(math.trim(), {
                displayMode: false,
                throwOnError: false,
              })
            )
          } catch {
            placeholders.push(`<code>$${math}$</code>`)
          }
          return `\x00LATEX${id}\x00`
        })

      // 3. HTML escape 非 LaTeX 部分
      const escaped = withPlaceholders
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

      // 4. 把 placeholder 換回已 render 的 KaTeX HTML
      const html = escaped.replace(/\x00LATEX(\d+)\x00/g, (_, id) => placeholders[Number(id)] ?? '')

      ref.current.innerHTML = html
    })
  }, [content])

  return <div ref={ref} className={`leading-relaxed ${className}`} />
}
