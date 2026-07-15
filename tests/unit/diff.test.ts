import { beforeEach, describe, expect, it } from 'vitest'
import {
  calculateAmountImpact,
  calculateEffectiveTotal,
  calculatePercentageChange,
  compareMatchedRows,
  summarizeDiffResults,
} from '../../src/domain/diff'
import { matchBoqRows } from '../../src/domain/matching'
import { makeRow, resetRowSequence } from './helpers'

beforeEach(resetRowSequence)

describe('field-level differences', () => {
  it('treats values within the configured default tolerances as unchanged', () => {
    const baseline = makeRow({ quantity: 10, unitPrice: 20, totalPrice: 200 })
    const target = makeRow({
      sourceType: 'target',
      quantity: 10.0000005,
      unitPrice: 20.009,
      totalPrice: 200.009,
    })
    const changes = compareMatchedRows(baseline, target)
    expect(changes.quantity.changed).toBe(false)
    expect(changes.unitPrice.changed).toBe(false)
    expect(changes.totalPrice.changed).toBe(false)
  })

  it('reports absolute and percentage changes outside tolerance', () => {
    const baseline = makeRow({ quantity: 10, unitPrice: 20, totalPrice: 200 })
    const target = makeRow({
      sourceType: 'target',
      quantity: 12,
      unitPrice: 25,
      totalPrice: 300,
    })
    const changes = compareMatchedRows(baseline, target)
    expect(changes.quantity).toMatchObject({
      changed: true,
      absoluteChange: 2,
      percentageChange: 20,
    })
    expect(changes.unitPrice.absoluteChange).toBe(5)
    expect(changes.totalPrice.absoluteChange).toBe(100)
  })

  it('never returns Infinity when the baseline is zero', () => {
    expect(calculatePercentageChange(0, 5)).toEqual({
      value: null,
      reason: 'baseline-zero',
    })
    expect(Number.isFinite(calculatePercentageChange(0, 5).value ?? Number.NaN)).toBe(false)
  })
})

describe('effective total and amount impact', () => {
  it('prefers an original total, otherwise calculates and marks the source', () => {
    expect(calculateEffectiveTotal({ totalPrice: 999, quantity: 2, unitPrice: 3 })).toEqual({
      value: 999,
      source: 'original',
    })
    expect(calculateEffectiveTotal({ totalPrice: null, quantity: 2, unitPrice: 3 })).toEqual({
      value: 6,
      source: 'calculated',
    })
    expect(calculateEffectiveTotal({ totalPrice: null, quantity: null, unitPrice: 3 })).toEqual({
      value: null,
      source: 'missing',
    })
  })

  it('calculates matched, added, removed, pending, and unavailable impacts', () => {
    const baseline = makeRow({ totalPrice: 100 })
    const target = makeRow({ sourceType: 'target', totalPrice: 130 })
    expect(calculateAmountImpact(baseline, target, 'changed')).toMatchObject({
      value: 30,
      state: 'confirmed',
      includedInConfirmedTotal: true,
    })
    expect(calculateAmountImpact(null, target, 'added').value).toBe(130)
    expect(calculateAmountImpact(baseline, null, 'removed').value).toBe(-100)
    expect(calculateAmountImpact(baseline, target, 'pending')).toMatchObject({
      value: 30,
      state: 'pending',
      includedInConfirmedTotal: false,
    })
    const missing = makeRow({
      totalPrice: null,
      quantity: null,
      unitPrice: null,
      effectiveTotalPrice: null,
      totalPriceSource: 'missing',
    })
    expect(calculateAmountImpact(missing, target, 'changed')).toMatchObject({
      value: null,
      state: 'unavailable',
    })
  })
})

describe('diff summaries', () => {
  it('separates pending amount from confirmed net impact', () => {
    const bChanged = makeRow({ id: 'b-changed', itemCode: 'A', totalPrice: 100 })
    const tChanged = makeRow({
      id: 't-changed',
      sourceType: 'target',
      itemCode: 'A',
      totalPrice: 110,
    })
    const bRemoved = makeRow({
      id: 'b-removed',
      itemCode: 'B',
      itemName: '沟槽土方开挖',
      itemDescription: '三类土人工开挖',
      unit: 'm3',
      totalPrice: 50,
    })
    const tAdded = makeRow({
      id: 't-added',
      sourceType: 'target',
      itemCode: 'C',
      itemName: '成套配电箱',
      itemDescription: '不锈钢室内落地箱体',
      unit: '台',
      totalPrice: 20,
    })
    const bPending = makeRow({
      id: 'b-pending',
      itemCode: '',
      itemName: '钢筋混凝土独立基础',
      itemDescription: 'C30基础施工',
      unit: 'm3',
      totalPrice: 30,
    })
    const tPending = makeRow({
      id: 't-pending',
      sourceType: 'target',
      itemCode: '',
      itemName: '钢筋混凝土基础',
      itemDescription: 'C30独立基础浇筑',
      unit: 'm3',
      totalPrice: 40,
    })
    const results = matchBoqRows([bChanged, bRemoved, bPending], [tChanged, tAdded, tPending], {
      highConfidenceThreshold: 0.99,
      pendingThreshold: 0.5,
    })
    const summary = summarizeDiffResults(results)
    expect(summary).toMatchObject({
      baselineItemCount: 3,
      targetItemCount: 3,
      addedCount: 1,
      removedCount: 1,
      changedCount: 1,
      pendingCount: 1,
      confirmedNetAmountImpact: -20,
      pendingAmountImpact: 10,
      baselineTotal: 180,
      targetTotal: 170,
    })
  })
})
