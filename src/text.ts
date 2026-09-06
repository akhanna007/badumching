/** Block text is stored as inline HTML (bold, italic, colour spans); this is what a person reads. */
export function plainText(html: string): string {
  const el = document.createElement('div')
  el.innerHTML = html
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
}
