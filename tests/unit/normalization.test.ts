import { describe, expect, it } from 'vitest'
import {
  extractSpecificationNumbers,
  normalizeItemCode,
  normalizeText,
  normalizeUnit,
} from '../../src/domain/normalization'

describe('text normalization', () => {
  it('applies NFKC, trims/collapses whitespace, lowercases and unifies punctuation', () => {
    expect(normalizeText('  ＡＢＣ　 钢筋\t（HRB４００）， Φ20  ')).toBe('abc 钢筋 (hrb400), φ20')
  })

  it('keeps numbers, specifications, and model identifiers significant', () => {
    const normalized = normalizeText('风管 800×400 / 型号 AHU-01')
    expect(normalized).toContain('800×400')
    expect(normalized).toContain('ahu-01')
    expect(extractSpecificationNumbers(normalized)).toEqual(['01', '400', '800'])
  })
})

describe('unit normalization', () => {
  it.each(['m²', '㎡', 'm2', 'Ｍ＾２', '平方米'])('normalizes square-metre variant %s', (unit) =>
    expect(normalizeUnit(unit)).toBe('m2'),
  )

  it.each(['m³', '㎥', 'm3', '立方米'])('normalizes cubic-metre variant %s', (unit) =>
    expect(normalizeUnit(unit)).toBe('m3'),
  )
})

describe('item-code normalization', () => {
  it('preserves leading zeroes while removing harmless separators', () => {
    expect(normalizeItemCode(' 001-02 / 003 ')).toBe('00102003')
    expect(normalizeItemCode('00102003')).toBe('00102003')
  })
})
