import patientContent from '~/content/stories.json'
import voiceContent from '~/content/finding-my-voice.json'
import { sortByDate } from '~/utils/storyDate'

// Stories live in two separate collections that share one look, one set of
// fields and one /stories home. Each has its own content file and its own
// editor section, so adding a story to one never touches the other.
//
// Nothing here captures `content.stories` at module scope: the admin preview
// plugin patches the imported module objects in place, so every read goes
// through the content object to pick up unpublished drafts.
export interface StoryCollection {
  /** URL segment + id. Matches the editor section key. */
  key: string
  /** Where this collection's listing lives; articles hang off it. */
  base: string
  content: any
}

export const storyCollections: StoryCollection[] = [
  { key: 'stories', base: '/stories', content: patientContent },
  { key: 'finding-my-voice', base: '/stories/finding-my-voice', content: voiceContent },
]

export function getCollection(key: string): StoryCollection {
  return storyCollections.find((c) => c.key === key) ?? storyCollections[0]
}

/** The tab/breadcrumb name, taken from the editable page header so it stays in sync. */
export function collectionLabel(c: StoryCollection): string {
  return c.content?.header?.crumb || c.key
}

export function storiesIn(key: string): any[] {
  return getCollection(key).content?.stories ?? []
}

/** The type switch shown above both listings. */
export function useStoryTypes() {
  return storyCollections.map((c) => ({
    key: c.key,
    base: c.base,
    label: collectionLabel(c),
  }))
}

export function useStoryCollection(key: string) {
  const collection = getCollection(key)
  return {
    collection,
    content: collection.content,
    // Newest publish date first. The sort is stable (utils/storyDate), so
    // stories sharing a date, and undated ones after them, stay in the order the
    // editor dragged them into. It sorts a copy: edit and delete in the editor
    // address the stored array by index, and the admin preview plugin patches
    // that same array in place.
    stories: computed(() => sortByDate(collection.content?.stories ?? [])),
  }
}

export function useStories() {
  return { stories: storiesIn('stories') }
}

export function useStory(slug: string, key = 'stories') {
  return storiesIn(key).find((s: any) => s.slug === slug) ?? null
}
