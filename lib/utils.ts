import React from 'react'

import { getStorage } from './storage'
import { Content } from './storage/types'
import type { RecoveryResult } from './freshness'

export type PageState = 'categories' | 'entries' | 'article' | 'opml'

export const articleClassName = (pageState: PageState): string => {
  switch (pageState) {
    case 'article':
      return 'block'
    default:
      return 'hidden md:block'
  }
}

export const entriesClassName = (pageState: PageState): string => {
  switch (pageState) {
    case 'entries':
      return 'md:block'
    case 'article':
    case 'opml':
    default:
      return 'hidden md:block'
  }
}

export const categoriesClassName = (pageState: PageState): string => {
  switch (pageState) {
    case 'article':
    case 'entries':
    case 'opml':
      return 'hidden md:block'
    default:
      return 'md:block'
  }
}

// Which way the phone's incoming pane moves. 'none' is for changes the reader
// didn't make inside the page: the first load, and the browser's own back and
// forward, where a swipe already comes with the browser's animation.
export type PaneMotion = 'forward' | 'back' | 'none'

const PANE_DEPTH: Record<PageState, number> = {
  categories: 0,
  entries: 1,
  opml: 1,
  article: 2
}

export const getPaneMotion = (from: PageState, to: PageState): PaneMotion => {
  const step = PANE_DEPTH[to] - PANE_DEPTH[from]
  return step > 0 ? 'forward' : step < 0 ? 'back' : 'none'
}

export type LocationState =
  | {
      type: 'category'
      category: string
    }
  | {
      type: 'site'
      siteKey: string
    }
  | {
      type: 'entry'
      entryKey: string
      parent: {
        type: 'category' | 'site'
        key: string
      }
    }
  | {
      type: 'opml'
    }
  | null

// Paths are built with encodeURIComponent, so each segment is decoded exactly
// once here (a name containing '%' is encoded as '%25' and survives).
const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export const parentPath = (parent: {
  type: 'category' | 'site'
  key: string
}): string =>
  `/${parent.type === 'category' ? 'categories' : 'sites'}/${encodeURIComponent(
    parent.key
  )}`

export const parseLocation = (url: string): LocationState => {
  const parts = url.split('/').map(decodeSegment)
  parts.shift()

  /**
   * Path structure
   *
   * - /opml, showing OPML editor (opml)
   * - /categories/[name], showing entries in category (categories)
   * - /sites/all, showing all entries (sites)
   * - /sites/[name], showing specific site entries (sites)
   * - /categories/[name]/entries/[entry], showing specific entry (entry)
   * - /sites/all/entries/[entry], showing specific entry (entry)
   * - /sites/[name]/entries/[entry], showing specific entry (entry)
   */
  if (parts.length === 1 && parts[0] === 'opml') {
    return { type: 'opml' }
  }

  if (![2, 4].includes(parts.length)) return null
  if (parts.length === 2) {
    if (!parts[1].trim()) return null
    switch (parts[0]) {
      case 'categories':
        return {
          type: 'category',
          category: parts[1]
        }
      case 'sites':
        return {
          type: 'site',
          siteKey: parts[1]
        }
      default:
        return null
    }
  }

  if (!parts[3].trim()) return null
  if (!['categories', 'sites'].includes(parts[0])) return null
  if (parts[2] !== 'entries') return null
  return {
    type: 'entry',
    entryKey: parts[3],
    parent: {
      type: parts[0] === 'categories' ? 'category' : 'site',
      key: parts[1]
    }
  }
}

export const getInitialPageState = (location: LocationState): PageState => {
  if (!location) return 'entries'
  switch (location.type) {
    case 'opml':
      return 'opml'
    case 'entry':
      return 'article'
    case 'category':
    case 'site':
      return 'entries'
  }
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60]
]

// "2 hours ago", "yesterday", "5 days ago": the largest whole unit, with
// numeric: 'auto' so a single day or week reads as a word.
export const formatRelativeTime = (
  timestampMs: number,
  nowMs: number = Date.now()
): string => {
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  const seconds = Math.round((nowMs - timestampMs) / 1000)
  if (seconds < 0) return formatter.format(0, 'second')
  for (const [unit, size] of RELATIVE_UNITS) {
    if (seconds >= size)
      return formatter.format(-Math.floor(seconds / size), unit)
  }
  return seconds < 10
    ? formatter.format(0, 'second')
    : formatter.format(-seconds, 'second')
}

const HOUR_S = 3600
const DAY_S = 24 * HOUR_S

// "9 Nov 2026": the article kicker's date, in the reader's own time zone
// unless one is given
export const formatShortDate = (
  timestampMs: number,
  timeZone?: string
): string =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone
  }).format(timestampMs)

const yearIn = (timestampMs: number, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone }).format(
    timestampMs
  )

// The list rows' short age: "now", "12m", "2h", "yesterday", "3d", then the
// date ("12 Oct", with the year once it is not the current one), in the
// reader's own time zone unless one is given.
export const formatShortTime = (
  timestampMs: number,
  nowMs: number = Date.now(),
  timeZone?: string
): string => {
  const seconds = Math.floor((nowMs - timestampMs) / 1000)
  if (seconds < 60) return 'now'
  if (seconds < HOUR_S) return `${Math.floor(seconds / 60)}m`
  if (seconds < DAY_S) return `${Math.floor(seconds / HOUR_S)}h`
  if (seconds < 2 * DAY_S) return 'yesterday'
  if (seconds < 7 * DAY_S) return `${Math.floor(seconds / DAY_S)}d`
  const sameYear = yearIn(timestampMs, timeZone) === yearIn(nowMs, timeZone)
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone,
    ...(sameYear ? {} : { year: 'numeric' })
  }).format(timestampMs)
}

