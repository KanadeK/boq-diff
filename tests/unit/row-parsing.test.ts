import { describe, expect, it } from 'vitest'
import type { ColumnMapping } from '../../src/types'
import { classifyRow, parseMappedBoqRow } from '../../src/domain/parsing'

const mapping: ColumnMapping = {
  headerRow: 1,
  itemCodeColumn: 0,
  itemNameColumn: 1,
  itemDescriptionColumn: 2,
  unitColumn: 3,
  quantityColumn: 4,
  unitPriceColumn: 5,
  totalPriceColumn: 6,
}

describe('row classification', () => {
  it('identifies a completely blank row', () => {
    expect(classifyRow({ rawCells: ['', null, '  '] })).toMatchObject({
      rowType: 'blank',
      exclusionReason: 'blank-row',
    })
  })

  it.each(['合计', '本页合计', '分部分项工程小计', '总计'])(
    'identifies summary row %s',
    (itemName) => {
      expect(classifyRow({ itemName, totalPrice: 100 })).toMatchObject({
        rowType: 'summary',
        exclusionReason: 'summary-row',
      })
    },
  )

  it('separates obvious section headings and description-only notes', () => {
    expect(classifyRow({ itemName: '第一章 土石方工程' })).toMatchObject({
      rowType: 'section',
      exclusionReason: 'section-heading',
    })
    expect(classifyRow({ itemName: '土石方工程' })).toMatchObject({
      rowType: 'section',
      exclusionReason: 'section-heading',
    })
    expect(classifyRow({ itemName: '本页以下项目按图纸复核' })).toMatchObject({
      rowType: 'excluded',
      exclusionReason: 'description-only',
    })
  })

  it('keeps a row with identity and commercial fields as an item', () => {
    expect(classifyRow({ itemName: '挖土方', unit: 'm3', quantity: 10 })).toMatchObject({
      rowType: 'item',
      exclusionReason: null,
    })
  })
})

describe('mapped row parsing', () => {
  it('uses display text for leading-zero codes and calculates a missing total', () => {
    const row = parseMappedBoqRow({
      cells: [1001, '挖沟槽土方', '三类土', 'm³', '1,200', '12.50', null],
      displayCells: ['001001', null, null, null, null, null, null],
      mapping,
      sourceType: 'baseline',
      fileName: '基准.xlsx',
      sheetName: '清单',
      sourceRowNumber: 2,
    })
    expect(row.itemCode).toBe('001001')
    expect(row.normalizedFields.itemCode).toBe('001001')
    expect(row.quantity).toBe(1200)
    expect(row.effectiveTotalPrice).toBe(15000)
    expect(row.totalPriceSource).toBe('calculated')
    expect(row.rowType).toBe('item')
  })

  it('prefers the original total and records unresolved formula parsing', () => {
    const original = parseMappedBoqRow({
      cells: ['001', '项目', '特征', 'm2', 2, 3, 99],
      mapping,
      sourceType: 'target',
      fileName: '目标.xlsx',
      sheetName: '清单',
      sourceRowNumber: 8,
    })
    expect(original.effectiveTotalPrice).toBe(99)
    expect(original.totalPriceSource).toBe('original')

    const unresolved = parseMappedBoqRow({
      cells: ['002', '项目二', '特征', 'm2', 2, 3, { formula: 'E9*F9' }],
      mapping,
      sourceType: 'target',
      fileName: '目标.xlsx',
      sheetName: '清单',
      sourceRowNumber: 9,
    })
    expect(unresolved.effectiveTotalPrice).toBe(6)
    expect(unresolved.totalPriceSource).toBe('calculated')
    expect(unresolved.numericParseIssues).toContainEqual({
      field: 'totalPrice',
      status: 'formula-unresolved',
      sourceRowNumber: 9,
    })
  })
})
