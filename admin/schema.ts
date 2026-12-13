// Declarative description of every editable content file. The generic editor
// (pages/admin/[section].vue + components/AdminField.vue) renders forms from this —
// adding a new editable field is a change here, not new UI code.

export type FieldType =
  | 'text'
  | 'textarea'
  | 'html' // prose that may contain inline markup (<em>, <strong>, <a>); rendered with v-html on the site
  | 'url' // a link; renders like text with link-friendly hints
  | 'date' // calendar picker, stored as ISO "YYYY-MM-DD" so it can be sorted
  | 'number'
  | 'boolean'
  | 'select'
  | 'image'
  | 'object'
  | 'list'
  | 'heading' // not a data field — renders a divider/subheading in the form

/** A dropdown choice: either a plain string (label = value) or a friendly label mapped to a stored value. */
export type SelectOption = string | { label: string; value: string }

export interface Field {
  key: string
  label: string
  type: FieldType
  help?: string
  advanced?: boolean // tucked into a collapsed "Advanced" block at the bottom of the form
  helper?: 'zoom-link' // renders a fold-out how-to component under the field
  options?: SelectOption[] // for 'select' (static choices)
  optionsFrom?: string // for 'select': key of a sibling/root string-list whose values become the choices (e.g. 'filters')
  fields?: Field[] // for 'object' and 'list' (the per-item fields, when items are objects)
  itemType?: 'text' | 'textarea' // for 'list' of plain strings (no per-item fields)
  // For a 'textarea' the site shows as paragraphs (utils/paragraphs): HTML pasted into it
  // is converted to blank-line paragraphs when the field loses focus.
  paragraphs?: boolean
  itemLabelKey?: string // for 'list' of objects: which sub-field to show as each row's title
  addLabel?: string // for 'list'
  // For a 'list' the SITE sorts for itself: replaces the editor's default
  // "drag to set the order" note, which would otherwise promise too much.
  orderNote?: string
  // The live page shows it with no fallback, so it can't be published empty (see missingRequired).
  // On a 'list': it needs at least one item.
  required?: boolean
}

export interface Section {
  key: string // URL segment + id
  label: string
  file: string // path in the repo, e.g. content/challenges.json
  description?: string
  path?: string // the live page this section renders (for a "View this page" link), e.g. '/stories'
  fields: Field[]
}

// ---- defaults / normalization so the editor can assume the full shape exists ----
function optionValue(o: SelectOption): string {
  return typeof o === 'string' ? o : o.value
}

function defaultFor(f: Field): unknown {
  switch (f.type) {
    case 'boolean':
      return false
    case 'number':
      return 0
    case 'select':
      return f.options?.length ? optionValue(f.options[0]) : ''
    case 'object':
      return blankFromFields(f.fields || [])
    case 'list':
      return []
    default:
      return ''
  }
}

export function blankFromFields(fields: Field[]): Record<string, unknown> {
  const o: Record<string, unknown> = {}
  for (const f of fields) {
    if (f.type === 'heading') continue // display-only, no data
    o[f.key] = defaultFor(f)
  }
  return o
}

/** Ensure every schema-declared key exists (non-destructive: unknown keys are preserved). */
export function normalize(data: unknown, fields: Field[]): Record<string, any> {
  const out: Record<string, any> =
    data && typeof data === 'object' ? (data as Record<string, any>) : {}
  for (const f of fields) {
    if (f.type === 'heading') continue // display-only, no data
    if (f.type === 'object') {
      out[f.key] = normalize(out[f.key], f.fields || [])
    } else if (f.type === 'list') {
      if (!Array.isArray(out[f.key])) out[f.key] = []
      // Only normalize object-item lists; leave lists of plain strings as-is.
      if (f.fields && f.fields.length) {
        out[f.key] = out[f.key].map((it: unknown) => normalize(it, f.fields || []))
      }
    } else if (out[f.key] === undefined) {
      out[f.key] = defaultFor(f)
    }
  }
  return out
}

// ---- required fields: what can't go live empty ----

/**
 * Rich text as the page shows it: tags gone, character codes decoded once by the browser's own HTML
 * rules (so `&#160;` is a space but `&#38;nbsp;` is the visible text "&nbsp;"). The editor always
 * runs in a browser; outside one (the content check script) it falls back to stripping tags and
 * decoding numeric codes and `&nbsp;` in a single pass.
 */
