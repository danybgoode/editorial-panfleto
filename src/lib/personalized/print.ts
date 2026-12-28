import type { Edition, EditionStory } from './ranking'
import type { ReaderArticle } from './reader'

// The reader's edition as one document, for a device that prints it and reads offline (the Kindle plugin). Same
// ranking and same lists as /tu-edicion; the difference is that every story arrives with its text, and stories
// the reader has already finished stay out.

export const PRINT_DEFAULT = 30
export const PRINT_MAX = 80
const BATCH = 8
// Trips to publishers stop starting after this; the remaining stories come with the text Miniflux already has.
const FULL_TEXT_BUDGET_MS = 30_000
const ARTICLE_TIMEOUT_MS = 12_000

export type PrintArticle = {
  author?: string
  category: string
  comments: number
  content: string
  id: number
  imageUrl?: string
  readingTime: number
  sources: string[]
  source: string
  title: string
  url: string
}

export type PrintEdition = {
  agreement: number[]
  articles: PrintArticle[]
  builtAt: string
  conversation: number[]
  front: number[]
  read: number[]
  // Every story that is in neither `front` nor `agreement`, by category, in the edition's order.
  sections: Array<{ category: string; ids: number[] }>
  storyCount: number
}

type PrintableStory = EditionStory & { id: number }
type FetchArticle = (id: number, options: { storedOnly: boolean; timeoutMs: number }) => Promise<ReaderArticle>

const printable = (stories: EditionStory[] = []) =>
  stories.filter((story): story is PrintableStory => typeof story.id === 'number')

// What goes in first when the paper can't hold everything: the front, the two signals, then one story from each
// section in turn, so a busy section can't crowd out the others.
export const printOrder = (edition: Edition, read: EditionStory[] = []): PrintableStory[] => {
  const sections = edition.sections.map((section) => printable(section.stories))
  const rounds = Math.max(0, ...sections.map((stories) => stories.length))
  const inTurn = Array.from({ length: rounds }, (_, round) =>
    sections.flatMap((stories) => stories.slice(round, round + 1)),
  ).flat()
  const byId = new Map<number, PrintableStory>()
  for (const story of [
    ...printable(edition.front),
    ...printable(edition.corroborated),
    ...printable(edition.discussed),
    ...printable(read),
    ...inTurn,
  ]) {
    if (!byId.has(story.id)) byId.set(story.id, story)
  }
  return [...byId.values()]
}

export const buildPrintEdition = async ({
  builtAt,
  clock = Date.now,
  edition,
  fetchArticle,
  max = PRINT_DEFAULT,
  read = [],
}: {
  builtAt: number
  clock?: () => number
  edition: Edition
  fetchArticle: FetchArticle
  max?: number
  read?: EditionStory[]
}): Promise<PrintEdition> => {
  const candidates = printOrder(edition, read)
  const started = clock()
  const articles: PrintArticle[] = []
  let failure: unknown

  for (let index = 0; index < candidates.length && articles.length < max; ) {
    const batch = candidates.slice(index, index + Math.min(BATCH, max - articles.length))
    index += batch.length
    const storedOnly = clock() - started > FULL_TEXT_BUDGET_MS
    const fetched = await Promise.all(
      batch.map(async (story) => {
        try {
          return await fetchArticle(story.id, { storedOnly, timeoutMs: ARTICLE_TIMEOUT_MS })
        } catch (error) {
          failure = error
          return null
        }
      }),
    )
    fetched.forEach((article, position) => {
      if (!article || article.status === 'read' || article.status === 'removed') return
      const story = batch[position]
      articles.push({
        author: article.author,
        category: story.category,
        comments: story.comments,
        content: article.content,
        id: story.id,
        imageUrl: article.leadImageUrl || story.imageUrl,
        readingTime: article.readingTime,
        source: story.feedTitle,
        sources: (story.sourceFeeds || []).map((source) => source.title),
        title: story.title,
        url: article.url,
      })
    })
  }
  // One lost story is a shorter paper; losing all of them is an outage, not a quiet day.
  if (articles.length === 0 && failure) throw failure

  const printed = new Set(articles.map((article) => article.id))
  const idsOf = (stories?: EditionStory[]) =>
    printable(stories)
      .map((story) => story.id)
      .filter((id) => printed.has(id))
  const front = idsOf(edition.front)
  const agreement = idsOf(edition.corroborated)
  const placed = new Set([...front, ...agreement])

  const sections = edition.sections.map((section) => ({
    category: section.category,
    ids: idsOf(section.stories).filter((id) => !placed.has(id)),
  }))
  for (const section of sections) for (const id of section.ids) placed.add(id)
  // A story known only from a signal list still belongs to its category.
  for (const article of articles) {
    if (placed.has(article.id)) continue
    const section = sections.find(({ category }) => category === article.category)
    if (section) section.ids.push(article.id)
    else sections.push({ category: article.category, ids: [article.id] })
  }

  return {
    agreement,
    articles,
    builtAt: new Date(builtAt).toISOString(),
    conversation: idsOf(edition.discussed),
    front,
    read: idsOf(read),
    sections: sections.filter((section) => section.ids.length > 0),
    storyCount: edition.storyCount,
  }
}
