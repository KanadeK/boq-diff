import type {
  BoqRow,
  ColumnMapping,
  ExclusionReason,
  SourceMetadata,
  TotalPriceSource,
} from './boq'
import type { DiffStatus, DiffSummary, NumericTolerances } from './diff'
import type { ConfirmationState, MatchResult, MatchType } from './matching'

export interface ReportSourceMetadata extends SourceMetadata {
  itemCount: number
  effectiveTotal: number
  missingTotalCount: number
}

export interface ReportSummaryData {
  baseline: ReportSourceMetadata
  target: ReportSourceMetadata
  comparedAt: string
  countsAndAmounts: DiffSummary
  disclaimer: string
}

export interface ReportDetailRow {
  id: string
  status: DiffStatus
  matchType: MatchType
  confidence: number
  matchReason: string
  confirmationState: ConfirmationState
  baselineSourceRowNumber: number | null
  targetSourceRowNumber: number | null
  baselineItemCode: string
  targetItemCode: string
  baselineItemName: string
  targetItemName: string
  baselineItemDescription: string
  targetItemDescription: string
  baselineUnit: string
  targetUnit: string
  baselineQuantity: number | null
  targetQuantity: number | null
  quantityChange: number | null
  quantityPercentageChange: number | null
  baselineUnitPrice: number | null
  targetUnitPrice: number | null
  unitPriceChange: number | null
  unitPricePercentageChange: number | null
  baselineTotalPrice: number | null
  targetTotalPrice: number | null
  baselineTotalPriceSource: TotalPriceSource
  targetTotalPriceSource: TotalPriceSource
  totalPriceChange: number | null
  totalPricePercentageChange: number | null
  amountImpact: number | null
  manuallyConfirmed: boolean
  note: string
}

export interface ReportExcludedRow {
  sourceType: BoqRow['sourceType']
  fileName: string
  sheetName: string
  sourceRowNumber: number
  rowType: BoqRow['rowType']
  exclusionReason: ExclusionReason
  itemCode: string
  itemName: string
  itemDescription: string
  unit: string
  rawCells: BoqRow['rawCells']
}

export interface ReportParameterRow {
  key: string
  label: string
  value: string | number | boolean | null
}

export interface ReportWorkbookData {
  summary: ReportSummaryData
  detailRows: readonly ReportDetailRow[]
  addedRows: readonly ReportDetailRow[]
  removedRows: readonly ReportDetailRow[]
  changedRows: readonly ReportDetailRow[]
  pendingRows: readonly ReportDetailRow[]
  excludedRows: readonly ReportExcludedRow[]
  parameters: readonly ReportParameterRow[]
}

export type ReportData = ReportWorkbookData

export interface BuildReportDataInput {
  baseline: { fileName: string; sheetName: string; columnMapping: ColumnMapping }
  target: { fileName: string; sheetName: string; columnMapping: ColumnMapping }
  results: readonly MatchResult[]
  excludedRows?: readonly BoqRow[]
  tolerances?: Partial<NumericTolerances>
  matchingOptions?: {
    highConfidenceThreshold?: number
    pendingThreshold?: number
    ambiguityMargin?: number
    maxCandidates?: number
  }
  comparedAt?: Date | string
  disclaimer?: string
}