export interface NavSelection {
  kind: 'all' | 'category' | 'site' | 'opml' | null
  // The category whose sites are shown (selected itself, or holding the site)
  expandedCategory?: string
  siteKey?: string
}

// The sidebar follows the URL so deep links and back/forward keep it in sync.
export const getNavSelection = (
  location: LocationState,
  categories: { title: string; sites: { key: string }[] }[]
): NavSelection => {
  if (!location) return { kind: null }
  if (location.type === 'opml') return { kind: 'opml' }

  const parent =
    location.type === 'entry'
      ? location.parent
      : location.type === 'category'
        ? { type: 'category' as const, key: location.category }
        : { type: 'site' as const, key: location.siteKey }

  if (parent.type === 'category') {
    return { kind: 'category', expandedCategory: parent.key }
  }
  if (parent.key === 'all') return { kind: 'all' }
  const owner = categories.find((category) =>
    category.sites.some((site) => site.key === parent.key)
  )
  return { kind: 'site', siteKey: parent.key, expandedCategory: owner?.title }
}

// Identifies the list a location shows. Entry URLs belong to the list they
// were opened from, so back/forward between lists changes the key. The prefix
// keeps a category and a site with the same key apart.
export const getListKey = (location: LocationState): string => {
  if (!location) return ''
  switch (location.type) {
    case 'category':
      return `category:${location.category}`
    case 'site':
      return `site:${location.siteKey}`
    case 'entry':
      return `${location.parent.type}:${location.parent.key}`
    default:
      return ''
  }
}

// A site's title comes from the category data, which lists every subscribed
// site even when it has no entries yet. Undefined means the site is unknown.
export const findSiteTitle = (
  categories: { sites: { key: string; title: string }[] }[],
  siteKey: string
): string | undefined =>
  categories
    .flatMap((category) => category.sites)
    .find((site) => site.key === siteKey)?.title

// The OPML editor seeds its state from the data it mounts with, so it must
// wait until the feed set is loaded.
export const shouldMountOpml = (isOpml: boolean, isLoading: boolean): boolean =>
  isOpml && !isLoading

// The article pane is the only visible pane on a phone while an article
// deep link loads, so it stays up (showing a loading state) in that case.
export const isArticlePaneHidden = (
  pageState: PageState,
  hasContent: boolean,
  entryMissing: boolean
): boolean => !hasContent && !entryMissing && pageState !== 'article'

export const getSelectedEntryKey = (location: LocationState): string =>
  location?.type === 'entry' ? location.entryKey : ''

// What the first (hydration) render may show. A statically served 404.html
// deep link is prerendered without a location, so anything derived from the
// URL must wait until mount, unless the server render knew the path too.
export const getHydrationView = (
  mounted: boolean,
  initialPath: string | undefined,
  location: LocationState,
  pageState: PageState
): { location: LocationState; pageState: PageState } => {
  if (mounted) return { location, pageState }
  const seed = initialPath ? parseLocation(initialPath) : null
  return { location: seed, pageState: getInitialPageState(seed) }
}

// Why an article could not be shown
export type EntryProblem = 'missing' | 'unreachable' | null

// What the article pane shows for the entry in the URL. Content and problems
// belong to the entry they were loaded for, so a newly selected entry shows
// the loading state rather than the previous article; a failed first load
// shares the list's error on an article URL.
export const getArticleView = (
  entryKey: string | null,
  loaded: {
    key: string | null
    content: Content | null
    problem: EntryProblem
  },
  loadFailed: boolean
): { content: Content | null; problem: EntryProblem } => {
  if (entryKey === null) return { content: null, problem: null }
  if (loadFailed) return { content: null, problem: 'unreachable' }
  if (loaded.key !== entryKey) return { content: null, problem: null }
  return { content: loaded.content, problem: loaded.problem }
}

export const locationController = async (
  locationState: LocationState,
  basePath: string,
  setContent: React.Dispatch<React.SetStateAction<Content | null>>,
  setPageState: React.Dispatch<React.SetStateAction<PageState>>,
  setEntryProblem?: (problem: EntryProblem) => void,
  isCurrent: () => boolean = () => true,
  // Re-run only because loading finished: do not pull a phone back from the
  // navigation pane the user already returned to.
  keepNav = false,
  // Asked before an entry is reported missing, since a tab left open across a
  // republish asks for entries the new build no longer has.
  recover?: () => Promise<RecoveryResult>
) => {
  if (!locationState) return null
  const showEntries = () =>
    setPageState((prev) =>
      keepNav && prev === 'categories' ? prev : 'entries'
    )

  const storage = getStorage(basePath)
  switch (locationState.type) {
    case 'opml': {
      setEntryProblem?.(null)
      setContent(null)
      setPageState('opml')
      return
    }
    case 'category': {
      setEntryProblem?.(null)
      setContent(null)
      showEntries()
      return
    }
    case 'site': {
      setEntryProblem?.(null)
      setContent(null)
      showEntries()
      return
    }
    case 'entry': {
      const { entryKey } = locationState
      let content: Content | null | undefined
      try {
        content = await storage.getContent(entryKey)
      } catch {
        content = null
      }
      // The user may have left this entry while it loaded
      if (!isCurrent()) return
      if (!content) {
        const recovery = recover ? await recover() : 'current'
        // A reload for a new build loads this entry again
        if (!isCurrent() || recovery === 'reloaded') return
        setContent(null)
        setEntryProblem?.(
          recovery === 'unreachable' ? 'unreachable' : 'missing'
        )
        setPageState('article')
        return
      }
      setEntryProblem?.(null)
      setContent(content)
      setPageState('article')
      return
    }
  }
}
