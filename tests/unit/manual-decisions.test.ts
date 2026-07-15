import { beforeEach, describe, expect, it } from 'vitest'
import {
  applyManualDecisionToResults,
  matchBoqRows,
  markPendingAsRemoved,
  skipPendingMatch,
  undoManualDecision,
  undoManualDecisionInResults,
} from '../../src/domain/matching'
import { makeRow, resetRowSequence } from './helpers'

beforeEach(resetRowSequence)

function pendingFixture() {
  const baseline = makeRow({
    id: 'baseline',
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
  const pending = results.find((result) => result.status === 'pending')
  if (pending === undefined) throw new Error('Expected pending fixture')
  return { results, pending }
}

describe('manual matching decisions', () => {
  it('confirms any displayed candidate, reconciles added rows, and supports undo', () => {
    const { results, pending } = pendingFixture()
    const confirmed = applyManualDecisionToResults(results, pending.id, {
      kind: 'confirm-match',
      targetRowId: 'target-b',
    })
    const confirmedMatch = confirmed.find((result) => result.baselineRow !== null)
    expect(confirmedMatch).toMatchObject({
      targetRow: { id: 'target-b' },
      matchType: 'manual',
      confirmationState: 'confirmed',
      manualDecision: { kind: 'confirm-match', targetRowId: 'target-b' },
    })
    expect(confirmed.find((result) => result.status === 'added')?.targetRow?.id).toBe('target-a')

    const undone = undoManualDecisionInResults(confirmed, pending.id)
    expect(undone.find((result) => result.status === 'pending')?.targetRow?.id).toBe('target-a')
    expect(undone.find((result) => result.status === 'added')?.targetRow?.id).toBe('target-b')
  })

  it('can mark the baseline as removed and restore the pending state', () => {
    const { pending } = pendingFixture()
    const removed = markPendingAsRemoved(pending)
    expect(removed.status).toBe('removed')
    expect(removed.targetRow).toBeNull()
    expect(removed.amountImpact.includedInConfirmedTotal).toBe(true)
    expect(undoManualDecision(removed)).toMatchObject({
      status: 'pending',
      confirmationState: 'pending',
      targetRow: { id: 'target-a' },
      manualDecision: null,
    })
  })

  it('keeps skipped decisions pending and out of confirmed amount totals', () => {
    const { pending } = pendingFixture()
    const skipped = skipPendingMatch(pending)
    expect(skipped.confirmationState).toBe('skipped')
    expect(skipped.status).toBe('pending')
    expect(skipped.amountImpact.includedInConfirmedTotal).toBe(false)
  })
})
