import ExcelJS from 'exceljs'
import type { Cell, Row, Worksheet } from 'exceljs'
import Papa from 'papaparse'

import {
  assertImportFileSize,
  BoqImportError,
  DATA_PREVIEW_ROWS,
  HEADER_SCAN_NON_EMPTY_ROWS,
  MAX_SHEET_DATA_ROWS,
  type CsvDialectMetadata,
  type ImportedCell,
  type ImportedRow,
  type ImportedSheetMetadata,
  type ImportedWorkbookMetadata,
  type ImportProgressStage,
  type ImportSourceType,
  type ParsedSheet,
  type ParseSheetOptions,
  type SheetScanRow,
  type SupportedImportFormat,
} from '../io/import/types'

export interface OpenWorkbookInput {
  workbookId: string
  sourceType: ImportSourceType
  fileName: string
  fileSize: number
  format: SupportedImportFormat
  bytes: ArrayBuffer
}

export type ParserProgressCallback = (
  stage: ImportProgressStage,
  progress: number,
  message: string,
) => void

interface WorkbookHandleBase {
  metadata: ImportedWorkbookMetadata
}

interface XlsxWorkbookHandle extends WorkbookHandleBase {
  format: 'xlsx'
  workbook: ExcelJS.Workbook
}

interface CsvWorkbookHandle extends WorkbookHandleBase {
  format: 'csv'
  rows: string[][]
}

export type ParsedWorkbookHandle = XlsxWorkbookHandle | CsvWorkbookHandle

const EMPTY_CELL: ImportedCell = Object.freeze({
  rawValue: null,
  displayText: '',
  kind: 'blank',
})

// Blank source rows are useful audit evidence, but a maliciously sparse sheet
// can span Excel's entire row range. Expand normal tables while keeping a hard
// memory bound; every non-empty row is always retained.
const MAX_EXPANDED_SOURCE_ROWS = MAX_SHEET_DATA_ROWS * 2

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSafeScalar(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    typeof value === 'boolean'
  )
}

function toDisplayString(value: string | number | boolean | null): string {
  if (value === null) return ''
  return String(value)
}

function richTextToString(value: unknown): string | null {
  if (!isRecord(value) || !Array.isArray(value.richText)) return null
  return value.richText
    .map((part) => {
      if (!isRecord(part)) return ''
      return typeof part.text === 'string' ? part.text : ''
    })
    .join('')
}

/**
 * ExcelJS exposes raw values but does not render every number format. The
 * narrow pattern below covers identifier formats such as 000000 without
 * pretending to be a complete Excel format engine.
 */
function displayWithLeadingZeroFormat(value: number, numberFormat: string): string | null {
  if (!Number.isInteger(value) || value < 0) return null
  const positiveSection = numberFormat.split(';', 1)[0]?.trim() ?? ''
  const unquoted = positiveSection.replace(/"[^"]*"/g, '').replace(/\\./g, '')
  if (!/^0+$/.test(unquoted)) return null
  return String(value).padStart(unquoted.length, '0')
}

function formulaText(value: Record<string, unknown>): string | undefined {
  if (typeof value.formula === 'string') return value.formula
  if (typeof value.sharedFormula === 'string') return value.sharedFormula
  return undefined
}

function serializeFormulaCell(cell: Cell, value: Record<string, unknown>): ImportedCell {
  const result = value.result
  const formula = formulaText(value)
  const numberFormat = cell.numFmt || undefined

  if (result instanceof Date) {
    return {
      rawValue: result.toISOString(),
      displayText: cell.text || result.toISOString(),
      kind: 'formula',
      ...(numberFormat ? { numberFormat } : {}),
      ...(formula ? { formula } : {}),
      formulaResultState: 'cached',
    }
  }

  if (isSafeScalar(result)) {
    const leadingZeroText =
      typeof result === 'number' && numberFormat
        ? displayWithLeadingZeroFormat(result, numberFormat)
        : null
    const displayText = cell.text || toDisplayString(result)
    return {
      rawValue: result,
      displayText: leadingZeroText ?? displayText,
      kind: 'formula',
      ...(numberFormat ? { numberFormat } : {}),
      ...(formula ? { formula } : {}),
      formulaResultState: 'cached',
    }
  }

  const resultIsError = isRecord(result) && typeof result.error === 'string'
  return {
    rawValue: null,
    displayText: '',
    kind: 'formula',
    ...(numberFormat ? { numberFormat } : {}),
    ...(formula ? { formula } : {}),
    formulaResultState: resultIsError ? 'error' : 'missing',
  }
}

