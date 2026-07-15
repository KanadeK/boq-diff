import type { BoqRow } from './boq'
import type { AmountImpact, DiffStatus, FieldChanges, NumericTolerances } from './diff'

export type MatchType =
  'unique-code' | 'duplicate-code' | 'exact-features' | 'fuzzy' | 'manual' | 'unmatched'

export type ConfirmationState = 'automatic' | 'pending' | 'confirmed' | 'skipped'

export interface SimilarityBreakdown {
  itemName: number
  itemDescription: number
  unit: number
  itemCode: number
  weightedScore: number
}

export interface MatchCandidate {
  targetRow: BoqRow
  score: number
  fieldScores: SimilarityBreakdown
  reason: string
}

export interface ManualDecisionRecord {
  kind: 'confirm-match' | 'mark-removed' | 'skip'
  targetRowId: string | null
}

export interface MatchStateSnapshot {
  targetRow: BoqRow | null
  matchType: MatchType
  confidence: number
  matchReason: string
  confirmationState: ConfirmationState
  status: DiffStatus
}

export interface MatchResult {
  id: string
  baselineRow: BoqRow | null
  targetRow: BoqRow | null
  matchType: MatchType
  confidence: number
  matchReason: string
  confirmationState: ConfirmationState
  status: DiffStatus
  fieldChanges: FieldChanges
  amountImpact: AmountImpact
  candidates: readonly MatchCandidate[]
  manualDecision: ManualDecisionRecord | null
  preManualState: MatchStateSnapshot | null
}

export interface MatchingOptions {
  highConfidenceThreshold?: number
  pendingThreshold?: number
  ambiguityMargin?: number
  maxCandidates?: number
  maxDisplayedCandidates?: number
  tolerances?: Partial<NumericTolerances>
}

export type ManualDecision =
  { kind: 'confirm-match'; targetRowId: string } | { kind: 'mark-removed' } | { kind: 'skip' }