function renderedText(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
  }
  return html.replace(/<[^>]*>/g, '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|(nbsp));/gi, (m, hex, dec) => {
    const n = hex ? parseInt(hex, 16) : dec ? Number(dec) : 0xa0
    return n <= 0x10ffff ? String.fromCodePoint(n) : m
  })
}

// Characters that take no space on screen (zero-width spaces and joiners, word joiner, soft hyphen,
// direction marks, byte-order mark…). Pasted text often carries them, and a field holding only these
// looks empty. String.trim already treats the Unicode spaces as whitespace.
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu
/** Plain text with nothing a reader would see: empty, spaces, or only invisible characters. */
export const isBlankText = (text: string) => !text.replace(INVISIBLE, '').trim()
const visibleText = (html: string) => renderedText(html).replace(INVISIBLE, '')

/**
 * True when a required field has nothing in it. A list needs at least one item. In a list of plain
 * words (the contact form's dropdown choices) every entry must be filled too: a blank one would be
 * an empty choice on the site, and "+ Add" starts each entry blank.
 */
export function isBlank(field: Field, value: unknown): boolean {
  if (field.type === 'list') {
    return !Array.isArray(value) || !value.length || value.some((v) => typeof v === 'string' && isBlankText(v))
  }
  if (value == null) return true
  if (typeof value === 'number') return Number.isNaN(value)
  if (typeof value !== 'string') return false
  return isBlankText(field.type === 'html' ? renderedText(value) : value)
}

export interface Missing {
  path: string // where in the file, e.g. "upcoming.2.date"
  where: string[] // how the editor labels it, e.g. ["Upcoming events", "Caregiver Circle", "Date"]
}

/** Every required field left blank in `data`, list items and nested groups included. */
export function missingRequired(data: any, fields: Field[], where: string[] = [], path = ''): Missing[] {
  const out: Missing[] = []
  for (const f of fields) {
    if (f.type === 'heading') continue
    const value = data?.[f.key]
    const at = path ? `${path}.${f.key}` : f.key
    if (f.required && isBlank(f, value)) out.push({ path: at, where: [...where, f.label] })
    if (f.type === 'object') {
      out.push(...missingRequired(value, f.fields || [], [...where, f.label], at))
    } else if (f.type === 'list' && f.fields?.length && Array.isArray(value)) {
      value.forEach((item, i) => {
        const title = f.itemLabelKey ? visibleText(String(item?.[f.itemLabelKey] ?? '')).trim() : ''
        out.push(...missingRequired(item, f.fields || [], [...where, f.label, title || `Item ${i + 1}`], `${at}.${i}`))
      })
    }
  }
  return out
}

/** Blank required fields in these content files ({ file: data }), by the section that edits them. */
export function missingInFiles(files: Record<string, any>): { section: Section; missing: Missing[] }[] {
  const out: { section: Section; missing: Missing[] }[] = []
  for (const [file, data] of Object.entries(files)) {
    for (const section of sections.filter((s) => s.file === file)) {
      const missing = missingRequired(data, section.fields)
      if (missing.length) out.push({ section, missing })
    }
  }
  return out
}

const seoField: Field = {
  key: 'seo',
  label: 'Search / social (SEO)',
  type: 'object',
  advanced: true,
  help: 'What Google and social previews show for this page. The page itself looks the same either way.',
  fields: [
    { key: 'title', label: 'Browser tab title', type: 'text', required: true },
    { key: 'description', label: 'Search-result description', type: 'textarea' },
  ],
}