export function serializeExcelCell(cell: Cell): ImportedCell {
  const value: unknown = cell.value
  const numberFormat = cell.numFmt || undefined

  if (value === null || value === undefined) return { ...EMPTY_CELL }

  if (isRecord(value) && ('formula' in value || 'sharedFormula' in value)) {
    return serializeFormulaCell(cell, value)
  }

  if (value instanceof Date) {
    return {
      rawValue: value.toISOString(),
      displayText: cell.text || value.toISOString(),
      kind: 'date',
      ...(numberFormat ? { numberFormat } : {}),
    }
  }

  if (typeof value === 'number') {
    const displayText = cell.text || String(value)
    return {
      rawValue: Number.isFinite(value) ? value : null,
      displayText:
        (numberFormat ? displayWithLeadingZeroFormat(value, numberFormat) : null) ?? displayText,
      kind: Number.isFinite(value) ? 'number' : 'error',
      ...(numberFormat ? { numberFormat } : {}),
    }
  }

  if (typeof value === 'string') {
    return {
      rawValue: value,
      displayText: cell.text || value,
      kind: 'text',
      ...(numberFormat ? { numberFormat } : {}),
    }
  }

  if (typeof value === 'boolean') {
    return {
      rawValue: value,
      displayText: cell.text || String(value),
      kind: 'boolean',
      ...(numberFormat ? { numberFormat } : {}),
    }
  }

  const richText = richTextToString(value)
  if (richText !== null) {
    return {
      rawValue: richText,
      displayText: richText,
      kind: 'text',
      ...(numberFormat ? { numberFormat } : {}),
    }
  }

  if (isRecord(value) && typeof value.text === 'string') {
    return {
      rawValue: value.text,
      displayText: value.text,
      kind: 'text',
      ...(numberFormat ? { numberFormat } : {}),
    }
  }

  return {
    rawValue: null,
    displayText: cell.text || '',
    kind: 'error',
    ...(numberFormat ? { numberFormat } : {}),
  }
}

function isCellEmpty(cell: ImportedCell): boolean {
  if (cell.kind === 'formula') return false
  return cell.rawValue === null && cell.displayText.trim() === ''
}

function trimTrailingEmptyCells(cells: ImportedCell[]): ImportedCell[] {
  let length = cells.length
  while (length > 0 && isCellEmpty(cells[length - 1] ?? EMPTY_CELL)) length -= 1
  return cells.slice(0, length)
}

export function serializeExcelRow(row: Row): ImportedRow {
  const cells: ImportedCell[] = []
  const finalColumn = Math.max(row.cellCount, row.worksheet.columnCount)
  for (let columnNumber = 1; columnNumber <= finalColumn; columnNumber += 1) {
    cells.push(serializeExcelCell(row.getCell(columnNumber)))
  }
  return {
    sourceRowNumber: row.number,
    cells: trimTrailingEmptyCells(cells),
  }
}

function nonEmptyCellCount(row: ImportedRow): number {
  return row.cells.reduce((count, cell) => count + (isCellEmpty(cell) ? 0 : 1), 0)
}

function worksheetVisibility(worksheet: Worksheet): ImportedSheetMetadata['visibility'] {
  if (worksheet.state === 'hidden') return 'hidden'
  if (worksheet.state === 'veryHidden') return 'veryHidden'
  return 'visible'
}

