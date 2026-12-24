import { Content, Storage } from './types'

// The open article, its neighbours, and a few steps back
const MAX_CONTENTS = 8

// Keeps the last few articles a storage loaded, so one that was loaded early
// opens at once and one still loading is not asked for twice. A failed or
// missing article is forgotten, so asking again tries again. Each build has
// its own storage, so nothing outlives a republish.
export const withContentCache = <T extends Storage>(
  storage: T,
  max = MAX_CONTENTS
): T => {
  const load = storage.getContent.bind(storage) as Storage['getContent']
  const contents = new Map<string, Promise<Content>>()

  storage.getContent = (key) => {
    const cached = contents.get(key)
    const content = cached ?? load(key)
    // Re-inserted on every read, so the oldest key is the least recently used
    contents.delete(key)
    contents.set(key, content)
    if (cached) return cached

    if (contents.size > max) contents.delete(contents.keys().next().value!)
    const forget = () => {
      if (contents.get(key) === content) contents.delete(key)
    }
    content.then((value) => {
      if (!value) forget()
    }, forget)
    return content
  }
  return storage
}

// Loads the article after and the article before the open one, once the open
// one is there: one at a time, so they never compete with it. This only warms
// the cache, so a failure is left for the reader's own request to report, and
// one neighbour's failure doesn't cost the other.
export const loadNeighbours = async (
  storage: Storage,
  entries: { key: string }[],
  openKey: string,
  isCurrent: () => boolean
): Promise<void> => {
  const index = entries.findIndex((entry) => entry.key === openKey)
  if (index < 0) return
  try {
    await storage.getContent(openKey)
  } catch {
    return
  }
  for (const neighbour of [entries[index + 1], entries[index - 1]]) {
    if (!isCurrent()) return
    if (neighbour) await storage.getContent(neighbour.key).catch(() => {})
  }
}
