import { existsSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { appIconPath, iconsFor, seasonFor, shareImagePath } from '@/lib/season'

const at = (iso: string) => Date.parse(`${iso}-06:00`)

describe('Panflo by season', () => {
  it('changes at midnight in Mexico City', () => {
    expect(seasonFor(at('2026-11-30T23:59:00'))).toBeNull()
    expect(seasonFor(at('2026-12-01T00:00:00'))).toBe('esfera')
    expect(seasonFor(at('2026-12-25T23:59:00'))).toBe('esfera')
    expect(seasonFor(at('2026-12-26T00:00:00'))).toBe('findeano')
    expect(seasonFor(at('2027-01-06T23:59:00'))).toBe('findeano')
    expect(seasonFor(at('2027-01-07T00:00:00'))).toBeNull()
  })

  it('points every season, and the rest of the year, at files that exist', () => {
    for (const day of ['2026-12-10T12:00:00', '2026-12-30T12:00:00', '2027-03-01T12:00:00'].map(at)) {
      const icons = iconsFor(day)
      const urls = [...icons.apple, ...icons.icon, ...icons.other].map((icon) => icon.url)
      for (const url of [...urls, shareImagePath(day), appIconPath(192, day), appIconPath(512, day)]) expect(existsSync(`public${url}`), url).toBe(true)
      const season = seasonFor(day)
      if (season) expect(existsSync(`src/assets/seasonal/${season}.png`)).toBe(true)
    }
  })
})