// Small helper: a call-to-action / link object with a label and href, used all over the site.
function ctaField(key: string, label: string): Field {
  return {
    key,
    label,
    type: 'object',
    fields: [
      { key: 'label', label: 'Button label', type: 'text', required: true },
      { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
    ],
  }
}

/**
 * Where "Choose what shows" keeps each photo's focus point (see composables/usePhotoFocus.ts). A
 * content file with no section of its own: its changes are made from the photo fields.
 */
export const FOCUS_FILE = 'content/focus.json'

/**
 * Every story collection — Patient stories, Finding My Voice — is the same page
 * built from the same fields, so they share one builder. Add a collection here
 * and in composables/useStories.ts and it gets a listing, articles, an editor
 * section and an /admin/<key> route with no new form code.
 */
/**
 * Slugs no story may use. Each collection listing under /stories is a static
 * route, and Nuxt matches a static segment before /stories/[slug], so a story
 * slugged "finding-my-voice" would open the listing instead of its article.
 * Derived from the sections themselves, so a third collection reserves itself.
 */
export function reservedStorySlugs(): string[] {
  return sections
    .map((s) => /^\/stories\/([a-z0-9-]+)$/.exec(s.path || '')?.[1])
    .filter((s): s is string => !!s)
}

function storiesSection(opts: {
  key: string
  label: string
  file: string
  path: string
  description: string
}): Section {
  return {
    key: opts.key,
    label: opts.label,
    file: opts.file,
    description: opts.description,
    path: opts.path,
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          {
            key: 'crumb',
            label: 'Section name',
            type: 'text',
            required: true,
            help: 'Shown on the tab that switches between story types, and in the breadcrumb.',
          },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'showFilters',
        label: 'Show the filter buttons',
        type: 'boolean',
        help: 'Turn this off to hide the filter pills on this page. The buttons below are kept, so you can turn them back on later.',
      },
      {
        key: 'filters',
        label: 'Filter buttons',
        type: 'list',
        itemType: 'text',
        addLabel: 'Add a filter',
        help: 'The first one is the "show everything" button. Each story picks one of these as its "Filter category".',
      },
      {
        key: 'emptyMessage',
        label: 'Message when there are no stories yet',
        type: 'textarea',
        advanced: true,
      },
      {
        key: 'shareCta',
        label: '"Share your story" band',
        type: 'object',
        fields: [
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'body', label: 'Body text', type: 'textarea' },
          ctaField('cta', 'Button'),
        ],
      },
      {
        key: 'stories',
        label: 'Stories',
        type: 'list',
        itemLabelKey: 'authorName',
        addLabel: 'Add a story',
        orderNote:
          'Stories are shown newest publish date first. Dragging ⠿ or using ↑ ↓ sets the order of stories that share a date.',
        fields: [
          { key: 'title', label: 'Headline', type: 'textarea', required: true },
          { key: 'quote', label: 'Pull quote', type: 'textarea' },
          { key: 'initials', label: 'Author initials', type: 'text' },
          { key: 'authorName', label: 'Author name', type: 'text' },
          { key: 'authorRole', label: 'Author role', type: 'text' },
          { key: 'readTime', label: 'Read time (e.g. 9 min read)', type: 'text' },
          {
            key: 'date',
            label: 'Publish date',
            type: 'date',
            help: 'Sets where the story sits in the list — newest first — and shows on the card as the month and year. Leave it blank and the story sits after every dated one.',
          },
          {
            key: 'body',
            label: 'Story body',
            type: 'textarea',
            help: 'Leave a blank line between paragraphs.',
            paragraphs: true,
          },
          {
            key: 'image',
            label: 'Photo',
            type: 'image',
            help: 'Upload a photo, or leave blank to use a colour.',
          },
          { key: '_settings', label: 'Settings', type: 'heading' },
          {
            key: 'slug',
            required: true,
            label: 'URL slug',
            type: 'text',
            help: `Used in the page address, e.g. ${opts.path}/pearl-cooley. Must be unique, and can't be a section address such as "finding-my-voice".`,
          },
          {
            key: 'category',
            label: 'Category',
            type: 'text',
            help: 'The label shown on the story card (e.g. Caregiver).',
          },
          {
            key: 'filterKey',
            label: 'Filter category',
            type: 'select',
            optionsFrom: 'filters',
            help: 'Controls which filter tab this story appears under.',
          },
          {
            key: 'imgClass',
            label: 'Card image colour',
            type: 'select',
            help: 'The gradient shown on the story card image.',
            options: [
              { label: 'Indigo', value: 's1' },
              { label: 'Dark blue', value: 's2' },
              { label: 'Amber', value: 's3' },
              { label: 'Blue-violet', value: 's4' },
              { label: 'Gold', value: 's5' },
              { label: 'Dark indigo', value: 's6' },
            ],
          },
          { key: 'imgLabel', label: 'Image caption', type: 'text' },
          { key: '_advanced', label: 'Advanced', type: 'heading' },
          {
            key: 'imgGradient',
            label: 'Image gradient (CSS)',
            type: 'text',
            help: '(optional) overrides the article-header colour — leave as-is if unsure.',
          },
          { key: 'id', label: 'ID (unique number)', type: 'number' },
        ],
      },
    ],
  }
}

