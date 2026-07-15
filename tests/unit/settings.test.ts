import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_COMPARISON_SETTINGS,
  loadComparisonSettings,
  normalizeComparisonSettings,
  saveComparisonSettings,
} from '../../src/ui/settings'

describe('comparison settings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns independent defaults when storage is empty or malformed', () => {
    expect(loadComparisonSettings()).toEqual(DEFAULT_COMPARISON_SETTINGS)

    localStorage.setItem('boq-diff:comparison-settings', '{bad json')
    expect(loadComparisonSettings()).toEqual(DEFAULT_COMPARISON_SETTINGS)
  })

  it('normalizes thresholds, tolerances, ambiguity, and candidate limits', () => {
    expect(
      normalizeComparisonSettings({
        tolerances: { quantity: -2, unitPrice: Number.NaN, totalPrice: Number.POSITIVE_INFINITY },
        highConfidenceThreshold: 0.6,
        pendingThreshold: 0.9,
        ambiguityMargin: 0.4,
        maxCandidates: 100,
      }),
    ).toEqual({
      tolerances: { quantity: 0, unitPrice: 0.01, totalPrice: 0.01 },
      highConfidenceThreshold: 0.6,
      pendingThreshold: 0.6,
      ambiguityMargin: 0.2,
      maxCandidates: 50,
    })
  })

  it('persists the same normalized values used by matching and reports', () => {
    saveComparisonSettings({
      ...DEFAULT_COMPARISON_SETTINGS,
      highConfidenceThreshold: 0.55,
      pendingThreshold: 0.8,
      maxCandidates: 4.6,
    })

    expect(loadComparisonSettings()).toMatchObject({
      highConfidenceThreshold: 0.55,
      pendingThreshold: 0.55,
      maxCandidates: 5,
    })
  })
})
