import type { BoqRow } from '../../src/types'
import { calculateEffectiveTotal } from '../../src/domain/diff'
import { normalizeItemCode, normalizeText, normalizeUnit } from '../../src/domain/normalization'

let nextRowNumber = 1

export function makeRow(overrides: Partial<BoqRow> = {}): BoqRow {
  const sourceRowNumber = overrides.sourceRowNumber ?? nextRowNumber++
  const sourceType = overrides.sourceType ?? 'baseline'
  const base: BoqRow = {
    id: `${sourceType}-${String(sourceRowNumber)}`,
    sourceType,
    fileName: `${sourceType}.xlsx`,
    sheetName: '清单',
    sourceRowNumber,
    itemCode: '001001',
    itemName: '默认项目',
    itemDescription: '默认特征',
    unit: 'm2',
    quantity: 10,
    unitPrice: 10,
    totalPrice: 100,
    effectiveTotalPrice: 100,
    totalPriceSource: 'original',
    rawCells: [],
    normalizedFields: {
      itemCode: '001001',
      itemName: '默认项目',
      itemDescription: '默认特征',
      unit: 'm2',
    },
    rowType: 'item',
    exclusionReason: null,
  }
  const row = { ...base, ...overrides }
  const effective = calculateEffectiveTotal(row)
  return {
    ...row,
    id: overrides.id ?? `${sourceType}-${String(sourceRowNumber)}`,
    normalizedFields: overrides.normalizedFields ?? {
      itemCode: normalizeItemCode(row.itemCode),
      itemName: normalizeText(row.itemName),
      itemDescription: normalizeText(row.itemDescription),
      unit: normalizeUnit(row.unit),
    },
    effectiveTotalPrice: overrides.effectiveTotalPrice ?? effective.value,
    totalPriceSource: overrides.totalPriceSource ?? effective.source,
  }
}

export function resetRowSequence(): void {
  nextRowNumber = 1
}
