import type { Edition, EditionStory } from '@/lib/personalized/ranking'
import { titleTokens } from '@/lib/personalized/ranking'

import type { CatalogCategory } from './catalog'
import { normalizeFeedUrl } from './suggestions'

// "De la Edición Panfleto" on a reader's own Portada, only when it adds something. A reader who kept the
// redacción's recommended sources already has the house edition: the band would repeat their own front.
//
// The cookie (HOUSE_LAYER_COOKIE) holds the reader's explicit choice; no cookie means "auto".

export type HouseLayerMode = 'auto' | 'off' | 'on'

export const parseHouseLayer = (value?: null | string): HouseLayerMode =>
  value === '0' ? 'off' : value === '1' ? 'on' : 'auto'

// In auto mode, a reader following at least this share of the house sources doesn't get the band.
export const AUTO_HIDE_OVERLAP = 0.8
export const BAND_STORIES = 4
const MIN_BAND_STORIES = 2

// Share of the house catalog the reader follows, 0..1. An empty catalog overlaps nothing.
export const catalogOverlap = (catalog: CatalogCategory[], subscribedUrls: string[]) => {
  const house = catalog.flatMap((category) => category.feeds.map((feed) => normalizeFeedUrl(feed.feedUrl)))
  if (house.length === 0) return 0
  const mine = new Set(subscribedUrls.map(normalizeFeedUrl))
  return house.filter((url) => mine.has(url)).length / house.length
}

const sameTitle = (a: string, b: string) => {
  const left = titleTokens(a)
  const right = titleTokens(b)
  const shared = [...right].filter((token) => left.has(token)).length
  return shared >= 3 || (shared >= 2 && Math.min(left.size, right.size) <= 4)
}

// The house stories worth showing this reader: none when the band is off or redundant, otherwise the house
// front minus anything the reader's own edition already carries. Fewer than two left is not a band.
export const houseBandStories = ({
  house,
  mode,
  overlap,
  own,
}: {
  house: Edition
  mode: HouseLayerMode
  overlap: number
  own: Edition
}): EditionStory[] => {
  if (mode === 'off') return []
  if (mode === 'auto' && overlap >= AUTO_HIDE_OVERLAP) return []
  const mine = [...own.front, ...(own.corroborated || []), ...own.sections.flatMap((section) => section.stories)]
  const urls = new Set(mine.map((story) => story.url))
  const titles = mine.map((story) => story.title)
  const fresh = house.front
    .filter((story) => !urls.has(story.url) && !titles.some((title) => sameTitle(title, story.title)))
    .slice(0, BAND_STORIES)
  return fresh.length >= MIN_BAND_STORIES ? fresh : []
}
