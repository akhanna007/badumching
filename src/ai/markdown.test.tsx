import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Markdown } from './markdown'

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />).replace(/^<div class="assistant-md">|<\/div>$/g, '')

describe('Markdown', () => {
  it('keeps plain text as a paragraph', () => {
    expect(html('Done, it is on Friday.')).toBe('<p>Done, it is on Friday.</p>')
  })

  it('renders bold, italic and code', () => {
    expect(html('**Monday**: *gym* and `call`')).toBe('<p><strong>Monday</strong>: <em>gym</em> and <code>call</code></p>')
  })

  it('renders a week summary with a heading and bullet lists', () => {
    expect(html('Here is your week:\n\n* **Monday:**\n  * [ ] gym\n* **Tuesday:** nothing')).toBe(
      '<p>Here is your week:</p><ul><li><strong>Monday:</strong></li><li>[ ] gym</li><li><strong>Tuesday:</strong> nothing</li></ul>',
    )
  })

  it('renders numbered lists and headings', () => {
    expect(html('## Plan\n1. Email Sam\n2. Book flights')).toBe('<p><strong>Plan</strong></p><ol><li>Email Sam</li><li>Book flights</li></ol>')
  })

  it('never turns text into markup', () => {
    expect(html('<img src=x onerror=alert(1)> **hi**')).toBe('<p>&lt;img src=x onerror=alert(1)&gt; <strong>hi</strong></p>')
  })

  it('leaves a lone asterisk alone', () => {
    expect(html('5 * 3 = 15')).toBe('<p>5 * 3 = 15</p>')
  })
})
