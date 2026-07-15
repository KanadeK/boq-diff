export type SourceType = 'baseline' | 'target'

export type RowType = 'item' | 'summary' | 'section' | 'blank' | 'excluded'

export type ExclusionReason =
  | 'blank-row'
  | 'summary-row'
  | 'section-heading'
  | 'description-only'
  | 'missing-identity'
  | 'non-item-row'

export type TotalPriceSource = 'original' | 'calculated' | 'missing'

export interface NormalizedBoqFields {
  itemCode: string
  itemName: string
  itemDescription: string
  unit: string
}

export type RawCells = readonly unknown[] | Readonly<Record<string, unknown>>

export interface NumericParseIssue {
  field: 'quantity' | 'unitPrice' | 'totalPrice'
  status: 'invalid' | 'formula-unresolved'
  sourceRowNumber: number
}

export interface BoqRow {
  id: string
  sourceType: SourceType
  fileName: string
  sheetName: string
  /** One-based source worksheet row number. */
  sourceRowNumber: number
  itemCode: string
  itemName: string
  itemDescription: string
  unit: string
  quantity: number | null
  unitPrice: number | null
  totalPrice: number | null
  effectiveTotalPrice: number | null
  totalPriceSource: TotalPriceSource
  rawCells: RawCells
  normalizedFields: NormalizedBoqFields
  rowType: RowType
  exclusionReason: ExclusionReason | null
  numericParseIssues?: readonly NumericParseIssue[]
}

export interface ColumnMapping {
  /** One-based source worksheet row number, or null when not detected. */
  headerRow: number | null
  /** Column indexes are zero-based. */
  itemCodeColumn: number | null
  itemNameColumn: number | null
  itemDescriptionColumn: number | null
  unitColumn: number | null
  quantityColumn: number | null
  unitPriceColumn: number | null
  totalPriceColumn: number | null
}

export type ColumnMappingField = Exclude<keyof ColumnMapping, 'headerRow'>

export interface SourceMetadata {
  fileName: string
  sheetName: string
  columnMapping: ColumnMapping
}
