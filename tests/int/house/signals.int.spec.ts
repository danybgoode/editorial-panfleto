import { describe, expect, it } from 'vitest'

import { parseSignals, preselectedSections, recordSignal } from '@/lib/house/signals'

describe('reading signals', () => {
  it('parses only sane counts', () => {
    expect(parseSignals('{"Tech":3,"Bad":-1,"Nope":"x"}')).toEqual({ Tech: 3 })
    expect(parseSignals('not json')).toEqual({})
    expect(parseSignals('[1,2]')).toEqual({})
    expect(parseSignals(null)).toEqual({})
  })

  it('counts reads per section and ignores blanks', () => {
    expect(recordSignal(recordSignal({}, 'Tech'), 'Tech')).toEqual({ Tech: 2 })
    expect(recordSignal({}, '  ')).toEqual({})
  })

  it('pre-checks what they read, or everything when there is nothing to go on', () => {
    const sections = ['Economía', 'Tech', 'Cultura']
    expect([...preselectedSections(sections, { Tech: 4 })]).toEqual(['Tech'])
    expect([...preselectedSections(sections, {})]).toEqual(sections)
    expect([...preselectedSections(sections, { Deportes: 2 })]).toEqual(sections)
  })
})
