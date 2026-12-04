import { listNames, longDate, corteName, type Corte } from './plan'

// How a corte calls itself in titles, search results and feeds.
export const headline = (corte: Corte) =>
  corte.kind === 'alcance' ? corte.items[0].title : `${corteName(corte)}, ${longDate(corte.at.slice(0, 10))}: ${corte.items[0].title}`

export const summary = (corte: Corte) =>
  corte.items.map((item) => `${item.title} (${listNames(item.outlets.map((o) => o.name))}).`).join(' ')
