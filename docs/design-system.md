# Panfleto's design system

One newspaper, built from one set of pieces. If you're about to write a colour, a font size or a breakpoint,
it is already a token. If you're about to write a header for a page, it is already `PageHeader`'s markup.
`tests/int/design-system.int.spec.ts` fails the build when the rules below are broken.

## Tokens: `src/app/(frontend)/styles/tokens.css`

| Kind | Tokens | Notes |
|---|---|---|
| Colour | `--ep-paper`, `--ep-paper-muted`, `--ep-ink`, `--ep-muted`, `--ep-rule`, `--ep-accent`, `--ep-navy` | Redefined for dark mode under `.dark, [data-theme='dark']`. Never a hex value anywhere else. |
| Type family | `--ep-serif` (headlines, reading), `--ep-sans` (UI, meta) | |
| Type size | `--ep-fs-2xs` · `xs` · `sm` · `md` · `base` · `lg` · `xl` · `2xl` · `3xl` | Fixed steps for UI text: kickers are `2xs`, bylines and nav `xs`, chips `sm`. |
| Headline size | `--ep-fs-h3` (cards) · `h2` (section heads, side stories) · `h1` (page titles) · `lead` (the lead, article headlines) · `body` (reading text) · `masthead` · `wordmark` | Fluid (`clamp`). |
| Measure | `--ep-max` (page), `--ep-read` (reading column) | |
| Breakpoints | `40rem` (sm), `48rem` (md), `64rem` (lg) | Written as `@media (width >= 48rem)`. Nothing else. |

The shadcn names (`--background`, `--card`, `--primary`…) are aliases of these, kept for `src/components/ui` and
the Payload blocks. Tailwind gets them as utilities: `text-ep-muted`, `border-ep-rule`, `bg-ep-paper-muted`; never
`text-[var(--ep-muted)]`.

Images drawn outside the browser (share cards, carousel slides, reels) read `src/lib/design/tokens.ts`, which
mirrors the light theme. The spec checks they match.

## Stylesheets, in cascade order

`globals.css` only sets up Tailwind and imports, in this order: `tokens` · `base` (long words, container) ·
`chrome` (header, footer, buttons) · `front` (Portada, cards, sections, article layout) · `article` (reading,
comments, embeds) · `edition` (rails, bands, source pages, Lector) · `pages` (cortes, page header, chips).
A new family of rules goes at the end of the file it belongs to.

## Pieces

| Piece | Where | Use it for |
|---|---|---|
| Masthead, section strip, menu and account panels | `src/Header` | Every page. Icon buttons are `.icon-button` (fixed 2.5rem squares). |
| Footer | `src/Footer` | Every page. Same sections as the strip. |
| `StoryCard` (`lead`, default, `list`, `stream`) | `components/Editorial/StoryCard.tsx` | Any story from an edition. |
| `EditionFront`, `EditionSection` | `components/Edition/EditionFront.tsx` | The Portada and section modules (`feature`, `tiles`, `columns`, `list`). |
| `SectionFront` | `components/Edition/SectionFront.tsx` | A section's own page. |
| `RailList`, `AgreementBand` | `components/Edition/Rails.tsx` | "Coinciden tus medios" and "Donde está la conversación", on any page and any scope. |
| Page header (`.page-header`, `.breadcrumb`, `.chip-strip`) | `styles/pages.css` | The top of section and source pages: breadcrumb, title, meta, chips. |
| Buttons | `.button`, `.button--primary`, `.button--small`, `.icon-button` | One button style; links that act like buttons too. |
| Kicker, byline, rail title | `.editorial-kicker`, `.editorial-byline`, `.rail-title` | Small caps labels and meta lines. |

## Rules

1. **No raw values.** Colours, sizes and breakpoints come from tokens. The rare exception carries a
   `ds-allow` comment saying why (the white behind embedded publisher pages).
2. **Long words are handled once.** `base.css` lets text break inside a word when it must. Don't add
   `overflow-wrap` to a component; if a grid track still grows, give the grid child `min-width: 0`.
3. **`!important` only for what must win:** reduced motion and `[hidden]`.
4. **Same piece, same look.** A section page, a source page and the Portada use the same cards, rails and
   header. A new page starts from these, not from a copy of one of them.
5. **Social images use the same tokens** and the site's own typeface; never a publisher's photo.
