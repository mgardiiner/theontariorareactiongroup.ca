// Publish dates for stories.
//
// Stories are stored with an ISO "YYYY-MM-DD" date, written by an
// <input type="date"> in the editor, and the listing shows them newest first.
// That is a different job from utils/eventDate.ts, which has to read whatever
// an editor typed by hand ("Feb 26 12:00pm - 2:00pm") and deliberately fails
// open. Here the shape is guaranteed by the input, so the rules can be strict.
//
// Everything below works on the string. Passing an ISO date through `new Date()`
// parses it as UTC, so "2026-08-01" comes back as July 31st in Toronto and the
// month would render differently in the browser than in the prerendered HTML.

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export interface DatedStory {
  date?: string
}

/** Is this a complete ISO calendar date we can sort and label? */
export function isYmd(value: unknown): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

// Today in Toronto as "YYYY-MM-DD" — the seed for a newly added story. The
// events code already works this out in the site's timezone, so there is one
// implementation; re-exported here so date-handling imports read from one place.
export { todayYmd } from './eventDate'

/**
 * What the website shows, e.g. "March 2026". Built from the string's own parts
 * for the timezone reason above. An unset or malformed date shows nothing
 * rather than a broken label.
 */
export function storyDateLabel(date: unknown): string {
  if (!isYmd(date)) return ''
  const [year, month] = String(date).split('-')
  const name = MONTHS[Number(month) - 1]
  return name ? `${name} ${year}` : ''
}

/**
 * Newest publish date first.
 *
 * Sorting is a plain string compare, which is why the ISO shape matters. The
 * sort is stable, so stories sharing a date — and undated ones, which sit after
 * every dated story — keep the order the editor dragged them into.
 */
export function sortByDate<T extends DatedStory>(stories: T[]): T[] {
  return [...stories].sort((a, b) => {
    const left = isYmd(a?.date) ? String(a.date) : ''
    const right = isYmd(b?.date) ? String(b.date) : ''
    if (left && right) return left < right ? 1 : left > right ? -1 : 0
    if (left) return -1
    if (right) return 1
    return 0
  })
}
