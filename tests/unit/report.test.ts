import { beforeEach, describe, expect, it } from 'vitest'
import type { ColumnMapping } from '../../src/types'
import { buildReportData, sanitizeWorksheetName } from '../../src/domain/report'
import { matchBoqRows } from '../../src/domain/matching'
import { makeRow, resetRowSequence } from './helpers'

beforeEach(resetRowSequence)

const mapping: ColumnMapping = {
  headerRow: 2,
  itemCodeColumn: 0,
  itemNameColumn: 1,
  itemDescriptionColumn: 2,
  unitColumn: 3,
  quantityColumn: 4,
  unitPriceColumn: 5,
  totalPriceColumn: 6,
}

describe('report data generation', () => {
  it('builds summary metadata, required detail subsets, parameters, and excluded rows', () => {
    const baseline = makeRow({
      id: 'baseline-a',
      itemCode: 'A',
      quantity: 10,
      unitPrice: 10,
      totalPrice: 100,
    })
    const target = makeRow({
      id: 'target-a',
      sourceType: 'target',
      itemCode: 'A',
      quantity: 12,
      unitPrice: 10,
      totalPrice: 120,
    })
    const added = makeRow({
      id: 'target-b',
      sourceType: 'target',
      itemCode: 'B',
      itemName: '新增配电箱',
      itemDescription: '不锈钢箱体',
      unit: '台',
      quantity: 1,
      unitPrice: 200,
      totalPrice: 200,
    })
    const excluded = makeRow({
      id: 'excluded',
      itemCode: '',
      itemName: '合计',
      itemDescription: '',
      unit: '',
      rowType: 'summary',
      exclusionReason: 'summary-row',
      rawCells: ['', '合计', '', '', '', '', 100],
    })
    const results = matchBoqRows([baseline], [target, added])
    const report = buildReportData({
      baseline: { fileName: '基准.xlsx', sheetName: '清单A', columnMapping: mapping },
      target: { fileName: '对比.xlsx', sheetName: '清单B', columnMapping: mapping },
      results,
      excludedRows: [excluded],
      comparedAt: new Date('2026-07-15T08:00:00.000Z'),
    })

    expect(report.summary).toMatchObject({
      baseline: { fileName: '基准.xlsx', sheetName: '清单A', itemCount: 1, effectiveTotal: 100 },
      target: { fileName: '对比.xlsx', sheetName: '清单B', itemCount: 2, effectiveTotal: 320 },
      comparedAt: '2026-07-15T08:00:00.000Z',
      countsAndAmounts: { changedCount: 1, addedCount: 1, confirmedNetAmountImpact: 220 },
    })
    expect(report.detailRows).toHaveLength(2)
    expect(report.changedRows[0]).toMatchObject({
      baselineSourceRowNumber: baseline.sourceRowNumber,
      targetSourceRowNumber: target.sourceRowNumber,
      quantityChange: 2,
      amountImpact: 20,
    })
    expect(report.addedRows[0]).toMatchObject({
      targetItemCode: 'B',
      amountImpact: 200,
    })
    expect(report.excludedRows[0]).toMatchObject({
      sourceRowNumber: excluded.sourceRowNumber,
      exclusionReason: 'summary-row',
      rawCells: ['', '合计', '', '', '', '', 100],
    })
    expect(report.parameters).toContainEqual({
      key: 'maxCandidates',
      label: '每行最大候选计算数',
      value: 50,
    })
    expect(report.summary.disclaimer).toContain('不能替代')
  })

  it('marks effective calculated totals in detail notes and source columns', () => {
    const baseline = makeRow({ itemCode: 'C', totalPrice: null, quantity: 2, unitPrice: 3 })
    const target = makeRow({
      sourceType: 'target',
      itemCode: 'C',
      totalPrice: null,
      quantity: 3,
      unitPrice: 3,
    })
    const report = buildReportData({
      baseline: { fileName: '基准.xlsx', sheetName: '清单', columnMapping: mapping },
      target: { fileName: '对比.xlsx', sheetName: '清单', columnMapping: mapping },
      results: matchBoqRows([baseline], [target]),
      comparedAt: '2026-07-15T00:00:00.000Z',
    })
    expect(report.detailRows[0]).toMatchObject({
      baselineTotalPrice: 6,
      targetTotalPrice: 9,
      baselineTotalPriceSource: 'calculated',
      targetTotalPriceSource: 'calculated',
    })
    expect(report.detailRows[0]?.note).toContain('基准版合价为计算值')
  })
})

describe('Excel worksheet name sanitization', () => {
  it('removes illegal characters and caps names at 31 characters', () => {
    const sanitized = sanitizeWorksheetName(" '差异/明细:*?[]\\超长超长超长超长超长超长超长超长' ")
    expect(sanitized).not.toMatch(/[\\/*?:\[\]]/u)
    expect(sanitized.startsWith("'")).toBe(false)
    expect(sanitized.endsWith("'")).toBe(false)
    expect(sanitized.length).toBeLessThanOrEqual(31)
  })

  it('falls back for blank names and makes names unique case-insensitively', () => {
    expect(sanitizeWorksheetName(" '' ")).toBe('工作表')
    expect(sanitizeWorksheetName('差异明细', ['差异明细'])).toBe('差异明细 (2)')
    expect(sanitizeWorksheetName('SUMMARY', ['summary'])).toBe('SUMMARY (2)')
  })

  it('reserves room for a uniqueness suffix within the length limit', () => {
    const first = sanitizeWorksheetName('一'.repeat(40))
    const second = sanitizeWorksheetName('一'.repeat(40), [first])
    expect(first).toHaveLength(31)
    expect(second).toHaveLength(31)
    expect(second.endsWith(' (2)')).toBe(true)
  })
})