function scanExcelSheet(worksheet: Worksheet, index: number): ImportedSheetMetadata {
  const scanRows: SheetScanRow[] = []
  let nonEmptyRowCount = 0
  let firstNonEmptyRowNumber: number | null = null
  let lastNonEmptyRowNumber: number | null = null

  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const importedRow = serializeExcelRow(row)
    const cellCount = nonEmptyCellCount(importedRow)
    if (cellCount === 0) return

    nonEmptyRowCount += 1
    firstNonEmptyRowNumber ??= row.number
    lastNonEmptyRowNumber = row.number
    if (scanRows.length < HEADER_SCAN_NON_EMPTY_ROWS) {
      scanRows.push({ ...importedRow, nonEmptyCellCount: cellCount })
    }
  })

  return {
    name: worksheet.name,
    index,
    visibility: worksheetVisibility(worksheet),
    declaredRowCount: worksheet.rowCount,
    declaredColumnCount: worksheet.columnCount,
    nonEmptyRowCount,
    firstNonEmptyRowNumber,
    lastNonEmptyRowNumber,
    potentiallyExceedsDataRowLimit:
      nonEmptyRowCount > MAX_SHEET_DATA_ROWS + HEADER_SCAN_NON_EMPTY_ROWS,
    scanRows,
  }
}

function decodeCsv(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes)
  if (view.length >= 2 && view[0] === 0xff && view[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(view.subarray(2))
  }
  if (view.length >= 2 && view[0] === 0xfe && view[1] === 0xff) {
    const swapped = new Uint8Array(view.length - 2)
    for (let index = 2; index + 1 < view.length; index += 2) {
      swapped[index - 2] = view[index + 1] ?? 0
      swapped[index - 1] = view[index] ?? 0
    }
    return new TextDecoder('utf-16le').decode(swapped)
  }
  const offset =
    view.length >= 3 && view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf ? 3 : 0
  return new TextDecoder('utf-8').decode(view.subarray(offset))
}

function csvCell(value: string): ImportedCell {
  return value === ''
    ? { ...EMPTY_CELL }
    : {
        rawValue: value,
        displayText: value,
        kind: 'text',
      }
}

function serializeCsvRow(values: string[], sourceRowNumber: number): ImportedRow {
  return {
    sourceRowNumber,
    cells: trimTrailingEmptyCells(values.map(csvCell)),
  }
}

function csvSheetName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.csv$/i, '').trim() || 'CSV数据'
  return withoutExtension.replace(/[\\/?*\[\]:]/g, '_').slice(0, 31) || 'CSV数据'
}

function scanCsvRows(rows: string[][], sheetName: string): ImportedSheetMetadata {
  const scanRows: SheetScanRow[] = []
  let nonEmptyRowCount = 0
  let firstNonEmptyRowNumber: number | null = null
  let lastNonEmptyRowNumber: number | null = null
  let declaredColumnCount = 0

  rows.forEach((values, index) => {
    declaredColumnCount = Math.max(declaredColumnCount, values.length)
    const row = serializeCsvRow(values, index + 1)
    const cellCount = nonEmptyCellCount(row)
    if (cellCount === 0) return
    nonEmptyRowCount += 1
    firstNonEmptyRowNumber ??= index + 1
    lastNonEmptyRowNumber = index + 1
    if (scanRows.length < HEADER_SCAN_NON_EMPTY_ROWS) {
      scanRows.push({ ...row, nonEmptyCellCount: cellCount })
    }
  })

  return {
    name: sheetName,
    index: 0,
    visibility: 'visible',
    declaredRowCount: rows.length,
    declaredColumnCount,
    nonEmptyRowCount,
    firstNonEmptyRowNumber,
    lastNonEmptyRowNumber,
    potentiallyExceedsDataRowLimit:
      nonEmptyRowCount > MAX_SHEET_DATA_ROWS + HEADER_SCAN_NON_EMPTY_ROWS,
    scanRows,
  }
}

function csvWarningMessages(errors: Papa.ParseError[]): string[] {
  const seen = new Set<string>()
  for (const error of errors) {
    const rowLabel = typeof error.row === 'number' ? `（第 ${String(error.row + 1)} 行）` : ''
    seen.add(`${error.message}${rowLabel}`)
  }
  return [...seen]
}

function parseCsv(bytes: ArrayBuffer): {
  rows: string[][]
  dialect: CsvDialectMetadata
} {
  const text = decodeCsv(bytes)
  const result = Papa.parse<string[]>(text, {
    dynamicTyping: false,
    skipEmptyLines: false,
  })

  const rows = result.data.map((row) => [...row])
  const warnings = csvWarningMessages(result.errors)
  return {
    rows,
    dialect: {
      delimiter: result.meta.delimiter || ',',
      linebreak: result.meta.linebreak || '',
      warnings,
    },
  }
}

