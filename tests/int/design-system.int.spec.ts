import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { TOKENS } from '@/lib/design/tokens'

// The design system's rules, checked so the patches don't grow back (docs/design-system.md):
// colours, type sizes and breakpoints are defined once, in styles/tokens.css, and read everywhere else.
const STYLES = path.join(process.cwd(), 'src/app/(frontend)')
const sheets = [
  path.join(STYLES, 'globals.css'),
  ...readdirSync(path.join(STYLES, 'styles')).map((file) => path.join(STYLES, 'styles', file)),
].filter((file) => file.endsWith('.css') && !file.endsWith('tokens.css'))

const lines = sheets.flatMap((file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((text, i) => ({ text, where: `${path.basename(file)}:${i + 1}` })),
)
const allowed = (text: string) => text.includes('ds-allow')

describe('the design system', () => {
  it('has no raw colours outside the tokens', () => {
    const raw = lines.filter(({ text }) => /#[0-9a-f]{3,8}\b|rgba?\(|oklch\(/i.test(text) && !allowed(text))
    expect(raw.map(({ text, where }) => `${where} ${text.trim()}`)).toEqual([])
  })

  it('sizes type only from the scale', () => {
    const raw = lines.filter(({ text }) => /font-size:/.test(text) && !/font-size: (var\(--ep-fs-[\w-]+\)|unset|inherit|1em)/.test(text) && !allowed(text))
    expect(raw.map(({ text, where }) => `${where} ${text.trim()}`)).toEqual([])
  })

  it('breaks only at sm, md and lg', () => {
    const raw = lines.filter(({ text }) => /@media/.test(text) && /\d/.test(text) && !/^@media \((width [<>]=? (40|48|64)rem\)( and \(width [<>]=? (40|48|64)rem\))?) \{$/.test(text.trim()) && !/theme\(--breakpoint/.test(text))
    expect(raw.map(({ text, where }) => `${where} ${text.trim()}`)).toEqual([])
  })

  it('has one !important for each thing that must win: reduced motion and [hidden]', () => {
    const important = lines.filter(({ text }) => text.includes('!important'))
    expect(important.every(({ text }) => /scroll-behavior|transition-duration|animation-duration|display: none/.test(text))).toBe(true)
  })

  it('draws images with the same colours as the page', () => {
    const tokens = readFileSync(path.join(STYLES, 'styles/tokens.css'), 'utf8')
    const value = (name: string) => new RegExp(`--ep-${name}: (#[0-9a-f]{6});`).exec(tokens)?.[1]
    expect(TOKENS.paper).toBe(value('paper'))
    expect(TOKENS.ink).toBe(value('ink'))
    expect(TOKENS.muted).toBe(value('muted'))
    expect(TOKENS.rule).toBe(value('rule'))
    expect(TOKENS.accent).toBe(value('accent'))
    expect(TOKENS.paperMuted).toBe(value('paper-muted'))
  })
})