export const sections: Section[] = [
  {
    key: 'site',
    label: 'Site-wide (nav & footer)',
    file: 'content/site.json',
    description: 'The top navigation, the header button, and everything in the footer — shown on every page.',
    path: '/',
    fields: [
      {
        key: 'nav',
        label: 'Top navigation links',
        type: 'list',
        itemLabelKey: 'label',
        addLabel: 'Add a nav link',
        fields: [
          { key: 'label', label: 'Link text', type: 'text', required: true },
          { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
        ],
      },
      ctaField('cta', 'Header button'),
      {
        key: 'footer',
        label: 'Footer',
        type: 'object',
        fields: [
          { key: 'brandName', label: 'Organization name', type: 'text' },
          { key: 'tagline', label: 'Tagline', type: 'textarea' },
          {
            key: 'explore',
            label: '"Explore" column',
            type: 'object',
            fields: [
              { key: 'heading', label: 'Column heading', type: 'text' },
              {
                key: 'links',
                label: 'Links',
                type: 'list',
                itemLabelKey: 'label',
                addLabel: 'Add a link',
                fields: [
                  { key: 'label', label: 'Link text', type: 'text', required: true },
                  { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
                ],
              },
            ],
          },
          {
            key: 'getInvolved',
            label: '"Get involved" column',
            type: 'object',
            fields: [
              { key: 'heading', label: 'Column heading', type: 'text' },
              {
                key: 'links',
                label: 'Links',
                type: 'list',
                itemLabelKey: 'label',
                addLabel: 'Add a link',
                fields: [
                  { key: 'label', label: 'Link text', type: 'text', required: true },
                  { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
                ],
              },
            ],
          },
          {
            key: 'contact',
            label: '"Contact" column',
            type: 'object',
            fields: [
              { key: 'heading', label: 'Column heading', type: 'text' },
              { key: 'email', label: 'Contact email', type: 'text', required: true },
              { key: 'location', label: 'Location', type: 'text' },
            ],
          },
          {
            key: 'socials',
            label: 'Social media links',
            type: 'list',
            itemLabelKey: 'label',
            addLabel: 'Add a social link',
            help: 'Shown as icons under the Contact column. Name it Facebook, Instagram, or LinkedIn to get the matching icon; any other name shows as text.',
            fields: [
              { key: 'label', label: 'Network name', type: 'text' },
              { key: 'href', label: 'Profile or group URL', type: 'text' },
            ],
          },
          { key: 'copyright', label: 'Copyright line', type: 'text' },
          { key: 'credit', label: 'Credit line', type: 'text' },
        ],
      },
    ],
  },
  {
    key: 'home',
    label: 'Home page',
    file: 'content/home.json',
    description:
      'The landing page: hero, stats, marquee, mission, the section overview, the featured event, and the contact + newsletter bands.',
    path: '/',
    fields: [
      seoField,
      {
        key: 'hero',
        label: 'Hero',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow (small label above the title)', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Headline',
            type: 'html',
            help: 'Wrap words in <em>…</em> to give them the italic accent style.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
          ctaField('primaryCta', 'Primary button'),
          ctaField('secondaryCta', 'Secondary button'),
        ],
      },
      {
        key: 'stats',
        label: 'Hero stats',
        type: 'list',
        itemLabelKey: 'num',
        addLabel: 'Add a stat',
        fields: [
          { key: 'num', label: 'Big number (e.g. 2.8M)', type: 'text', required: true },
          { key: 'label', label: 'Description', type: 'textarea' },
        ],
      },
      {
        key: 'marquee',
        label: 'Scrolling marquee terms',
        type: 'list',
        itemType: 'text',
        addLabel: 'Add a term',
      },
      {
        key: 'mission',
        label: 'Mission band',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
          ctaField('cta', 'Button'),
          {
            key: 'text',
            label: 'Mission statement',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
        ],
      },
      {
        key: 'overviewHead',
        label: 'Overview section heading',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'sub', label: 'Subheading', type: 'textarea' },
        ],
      },
      {
        key: 'overview',
        label: 'Section overview cards',
        type: 'list',
        itemLabelKey: 'tag',
        addLabel: 'Add a card',
        fields: [
          { key: 'tag', label: 'Category tag', type: 'text' },
          { key: 'title', label: 'Title', type: 'text', required: true },
          { key: 'desc', label: 'Description', type: 'textarea' },
          {
            key: 'countLabel',
            label: 'Count label',
            type: 'text',
            help: 'The number itself is counted automatically from what\'s on the site (e.g. 8 stories).',
          },
          { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
          {
            key: 'image',
            label: 'Card image',
            type: 'image',
            help: 'Upload an image, or leave blank to use the colour below.',
          },
          { key: '_settings', label: 'Settings', type: 'heading' },
          { key: 'visualTag', label: 'Image tag label', type: 'text' },
          { key: 'idx', label: 'Index number (e.g. 01)', type: 'text' },
          {
            key: 'imgClass',
            label: 'Card image colour',
            type: 'select',
            help: 'The gradient shown on the card image.',
            options: [
              { label: 'Default (indigo)', value: '' },
              { label: 'Deep blue', value: 'ov-img-2' },
              { label: 'Dark indigo', value: 'ov-img-3' },
              { label: 'Violet', value: 'ov-img-4' },
              { label: 'Gold', value: 'ov-img-5' },
              { label: 'Yellow-gold', value: 'ov-img-6' },
            ],
          },
        ],
      },
      {
        key: 'featuredEvent',
        label: 'Featured event band',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
          { key: 'meta', label: 'Description', type: 'textarea' },
          ctaField('primaryCta', 'Primary button'),
          ctaField('secondaryCta', 'Secondary button'),
          { key: 'savedateLabel', label: '"Save the date" label', type: 'text' },
          { key: 'monthLabel', label: 'Month label', type: 'text' },
          { key: 'locationLabel', label: 'Location label', type: 'text' },
        ],
      },
      {
        key: 'contactBand',
        label: 'Contact band',
        type: 'object',
        fields: [
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
          { key: 'email', label: 'Contact email', type: 'text', required: true },
        ],
      },
      {
        key: 'newsletter',
        label: 'Newsletter signup',
        type: 'object',
        fields: [
          { key: 'heading', label: 'Heading', type: 'text', required: true },
          { key: 'body', label: 'Body text', type: 'textarea' },
          { key: 'placeholder', label: 'Email field placeholder', type: 'text' },
          { key: 'submitLabel', label: 'Subscribe button label', type: 'text' },
        ],
      },
    ],
  },
  {
    key: 'about',
    label: 'About us',
    file: 'content/about.json',
    description: 'The About us page: the header, the content sections, and the closing call-to-action band.',
    path: '/about',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'blocks',
        label: 'Content sections',
        type: 'list',
        itemLabelKey: 'eyebrow',
        addLabel: 'Add a section',
        fields: [
          { key: 'eyebrow', label: 'Small label above the heading', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Heading',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          {
            key: 'body',
            label: 'Body text',
            type: 'textarea',
            help: 'Leave a blank line between paragraphs.',
            paragraphs: true,
          },
        ],
      },
      {
        key: 'ctaBand',
        label: 'Call-to-action band',
        type: 'object',
        fields: [
          {
            key: 'heading',
            required: true,
            label: 'Heading',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'body', label: 'Body text', type: 'textarea' },
          {
            key: 'actions',
            label: 'Buttons',
            type: 'list',
            itemLabelKey: 'label',
            addLabel: 'Add a button',
            fields: [
              { key: 'label', label: 'Button label', type: 'text', required: true },
              { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
              { key: 'style', label: 'Style', type: 'select', options: ['dark', 'outline-ink'] },
              { key: 'arrow', label: 'Show arrow →', type: 'boolean' },
            ],
          },
        ],
      },
    ],
  },
  storiesSection({
    key: 'stories',
    label: 'Patient stories',
    file: 'content/stories.json',
    path: '/stories',
    description:
      'The Patient Stories listing, the individual story articles, and the "share your story" call-to-action.',
  }),
  storiesSection({
    key: 'finding-my-voice',
    label: 'Finding My Voice',
    file: 'content/finding-my-voice.json',
    path: '/stories/finding-my-voice',
    description:
      'A second, separate set of stories that sits alongside Patient Stories under /stories \u2014 same fields, its own listing and articles.',
  }),
  {
    key: 'events',
    label: 'Events',
    file: 'content/events.json',
    description: 'Upcoming and past events, plus the registration form labels and options.',
    path: '/events',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      { key: 'upcomingLabel', label: '"Upcoming events" label', type: 'text' },
      {
        key: 'upcoming',
        label: 'Upcoming events',
        type: 'list',
        itemLabelKey: 'title',
        addLabel: 'Add an event',
        fields: [
          { key: 'title', label: 'Title', type: 'text', required: true },
          { key: 'desc', label: 'Short description', type: 'textarea' },
          {
            key: 'image',
            label: 'Photo',
            type: 'image',
            help: 'Optional — shows as a thumbnail beside the event.',
          },
          { key: 'time', label: 'Time (e.g. 7:00–8:30 PM ET)', type: 'text' },
          { key: 'tag', label: 'Format', type: 'select', options: ['ZOOM', 'IRL'] },
          {
            key: 'date',
            required: true,
            label: 'Date (e.g. May 21, 2026)',
            type: 'text',
            help: 'The calendar badge on the site is worked out from this automatically.',
          },
          {
            key: 'registerUrl',
            label: 'Registration link',
            type: 'url',
            help: 'Paste the Zoom registration link once the host shares it.',
            helper: 'zoom-link',
          },
          { key: 'featured', label: 'Feature on the home page', type: 'boolean' },
        ],
      },
      {
        key: 'pastHead',
        label: 'Past events heading',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'sub', label: 'Subheading', type: 'textarea' },
        ],
      },
      {
        key: 'past',
        label: 'Past events',
        type: 'list',
        itemLabelKey: 'title',
        addLabel: 'Add a past event',
        help: 'Give a past event a web address to publish a write-up page for it. Leave it blank and the card just shows the date and title, with no link.',
        fields: [
          { key: 'date', label: 'Date (e.g. Mar 18, 2026)', type: 'text', required: true },
          { key: 'title', label: 'Title', type: 'text', required: true },
          { key: 'location', label: 'Where it happened', type: 'text' },
          {
            key: 'slug',
            label: 'Web address for the write-up',
            type: 'text',
            help: 'Lowercase words joined by hyphens, e.g. voices-for-rare-advocacy-breakfast — the page becomes /events/voices-for-rare-advocacy-breakfast. Leave blank for no write-up page.',
          },
          {
            key: 'linkLabel',
            label: 'Link text on the card',
            type: 'text',
            help: 'Defaults to "Read article".',
          },
          { key: 'image', label: 'Main photo', type: 'image' },
          {
            key: 'body',
            label: 'Write-up',
            type: 'textarea',
            help: 'Leave a blank line between paragraphs.',
            paragraphs: true,
          },
          {
            key: 'photos',
            label: 'Photo gallery',
            type: 'list',
            itemLabelKey: 'caption',
            addLabel: 'Add a photo',
            fields: [
              { key: 'src', label: 'Photo', type: 'image' },
              { key: 'caption', label: 'Caption (optional)', type: 'text' },
            ],
          },
        ],
      },
      {
        key: 'registration',
        label: 'Registration card',
        type: 'object',
        fields: [
          { key: 'eyebrowPrefix', label: 'Eyebrow prefix', type: 'text' },
          { key: 'zoomLabel', label: 'Zoom event label', type: 'text' },
          { key: 'inPersonLabel', label: 'In-person event label', type: 'text' },
          {
            key: 'buttonLabel',
            label: 'Register button label',
            type: 'text',
            help: 'Shown when the event has a registration link.',
          },
          {
            key: 'buttonNote',
            label: 'Note under the button',
            type: 'textarea',
            help: 'e.g. "You\'ll get your join link and a reminder by email."',
          },
          {
            key: 'comingSoon',
            label: 'No link yet',
            type: 'object',
            help: 'Shown in place of the button until a registration link is added to the event.',
            fields: [
              { key: 'title', label: 'Title', type: 'text', required: true },
              { key: 'body', label: 'Body text', type: 'textarea' },
            ],
          },
          {
            key: 'ended',
            label: 'Event has finished',
            type: 'object',
            help: 'Shown in place of the button once the event date has passed. The link is hidden automatically — you don\'t have to remove it by hand.',
            fields: [
              { key: 'title', label: 'Title', type: 'text' },
              { key: 'body', label: 'Body text', type: 'textarea' },
            ],
          },
        ],
      },
    ],
  },
  {
    key: 'challenges',
    label: 'Challenges',
    file: 'content/challenges.json',
    description: 'The numbered challenges list, the pull quote, and the call-to-action band.',
    path: '/challenges',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> to give them the italic accent style.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'challenges',
        label: 'Challenges',
        type: 'list',
        itemLabelKey: 'title',
        addLabel: 'Add a challenge',
        fields: [
          { key: 'num', label: 'Number (e.g. 01)', type: 'text', required: true },
          { key: 'title', label: 'Title', type: 'text', required: true },
          { key: 'desc', label: 'Description', type: 'textarea' },
          { key: 'stat', label: 'Big stat (e.g. 5.6 yrs)', type: 'text' },
          { key: 'statLabel', label: 'Stat label', type: 'text' },
        ],
      },
      {
        key: 'quote',
        label: 'Pull quote',
        type: 'object',
        fields: [
          {
            key: 'text',
            required: true,
            label: 'Quote',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'attribution', label: 'Attribution', type: 'text' },
        ],
      },
      {
        key: 'ctaBand',
        label: 'Call-to-action band',
        type: 'object',
        fields: [
          { key: 'heading', label: 'Heading', type: 'html', required: true },
          { key: 'body', label: 'Body text', type: 'textarea' },
          {
            key: 'actions',
            label: 'Buttons',
            type: 'list',
            itemLabelKey: 'label',
            addLabel: 'Add a button',
            fields: [
              { key: 'label', label: 'Button label', type: 'text', required: true },
              { key: 'href', label: 'Link (a /path or full URL)', type: 'text', required: true },
              { key: 'style', label: 'Style', type: 'select', options: ['dark', 'outline-ink'] },
              { key: 'arrow', label: 'Show arrow →', type: 'boolean' },
            ],
          },
        ],
      },
    ],
  },
  {
    key: 'advocacy',
    label: 'Advocacy',
    file: 'content/advocacy.json',
    description: 'The advocacy goals, the progress tracker, and the closing call-to-action band.',
    path: '/advocacy',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'goals',
        label: 'Advocacy goals',
        type: 'list',
        itemLabelKey: 'title',
        addLabel: 'Add a goal',
        fields: [
          { key: 'num', label: 'Number (e.g. 01)', type: 'text', required: true },
          { key: 'title', label: 'Title', type: 'text', required: true },
          { key: 'desc', label: 'Description', type: 'textarea' },
        ],
      },
      {
        key: 'progressHead',
        label: 'Progress tracker heading',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'sub', label: 'Subheading', type: 'textarea' },
        ],
      },
      {
        key: 'ctaBand',
        label: 'Call-to-action band',
        type: 'object',
        fields: [
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Body text', type: 'textarea' },
          ctaField('primaryCta', 'Primary button'),
          ctaField('secondaryCta', 'Secondary button'),
        ],
      },
    ],
  },
  {
    key: 'media',
    label: 'Media',
    file: 'content/media.json',
    description: 'The Media page: news articles, interviews and podcast appearances covering our work.',
    path: '/media',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>\u2026</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'coverage',
        label: 'Media coverage',
        type: 'list',
        itemLabelKey: 'title',
        addLabel: 'Add a media item',
        help: 'Each item links out to the article, segment or episode. Leave the link blank and it still appears, just not clickable.',
        fields: [
          { key: 'title', label: 'Headline', type: 'text', required: true },
          {
            key: 'outlet',
            label: 'Publication / show',
            type: 'text',
            help: 'e.g. BradfordToday, Patient Worthy, Your Morning.',
          },
          {
            key: 'type',
            label: 'Kind of coverage',
            type: 'select',
            options: ['Article', 'TV', 'Radio', 'Podcast', 'Video'],
          },
          { key: 'url', label: 'Link', type: 'url' },
        ],
      },
    ],
  },
  {
    key: 'partners',
    label: 'Partners',
    file: 'content/partners.json',
    description: 'The affiliated-organization groups and their partners, plus the "become a partner" band.',
    path: '/partners',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'partnerGroups',
        label: 'Partner groups',
        type: 'list',
        itemLabelKey: 'label',
        addLabel: 'Add a group',
        fields: [
          { key: 'label', label: 'Group heading', type: 'text', required: true },
          {
            key: 'partners',
            label: 'Partners',
            type: 'list',
            itemLabelKey: 'name',
            addLabel: 'Add a partner',
            fields: [
              { key: 'abbr', label: 'Abbreviation / logo text', type: 'text', required: true },
              { key: 'region', label: 'Region', type: 'text' },
              { key: 'name', label: 'Organization name', type: 'text', required: true },
              { key: 'focus', label: 'Focus / description', type: 'textarea' },
              { key: 'url', label: 'Website link', type: 'url' },
            ],
          },
        ],
      },
      {
        key: 'becomePartner',
        label: '"Become a partner" band',
        type: 'object',
        fields: [
          {
            key: 'title',
            required: true,
            label: 'Title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'body', label: 'Body text', type: 'textarea' },
          ctaField('cta', 'Button'),
        ],
      },
    ],
  },
  {
    key: 'contact',
    label: 'Contact',
    file: 'content/contact.json',
    description:
      'The contact form (labels, dropdown options, success message), the newsletter band, and the form-service key.',
    path: '/contact',
    fields: [
      seoField,
      {
        key: 'header',
        label: 'Page header',
        type: 'object',
        fields: [
          { key: 'crumb', label: 'Breadcrumb label', type: 'text' },
          {
            key: 'title',
            required: true,
            label: 'Page title',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'lede', label: 'Intro paragraph', type: 'textarea' },
        ],
      },
      {
        key: 'form',
        label: 'Contact form',
        type: 'object',
        fields: [
          { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
          { key: 'title', label: 'Form title', type: 'text', required: true },
          { key: 'sub', label: 'Subtitle', type: 'textarea' },
          { key: 'emailPlaceholder', label: 'Email field placeholder', type: 'text' },
          { key: 'rolePlaceholder', label: 'Role dropdown placeholder', type: 'text' },
          {
            key: 'roleOptions',
            required: true,
            label: 'Role options',
            type: 'list',
            itemType: 'text',
            addLabel: 'Add a role',
          },
          { key: 'topicPlaceholder', label: 'Topic dropdown placeholder', type: 'text' },
          {
            key: 'topicOptions',
            required: true,
            label: 'Topic options',
            type: 'list',
            itemType: 'text',
            addLabel: 'Add a topic',
          },
          { key: 'messagePlaceholder', label: 'Message field placeholder', type: 'text' },
          { key: 'submit', label: 'Submit button label', type: 'text' },
          { key: 'sending', label: 'Sending button label', type: 'text' },
          {
            key: 'success',
            label: 'Success message',
            type: 'object',
            fields: [
              { key: 'title', label: 'Title', type: 'text' },
              { key: 'body', label: 'Body text', type: 'textarea' },
            ],
          },
        ],
      },
      {
        key: 'newsletter',
        label: 'Newsletter band',
        type: 'object',
        fields: [
          {
            key: 'heading',
            required: true,
            label: 'Heading',
            type: 'html',
            help: 'Wrap words in <em>…</em> for the italic accent.',
          },
          { key: 'body', label: 'Body text', type: 'textarea' },
          { key: 'placeholder', label: 'Email field placeholder', type: 'text' },
          { key: 'submitLabel', label: 'Subscribe button label', type: 'text' },
        ],
      },
      {
        key: 'web3formsKey',
        label: 'Web3Forms access key',
        type: 'text',
        advanced: true,
        help: 'Connects the contact form to the service that delivers messages. Editing it wrong will stop submissions from arriving — only change it if you regenerate the key.',
      },
    ],
  },
]

export function getSection(key: string): Section | undefined {
  return sections.find((s) => s.key === key)
}
