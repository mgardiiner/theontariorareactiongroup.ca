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

// ---- Web addresses → links (render time only; stored text stays plain) ----

export interface TextPart {
  text: string
  href?: string
}

// A web address starts with http(s):// or www. and runs to whitespace, <>", or a
// curly quote (never part of a raw address, but often wrapped around one).
const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"“”‘’«»]+/gi

const count = (s: string, ch: string) => s.split(ch).length - 1
const OPENER: Record<string, string> = { ')': '(', ']': '[' }

// Punctuation that ends the sentence, not the address: "see https://x.ca." or
// "(https://x.ca)". A ")" or "]" stays when the address itself opened one.
function trimTrailing(url: string): string {
  for (;;) {
    const ch = url.slice(-1)
    const opener = OPENER[ch]
    if (/[.,;:!?']/.test(ch)) url = url.slice(0, -1)
    else if (opener && count(url, opener) < count(url, ch)) url = url.slice(0, -1)
    else return url
  }
}

// The link target, or null when it isn't a real web address. new URL() applies the
// browser's own rules (bad ports, invalid host characters, international hosts) and
// gives the same answer during server rendering and in the browser.
function toHref(url: string): string | null {
  const href = /^www\./i.test(url) ? `https://${url}` : url
  try {
    const { protocol, hostname } = new URL(href)
    return (protocol === 'http:' || protocol === 'https:') && hostname.includes('.') ? href : null
  } catch {
    return null
  }
}

// Splits one paragraph into text and link parts for the page to render. Joining
// every part's text gives back the paragraph exactly. Links are only ever http(s).
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const start = match.index ?? 0
    // The tail of an email address or a longer host name (a@www.x.ca, foo.www.x.ca).
    if (start > 0 && /[@.\-/]/.test(text[start - 1])) continue
    const url = trimTrailing(match[0])
    const href = toHref(url)
    if (!href) continue
    if (start > last) parts.push({ text: text.slice(last, start) })
    parts.push({ text: url, href })
    last = start + url.length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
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
