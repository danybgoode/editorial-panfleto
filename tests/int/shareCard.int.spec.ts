import { describe, expect, it } from 'vitest'

import { clampHeadline, headlineSize } from '@/lib/social/card'

describe('the share card headline', () => {
  it('keeps a headline that fits, with its spaces tidied', () => {
    expect(clampHeadline('  Mantienen contingencia \n por ozono ')).toBe('Mantienen contingencia por ozono')
  })

  it('cuts a long one at a word and says so', () => {
    const cut = clampHeadline('palabra '.repeat(40))
    expect(cut.length).toBeLessThanOrEqual(150)
    expect(cut.endsWith('palabra…')).toBe(true)
  })

  it('cuts one endless word instead of dropping it', () => {
    expect(clampHeadline('a'.repeat(200))).toHaveLength(150)
  })

  it('sets longer headlines smaller', () => {
    expect([40, 90, 140].map(headlineSize)).toEqual([80, 66, 54])
  })
})
