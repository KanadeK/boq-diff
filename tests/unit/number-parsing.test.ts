import { describe, expect, it } from 'vitest'
import { parseBoqNumber, parseNumberValue } from '../../src/domain/parsing'

describe('BOQ number parsing', () => {
  it.each([
    [' 1,234.50 ', 1234.5],
    ['￥ 1，234.50 元', 1234.5],
    ['人民币 - 1,234.50', -1234.5],
    ['-42', -42],
    [1234.5, 1234.5],
  ] as const)('parses %o as %d', (input, expected) => {
    expect(parseNumberValue(input)).toBe(expected)
  })

  it('parses accounting parentheses as a negative number', () => {
    expect(parseBoqNumber('( 1,234.50 )')).toMatchObject({
      value: -1234.5,
      status: 'parsed',
      source: 'text',
    })
  })

  it('uses a formula cached result and identifies its source', () => {
    expect(parseBoqNumber({ formula: 'A1*B1', result: '2,500.00' })).toEqual({
      value: 2500,
      status: 'parsed',
      source: 'formula-result',
    })
  })

  it('does not invent a result for formulas without a safe cache', () => {
    expect(parseBoqNumber({ formula: 'A1*B1' })).toMatchObject({
      value: null,
      status: 'formula-unresolved',
    })
    expect(parseBoqNumber({ formula: 'A1*B1', result: { error: '#VALUE!' } })).toMatchObject({
      value: null,
      status: 'formula-unresolved',
    })
  })

  it('rejects unit-bearing or otherwise unsafe numeric strings', () => {
    expect(parseBoqNumber('12.5 万元').status).toBe('invalid')
    expect(parseBoqNumber('1,2,not-a-number').value).toBeNull()
  })
})
