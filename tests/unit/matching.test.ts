import { beforeEach, describe, expect, it } from 'vitest'
import { matchBoqRows, searchFuzzyCandidates } from '../../src/domain/matching'
import { makeRow, resetRowSequence } from './helpers'

beforeEach(resetRowSequence)

describe('staged BOQ matching', () => {
  it('matches a code only when it is unique on both sides', () => {
    const baseline = makeRow({ itemCode: '001-001', itemName: '原名称' })
    const target = makeRow({
      sourceType: 'target',
      itemCode: '001001',
      itemName: '已修改名称',
      quantity: 12,
      totalPrice: 120,
    })
    const [result] = matchBoqRows([baseline], [target])
    expect(result).toMatchObject({
      baselineRow: { id: baseline.id },
      targetRow: { id: target.id },
      matchType: 'unique-code',
      confidence: 1,
      matchReason: '项目编码唯一且一致',
      status: 'changed',
    })
  })

  it('disambiguates duplicate codes by unit and feature instead of row position', () => {
    const baselineA = makeRow({
      id: 'b-a',
      sourceRowNumber: 10,
      itemCode: 'DUP',
      itemName: '混凝土',
      itemDescription: 'C30 独立基础',
      unit: 'm3',
    })
    const baselineB = makeRow({
      id: 'b-b',
      sourceRowNumber: 11,
      itemCode: 'DUP',
      itemName: '模板',
      itemDescription: '基础木模板',
      unit: 'm2',
    })
    const targetB = makeRow({
      id: 't-b',
      sourceType: 'target',
      sourceRowNumber: 20,
      itemCode: 'DUP',
      itemName: '模板',
      itemDescription: '基础木模板',
      unit: '㎡',
    })
    const targetA = makeRow({
      id: 't-a',
      sourceType: 'target',
      sourceRowNumber: 21,
      itemCode: 'DUP',
      itemName: '混凝土',
      itemDescription: 'C30 独立基础',
      unit: 'm³',
    })
    const results = matchBoqRows([baselineA, baselineB], [targetB, targetA])
    expect(results.map((result) => [result.baselineRow?.id, result.targetRow?.id])).toEqual([
      ['b-a', 't-a'],
      ['b-b', 't-b'],
    ])
    expect(results.every((result) => result.matchType === 'duplicate-code')).toBe(true)
    expect(results.every((result) => result.matchReason.startsWith('重复编码消歧'))).toBe(true)
  })

  it('matches rows with no code by exact normalized name, feature, and unit', () => {
    const baseline = makeRow({
      itemCode: '',
      itemName: '砌体墙',
      itemDescription: 'MU10 砖',
      unit: 'm²',
    })
    const target = makeRow({
      sourceType: 'target',
      itemCode: '',
      itemName: ' 砌体墙 ',
      itemDescription: 'MU10　砖',
      unit: '㎡',
    })
    const [result] = matchBoqRows([baseline], [target])
    expect(result.matchType).toBe('exact-features')
    expect(result.confirmationState).toBe('automatic')
  })

  it('matches an exact identity when the item code changed and exposes that change', () => {
    const baseline = makeRow({
      itemCode: '001',
      itemName: '钢筋',
      itemDescription: 'HRB400 Φ20',
      unit: 't',
    })
    const target = makeRow({
      sourceType: 'target',
      itemCode: 'NEW-001',
      itemName: '钢筋',
      itemDescription: 'HRB400 Φ20',
      unit: 't',
    })
    const [result] = matchBoqRows([baseline], [target])
    expect(result.matchType).toBe('exact-features')
    expect(result.matchReason).toContain('项目编码变化')
    expect(result.fieldChanges.itemCode.changed).toBe(true)
  })

  it('puts a medium-scoring fuzzy candidate into pending confirmation', () => {
    const baseline = makeRow({
      itemCode: '',
      itemName: '钢筋混凝土独立基础',
      itemDescription: 'C30混凝土，垫层以上基础施工',
      unit: 'm3',
    })
    const target = makeRow({
      sourceType: 'target',
      itemCode: '',
      itemName: '钢筋混凝土基础',
      itemDescription: 'C30商品混凝土，独立基础浇筑',
      unit: 'm3',
    })
    const [result] = matchBoqRows([baseline], [target], {
      highConfidenceThreshold: 0.99,
      pendingThreshold: 0.5,
    })
    expect(result.status).toBe('pending')
    expect(result.confirmationState).toBe('pending')
    expect(result.matchType).toBe('fuzzy')
    expect(result.candidates).toHaveLength(1)
  })

  it('never auto-confirms two near-equal fuzzy candidates', () => {
    const baseline = makeRow({
      itemCode: '',
      itemName: '现浇混凝土墙',
      itemDescription: 'C30厚度200mm',
      unit: 'm3',
    })
    const targetA = makeRow({
      id: 'target-a',
      sourceType: 'target',
      itemCode: '',
      itemName: '现浇混凝土墙体',
      itemDescription: 'C30厚度200mm一区',
      unit: 'm3',
    })
    const targetB = makeRow({
      id: 'target-b',
      sourceType: 'target',
      itemCode: '',
      itemName: '现浇混凝土墙体',
      itemDescription: 'C30厚度200mm二区',
      unit: 'm3',
    })
    const results = matchBoqRows([baseline], [targetA, targetB], {
      highConfidenceThreshold: 0.8,
      pendingThreshold: 0.5,
      ambiguityMargin: 0.05,
    })
    const pending = results.find((result) => result.baselineRow !== null)
    expect(pending?.status).toBe('pending')
    expect(pending?.matchReason).toContain('得分非常接近')
    expect(pending?.candidates.map((candidate) => candidate.targetRow.id)).toEqual([
      'target-a',
      'target-b',
    ])
  })

  it('classifies low-scoring unmatched rows as removed and added', () => {
    const baseline = makeRow({
      itemCode: 'A',
      itemName: '挖土方',
      itemDescription: '三类土',
      unit: 'm3',
    })
    const target = makeRow({
      sourceType: 'target',
      itemCode: 'B',
      itemName: '配电箱',
      itemDescription: '不锈钢成套箱体',
      unit: '台',
    })
    const results = matchBoqRows([baseline], [target])
    expect(results.map((result) => result.status)).toEqual(['removed', 'added'])
  })

  it('caps expensive fuzzy scoring at 50 indexed candidates and still ranks token overlap', () => {
    const baseline = makeRow({
      itemCode: '',
      itemName: '特殊防水卷材',
      itemDescription: '型号ZX900',
      unit: 'm2',
    })
    const targets = Array.from({ length: 120 }, (_, index) =>
      makeRow({
        id: `target-${String(index)}`,
        sourceType: 'target',
        itemCode: `T${String(index)}`,
        itemName: index === 119 ? '特殊防水卷材改' : `普通项目${String(index)}`,
        itemDescription: index === 119 ? '型号ZX900增强型' : `普通特征${String(index)}`,
        unit: 'm2',
      }),
    )
    const search = searchFuzzyCandidates(baseline, targets)
    expect(search.evaluatedCandidateCount).toBe(50)
    expect(search.totalIndexedCandidates).toBe(120)
    expect(search.candidates[0]?.targetRow.id).toBe('target-119')
  })

  it('is deterministic even when duplicate-code input order changes', () => {
    const b1 = makeRow({ id: 'b1', sourceRowNumber: 2, itemCode: 'D', itemDescription: '甲' })
    const b2 = makeRow({ id: 'b2', sourceRowNumber: 3, itemCode: 'D', itemDescription: '乙' })
    const t1 = makeRow({
      id: 't1',
      sourceType: 'target',
      sourceRowNumber: 8,
      itemCode: 'D',
      itemDescription: '甲',
    })
    const t2 = makeRow({
      id: 't2',
      sourceType: 'target',
      sourceRowNumber: 9,
      itemCode: 'D',
      itemDescription: '乙',
    })
    const pairs = (results: ReturnType<typeof matchBoqRows>) =>
      results.map((result) => `${result.baselineRow?.id}->${result.targetRow?.id}`)
    expect(pairs(matchBoqRows([b2, b1], [t2, t1]))).toEqual(pairs(matchBoqRows([b1, b2], [t1, t2])))
  })
})
