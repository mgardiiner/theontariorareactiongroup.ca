// Story, event and About bodies are plain-text fields edited in a textarea: a
// blank line starts a new paragraph, and the pages print each paragraph as
// escaped text. Text pasted in from elsewhere sometimes arrives as HTML instead
// (`<br><br>` between paragraphs, `<p>…</p>`, `&amp;`), which would show on the
// page as literal tags. toParagraphs() turns that markup back into the same
// plain-text paragraphs, and leaves real plain text untouched.

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
}

const LOOKS_LIKE_HTML = /<\/?[a-z][^>]*>|<!--|&(?:#\d+|#x[0-9a-f]+|[a-z]+);/i

function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X'
      const n = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10)
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match
  })
}

// HTML → plain text with the textarea's conventions: <br> is a line break, the
// end of a block element is a paragraph break, every other tag is dropped (its
// text is kept). Tags are stripped before entities are decoded, so an escaped
// `&lt;b&gt;` stays visible text rather than becoming a tag.
export function htmlToText(input: string): string {
  if (!LOOKS_LIKE_HTML.test(input)) return input
  const text = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|section|article)\s*>/gi, '\n\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
  return decodeEntities(text)
}

export function toParagraphs(body?: string | null): string[] {
  return htmlToText((body || '').replace(/\r\n?/g, '\n'))
    .split(/\n[ \t ]*\n/)
    .map(p => p.trim())
    .filter(Boolean)
}

// For the admin: the textarea's own format (blank-line paragraphs) with any
// pasted HTML converted, so it's stored clean. Plain text comes back unchanged,
// so tidying a field nobody pasted HTML into never shows up as an edit.
export function cleanParagraphText(body: string): string {
  if (!LOOKS_LIKE_HTML.test(body || '')) return body
  return toParagraphs(body).join('\n\n')
}
