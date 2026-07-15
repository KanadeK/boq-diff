import type { TotalPriceSource } from './boq'

export type DiffStatus = 'added' | 'removed' | 'changed' | 'unchanged' | 'pending'

export type DiffField =
  'itemCode' | 'itemName' | 'itemDescription' | 'unit' | 'quantity' | 'unitPrice' | 'totalPrice'

export type DiffValue = string | number | null

export type PercentageChangeReason =
  'calculated' | 'baseline-zero' | 'missing-value' | 'not-numeric'

export interface FieldChange {
  field: DiffField
  baselineValue: DiffValue
  targetValue: DiffValue
  changed: boolean
  absoluteChange: number | null
  percentageChange: number | null
  percentageChangeReason: PercentageChangeReason
  baselineTotalPriceSource?: TotalPriceSource
  targetTotalPriceSource?: TotalPriceSource
}

export type FieldChanges = Record<DiffField, FieldChange>

export interface NumericTolerances {
  quantity: number
  unitPrice: number
  totalPrice: number
}

export type AmountImpactState = 'confirmed' | 'pending' | 'unavailable'

export interface AmountImpact {
  value: number | null
  state: AmountImpactState
  includedInConfirmedTotal: boolean
  baselineEffectiveTotal: number | null
  targetEffectiveTotal: number | null
  reason: string
}

export interface EffectiveTotal {
  value: number | null
  source: TotalPriceSource
}

export interface DiffSummary {
  baselineItemCount: number
  targetItemCount: number
  addedCount: number
  removedCount: number
  changedCount: number
  unchangedCount: number
  pendingCount: number
  baselineTotal: number
  targetTotal: number
  baselineMissingTotalCount: number
  targetMissingTotalCount: number
  confirmedNetAmountImpact: number
  pendingAmountImpact: number
  unavailableAmountImpactCount: number
}
