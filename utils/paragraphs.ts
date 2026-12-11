// Story, event and About bodies are plain-text fields edited in a textarea: a
// blank line starts a new paragraph, and the pages print each paragraph as
// escaped text. Text pasted in from elsewhere sometimes arrives as HTML instead
// (`<br><br>` between paragraphs, `<p>…</p>`, `&amp;`), which would show on the
// page as literal tags. toParagraphs() turns that markup back into the same
// plain-text paragraphs, and leaves real plain text untouched.

// Only real tag names count as markup, so plain text that happens to use angle
// brackets ("Contact <jane@example.org>", "x<y and z>w") is never stripped.
const BREAK_TAGS = 'br'
const BLOCK_TAGS =
  'p|div|h[1-6]|li|ul|ol|blockquote|section|article|header|footer|table|tr|pre|figure|figcaption|hr'
const CELL_TAGS = 'td|th'
const INLINE_TAGS =
  'a|abbr|b|big|cite|code|del|em|font|i|img|ins|kbd|mark|q|s|small|span|strike|strong|sub|sup|tbody|thead|time|u|wbr|o:p'

// A tag: the name, then optional attributes (a quoted value may contain ">"),
// then an optional self-closing slash.
const ATTRS = `(?:\\s(?:[^>"']|"[^"]*"|'[^']*')*)?`
const tagPattern = (names: string, flags = 'gi') =>
  new RegExp(`<\\/?(?:${names})${ATTRS}\\/?>`, flags)

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '­',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•',
  copy: '©', reg: '®', trade: '™', deg: '°', euro: '€', pound: '£', cent: '¢',
  times: '×', divide: '÷', sect: '§', para: '¶',
  agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', auml: 'ä', Auml: 'Ä',
  ccedil: 'ç', Ccedil: 'Ç',
  eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë',
  icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï',
  ocirc: 'ô', Ocirc: 'Ô', ouml: 'ö', Ouml: 'Ö', oelig: 'œ', OElig: 'Œ',
  ugrave: 'ù', Ugrave: 'Ù', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü',
  ntilde: 'ñ', Ntilde: 'Ñ', szlig: 'ß',
}

const ENTITY = /&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi

function namedEntity(name: string): string | undefined {
  return NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()]
}

const ANY_TAG = tagPattern(`${BREAK_TAGS}|${BLOCK_TAGS}|${CELL_TAGS}|${INLINE_TAGS}`, 'i')

function looksLikeHtml(text: string): boolean {
  if (ANY_TAG.test(text) || text.includes('<!--')) return true
  for (const [, code] of text.matchAll(ENTITY)) {
    if (code[0] === '#' || namedEntity(code) !== undefined) return true
  }
  return false
}

function decodeEntities(text: string): string {
  return text.replace(ENTITY, (match, code: string) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X'
      const n = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10)
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match
    }
    return namedEntity(code) ?? match
  })
}

// HTML → plain text with the textarea's conventions: <br> is a line break, a
// block element (opening or closing) is a paragraph break, every other tag is
// dropped (its text is kept). Tags are stripped before entities are decoded, so
// an escaped `&lt;b&gt;` stays visible text rather than becoming a tag.
export function htmlToText(input: string): string {
  if (!looksLikeHtml(input)) return input
  const text = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(tagPattern(BREAK_TAGS), '\n')
    .replace(tagPattern(BLOCK_TAGS), '\n\n')
    .replace(tagPattern(CELL_TAGS), ' ')
    .replace(tagPattern(INLINE_TAGS), '')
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
//
// It only rewrites when the page would show exactly the same paragraphs from the
// cleaned text. Decoding can turn an escaped `&lt;b&gt;` into a real `<b>`, which
// the page would then read as a tag; a body like that is left as typed (the page
// still displays it correctly). This also makes cleaning a second time a no-op.
export function cleanParagraphText(body: string): string {
  if (!body || !looksLikeHtml(body)) return body
  const shown = toParagraphs(body)
  const cleaned = shown.join('\n\n')
  const shownAfter = toParagraphs(cleaned)
  const same = shownAfter.length === shown.length && shownAfter.every((p, i) => p === shown[i])
  return same ? cleaned : body
}
