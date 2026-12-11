// Prerendered at build time (see nitro.prerender.routes in nuxt.config.ts),
// so GitHub Pages serves it as a static file.
import stories from '../../content/stories.json'
import voices from '../../content/finding-my-voice.json'
import events from '../../content/events.json'

const SITE = 'https://ontariorare.ca'

const staticPaths = [
  '/',
  '/about',
  '/advocacy',
  '/challenges',
  '/stories',
  '/stories/finding-my-voice',
  '/events',
  '/media',
  '/partners',
  '/contact',
]

export default defineEventHandler((event) => {
  const slugsUnder = (base: string, list: { slug?: string }[]) =>
    (list ?? [])
      .map((s) => s.slug)
      .filter(Boolean)
      .map((slug) => `${base}/${slug}`)

  const storyPaths = [
    ...slugsUnder('/stories', stories.stories),
    ...slugsUnder('/stories/finding-my-voice', voices.stories),
  ]

  const eventPaths = [...(events.upcoming ?? []), ...(events.past ?? [])]
    .map((e: { slug?: string }) => e.slug)
    .filter(Boolean)
    .map((slug: string) => `/events/${slug}`)

  const urls = [...staticPaths, ...storyPaths, ...eventPaths]
    .map((path) => `  <url><loc>${SITE}${path}</loc></url>`)
    .join('\n')

  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
})