export async function openImportedWorkbook(
  input: OpenWorkbookInput,
  onProgress?: ParserProgressCallback,
): Promise<ParsedWorkbookHandle> {
  onProgress?.('validating', 0.05, '正在检查文件…')
  assertImportFileSize(input.fileName, input.fileSize)
  assertImportFileSize(input.fileName, input.bytes.byteLength)

  if (input.format === 'csv') {
    onProgress?.('opening-workbook', 0.35, '正在解析 CSV…')
    const parsed = parseCsv(input.bytes)
    onProgress?.('scanning-sheets', 0.75, '正在扫描标题区域…')
    const sheet = scanCsvRows(parsed.rows, csvSheetName(input.fileName))
    const metadata: ImportedWorkbookMetadata = {
      workbookId: input.workbookId,
      sourceType: input.sourceType,
      fileName: input.fileName,
      fileSize: input.fileSize,
      format: 'csv',
      sheetCount: 1,
      sheets: [sheet],
      csvDialect: parsed.dialect,
      warnings: parsed.dialect.warnings,
    }
    onProgress?.('complete', 1, 'CSV 解析完成。')
    return { format: 'csv', rows: parsed.rows, metadata }
  }

  onProgress?.('opening-workbook', 0.25, '正在解析 Excel 工作簿…')
  const workbook = new ExcelJS.Workbook()
  try {
    const excelInput = new Uint8Array(input.bytes) as unknown as Parameters<
      typeof workbook.xlsx.load
    >[0]
    await workbook.xlsx.load(excelInput, {
      ignoreNodes: ['dataValidations', 'extLst', 'drawing', 'picture'],
    })
  } catch {
    throw new BoqImportError({
      code: 'INVALID_FILE',
      message: '无法读取该 Excel 文件。请确认文件未损坏，且格式为有效的 .xlsx。',
      details: { fileName: input.fileName },
    })
  }

  onProgress?.('scanning-sheets', 0.7, '正在扫描工作表和标题区域…')
  const sheets = workbook.worksheets.map((worksheet, index) => scanExcelSheet(worksheet, index))
  if (sheets.length === 0) {
    throw new BoqImportError({
      code: 'INVALID_FILE',
      message: '工作簿中没有可读取的工作表。',
      details: { fileName: input.fileName },
    })
  }

  const metadata: ImportedWorkbookMetadata = {
    workbookId: input.workbookId,
    sourceType: input.sourceType,
    fileName: input.fileName,
    fileSize: input.fileSize,
    format: 'xlsx',
    sheetCount: sheets.length,
    sheets,
    warnings: [],
  }
  onProgress?.('complete', 1, 'Excel 工作簿解析完成。')
  return { format: 'xlsx', workbook, metadata }
}

function assertHeaderRow(headerRow: number): void {
  if (!Number.isSafeInteger(headerRow) || headerRow < 1) {
    throw new BoqImportError({
      code: 'INVALID_FILE',
      message: '标题行号无效，请重新选择标题行。',
      details: { headerRow },
    })
  }
}

function assertDataRowLimit(sheetName: string, rowCount: number): void {
  if (rowCount <= MAX_SHEET_DATA_ROWS) return
  throw new BoqImportError({
    code: 'SHEET_ROW_LIMIT_EXCEEDED',
    message: `工作表“${sheetName}”包含 ${rowCount.toLocaleString('zh-CN')} 条有效数据，超过 30,000 行限制。`,
    details: { sheetName, rowCount, maxRows: MAX_SHEET_DATA_ROWS },
  })
}

function metadataSheet(handle: ParsedWorkbookHandle, sheetName: string): ImportedSheetMetadata {
  const sheet = handle.metadata.sheets.find((candidate) => candidate.name === sheetName)
  if (!sheet) {
    throw new BoqImportError({
      code: 'SHEET_NOT_FOUND',
      message: `找不到工作表“${sheetName}”，请重新选择。`,
      details: { sheetName },
    })
  }
  return sheet
}

