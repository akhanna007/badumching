import type { ReactNode } from 'react'
import './markdown.css'

/**
 * Just enough Markdown for chat replies: paragraphs, bullet and numbered lists, headings (shown as
 * bold lines), **bold**, *italic* and `code`. Builds React elements, never HTML strings, so text from
 * a model can't inject markup.
 */
export function Markdown({ text }: { text: string }) {
  return <div className="assistant-md">{blocks(text)}</div>
}

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/
const HEADING = /^\s*#{1,6}\s+(.*)$/

function blocks(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const list = BULLET.test(line) ? BULLET : NUMBERED.test(line) ? NUMBERED : null
    if (list) {
      const items: string[] = []
      while (i < lines.length && list.test(lines[i])) items.push(lines[i++].match(list)![1])
      const children = items.map((item, k) => <li key={k}>{inline(item)}</li>)
      out.push(list === BULLET ? <ul key={out.length}>{children}</ul> : <ol key={out.length}>{children}</ol>)
      continue
    }
    const heading = line.match(HEADING)
    if (heading) {
      out.push(
        <p key={out.length}>
          <strong>{inline(heading[1])}</strong>
        </p>,
      )
      i++
      continue
    }
    // A paragraph runs until a blank line, a list or a heading.
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !BULLET.test(lines[i]) && !NUMBERED.test(lines[i]) && !HEADING.test(lines[i])) para.push(lines[i++])
    out.push(<p key={out.length}>{inline(para.join('\n'))}</p>)
  }
  return out
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, k) => {
    if (/^(\*\*|__).+\1$/.test(part)) return <strong key={k}>{part.slice(2, -2)}</strong>
    if (/^`.+`$/.test(part)) return <code key={k}>{part.slice(1, -1)}</code>
    if (/^([*_]).+\1$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>
    return part
  })
}