function buildParsedSheet(
  handle: ParsedWorkbookHandle,
  sheet: ImportedSheetMetadata,
  headerRow: number,
  headerCells: ImportedCell[],
  rows: ImportedRow[],
  additionalWarnings: readonly string[] = [],
): ParsedSheet {
  const nonEmptyRows = rows.filter((row) => nonEmptyCellCount(row) > 0)
  assertDataRowLimit(sheet.name, nonEmptyRows.length)
  return {
    workbookId: handle.metadata.workbookId,
    sourceType: handle.metadata.sourceType,
    fileName: handle.metadata.fileName,
    fileSize: handle.metadata.fileSize,
    format: handle.metadata.format,
    sheet,
    headerRow,
    headerCells,
    rows,
    previewRows: nonEmptyRows.slice(0, DATA_PREVIEW_ROWS),
    effectiveDataRowCount: nonEmptyRows.length,
    warnings: [...handle.metadata.warnings, ...additionalWarnings],
  }
}

function sparseSheetWarning(sheetName: string, omittedBlankRows: number): string {
  return `工作表“${sheetName}”的已用区域跨度很大；为避免浏览器内存占用过高，未展开 ${String(omittedBlankRows)} 个完全空白行，所有非空行均已保留。`
}

function parseXlsxSheet(
  handle: XlsxWorkbookHandle,
  sheet: ImportedSheetMetadata,
  headerRow: number,
): ParsedSheet {
  const worksheet = handle.workbook.getWorksheet(sheet.name)
  if (!worksheet) {
    throw new BoqImportError({
      code: 'SHEET_NOT_FOUND',
      message: `找不到工作表“${sheet.name}”，请重新选择。`,
      details: { sheetName: sheet.name },
    })
  }

  const headerCells = serializeExcelRow(worksheet.getRow(headerRow)).cells
  const lastRowNumber = Math.max(headerRow, sheet.lastNonEmptyRowNumber ?? headerRow)
  const sourceRowSpan = lastRowNumber - headerRow
  const warnings: string[] = []
  let rows: ImportedRow[]

  if (sourceRowSpan <= MAX_EXPANDED_SOURCE_ROWS) {
    rows = []
    for (let rowNumber = headerRow + 1; rowNumber <= lastRowNumber; rowNumber += 1) {
      rows.push(serializeExcelRow(worksheet.getRow(rowNumber)))
    }
  } else {
    rows = []
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      if (row.number <= headerRow) return
      const imported = serializeExcelRow(row)
      if (nonEmptyCellCount(imported) > 0) rows.push(imported)
    })
    const omittedBlankRows = Math.max(0, sourceRowSpan - rows.length)
    warnings.push(sparseSheetWarning(sheet.name, omittedBlankRows))
  }
  return buildParsedSheet(handle, sheet, headerRow, headerCells, rows, warnings)
}

function parseCsvSheet(
  handle: CsvWorkbookHandle,
  sheet: ImportedSheetMetadata,
  headerRow: number,
): ParsedSheet {
  const headerValues = handle.rows[headerRow - 1] ?? []
  const headerCells = serializeCsvRow(headerValues, headerRow).cells
  let rows: ImportedRow[] = []
  for (let index = headerRow; index < handle.rows.length; index += 1) {
    const row = serializeCsvRow(handle.rows[index] ?? [], index + 1)
    rows.push(row)
  }
  const warnings: string[] = []
  if (rows.length > MAX_EXPANDED_SOURCE_ROWS) {
    const nonEmptyRows = rows.filter((row) => nonEmptyCellCount(row) > 0)
    const omittedBlankRows = rows.length - nonEmptyRows.length
    rows = nonEmptyRows
    warnings.push(sparseSheetWarning(sheet.name, omittedBlankRows))
  }
  return buildParsedSheet(handle, sheet, headerRow, headerCells, rows, warnings)
}

export function parseImportedSheet(
  handle: ParsedWorkbookHandle,
  sheetName: string,
  options: ParseSheetOptions,
  onProgress?: ParserProgressCallback,
): ParsedSheet {
  assertHeaderRow(options.headerRow)
  const sheet = metadataSheet(handle, sheetName)
  onProgress?.('reading-sheet', 0.15, `正在读取工作表“${sheetName}”…`)
  const result =
    handle.format === 'xlsx'
      ? parseXlsxSheet(handle, sheet, options.headerRow)
      : parseCsvSheet(handle, sheet, options.headerRow)
  onProgress?.('complete', 1, '工作表读取完成。')
  return result
}
