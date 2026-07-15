import ExcelJS from 'exceljs'

import { buildReportData, sanitizeWorksheetName } from '../report'
import type {
  BuildReportDataInput,
  ColumnMapping,
  ConfirmationState,
  DiffStatus,
  ExclusionReason,
  MatchType,
  ReportDetailRow,
  ReportExcludedRow,
  ReportWorkbookData,
  RowType,
  TotalPriceSource,
} from '../../types'

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const COLORS = {
  teal: 'FF0F766E',
  tealDark: 'FF0F3D3E',
  tealPale: 'FFE8F3F1',
  slate: 'FF334155',
  muted: 'FF64748B',
  border: 'FFD6E0DE',
  white: 'FFFFFFFF',
  added: 'FFEAF6EC',
  removed: 'FFFCECEC',
  changed: 'FFFFF7D6',
  pending: 'FFFFF0DD',
} as const

const STATUS_LABELS: Readonly<Record<DiffStatus, string>> = {
  added: '新增',
  removed: '删除',
  changed: '修改',
  unchanged: '未变化',
  pending: '待确认',
}

const MATCH_TYPE_LABELS: Readonly<Record<MatchType, string>> = {
  'unique-code': '唯一编码匹配',
  'duplicate-code': '重复编码消歧',
  'exact-features': '精确特征匹配',
  fuzzy: '模糊候选匹配',
  manual: '人工匹配',
  unmatched: '未匹配',
}

const CONFIRMATION_LABELS: Readonly<Record<ConfirmationState, string>> = {
  automatic: '自动确认',
  pending: '待确认',
  confirmed: '人工确认',
  skipped: '已跳过',
}

const TOTAL_SOURCE_LABELS: Readonly<Record<TotalPriceSource, string>> = {
  original: '源文件原值',
  calculated: '计算值',
  missing: '无法计算',
}

const ROW_TYPE_LABELS: Readonly<Record<RowType, string>> = {
  item: '清单项目',
  summary: '合计行',
  section: '章节标题',
  blank: '空白行',
  excluded: '未参与行',
}

const EXCLUSION_LABELS: Readonly<Record<ExclusionReason, string>> = {
  'blank-row': '完全空白行',
  'summary-row': '合计、小计或汇总行',
  'section-heading': '章节标题行',
  'description-only': '仅含名称或说明，缺少编码、单位、工程量和价格',
  'missing-identity': '缺少项目编码、名称和项目特征',
  'non-item-row': '非清单项目行',
}

type DetailKey = keyof ReportDetailRow

interface DetailColumnDefinition {
  key: DetailKey
  header: string
  width: number
  numberFormat?: string
  align?: 'left' | 'center' | 'right'
}

const DETAIL_COLUMNS: readonly DetailColumnDefinition[] = [
  { key: 'status', header: '差异状态', width: 12, align: 'center' },
  { key: 'matchType', header: '匹配方式', width: 18, align: 'center' },
  { key: 'confidence', header: '可信度', width: 12, numberFormat: '0.0%', align: 'right' },
  { key: 'matchReason', header: '匹配原因', width: 34 },
  {
    key: 'baselineSourceRowNumber',
    header: '基准版来源行号',
    width: 16,
    numberFormat: '0',
    align: 'right',
  },
  {
    key: 'targetSourceRowNumber',
    header: '对比版来源行号',
    width: 16,
    numberFormat: '0',
    align: 'right',
  },
  { key: 'baselineItemCode', header: '基准项目编码', width: 18 },
  { key: 'targetItemCode', header: '对比项目编码', width: 18 },
  { key: 'baselineItemName', header: '基准项目名称', width: 24 },
  { key: 'targetItemName', header: '对比项目名称', width: 24 },
  { key: 'baselineItemDescription', header: '基准项目特征', width: 42 },
  { key: 'targetItemDescription', header: '对比项目特征', width: 42 },
  { key: 'baselineUnit', header: '基准单位', width: 12, align: 'center' },
  { key: 'targetUnit', header: '对比单位', width: 12, align: 'center' },
  {
    key: 'baselineQuantity',
    header: '基准工程量',
    width: 16,
    numberFormat: '#,##0.000000',
    align: 'right',
  },
  {
    key: 'targetQuantity',
    header: '对比工程量',
    width: 16,
    numberFormat: '#,##0.000000',
    align: 'right',
  },
  {
    key: 'quantityChange',
    header: '工程量变化',
    width: 16,
    numberFormat: '#,##0.000000;[Red]-#,##0.000000;—',
    align: 'right',
  },
  {
    key: 'quantityPercentageChange',
    header: '工程量变化率',
    width: 16,
    numberFormat: '0.00%;[Red]-0.00%;—',
    align: 'right',
  },
  {
    key: 'baselineUnitPrice',
    header: '基准综合单价',
    width: 18,
    numberFormat: '#,##0.00',
    align: 'right',
  },
  {
    key: 'targetUnitPrice',
    header: '对比综合单价',
    width: 18,
    numberFormat: '#,##0.00',
    align: 'right',
  },
  {
    key: 'unitPriceChange',
    header: '综合单价变化',
    width: 18,
    numberFormat: '#,##0.00;[Red]-#,##0.00;—',
    align: 'right',
  },
  {
    key: 'unitPricePercentageChange',
    header: '综合单价变化率',
    width: 18,
    numberFormat: '0.00%;[Red]-0.00%;—',
    align: 'right',
  },
  {
    key: 'baselineTotalPrice',
    header: '基准合价',
    width: 18,
    numberFormat: '#,##0.00',
    align: 'right',
  },
  { key: 'baselineTotalPriceSource', header: '基准合价来源', width: 16, align: 'center' },
  {
    key: 'targetTotalPrice',
    header: '对比合价',
    width: 18,
    numberFormat: '#,##0.00',
    align: 'right',
  },
  { key: 'targetTotalPriceSource', header: '对比合价来源', width: 16, align: 'center' },
  {
    key: 'totalPriceChange',
    header: '合价变化',
    width: 18,
    numberFormat: '#,##0.00;[Red]-#,##0.00;—',
    align: 'right',
  },
  {
    key: 'totalPricePercentageChange',
    header: '合价变化率',
    width: 16,
    numberFormat: '0.00%;[Red]-0.00%;—',
    align: 'right',
  },
  {
    key: 'amountImpact',
    header: '金额影响',
    width: 18,
    numberFormat: '#,##0.00;[Red]-#,##0.00;—',
    align: 'right',
  },
  { key: 'manuallyConfirmed', header: '是否经过人工确认', width: 18, align: 'center' },
  { key: 'confirmationState', header: '确认状态', width: 14, align: 'center' },
  { key: 'note', header: '备注', width: 34 },
]

function excelColumnName(index: number): string {
  let current = index + 1
  let result = ''
  while (current > 0) {
    current -= 1
    result = String.fromCharCode(65 + (current % 26)) + result
    current = Math.floor(current / 26)
  }
  return result
}

function mappingText(mapping: ColumnMapping): string {
  const field = (label: string, column: number | null): string =>
    `${label}=${column === null ? '未映射' : excelColumnName(column)}`
  return [
    `标题行=${mapping.headerRow === null ? '未识别' : String(mapping.headerRow)}`,
    field('项目编码', mapping.itemCodeColumn),
    field('项目名称', mapping.itemNameColumn),
    field('项目特征', mapping.itemDescriptionColumn),
    field('单位', mapping.unitColumn),
    field('工程量', mapping.quantityColumn),
    field('综合单价', mapping.unitPriceColumn),
    field('合价', mapping.totalPriceColumn),
  ].join('；')
}

function statusFill(status: DiffStatus): string | null {
  if (status === 'added') return COLORS.added
  if (status === 'removed') return COLORS.removed
  if (status === 'changed') return COLORS.changed
  if (status === 'pending') return COLORS.pending
  return null
}

function formatHeader(row: ExcelJS.Row): void {
  row.height = 32
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.teal } }
    cell.font = { bold: true, color: { argb: COLORS.white }, size: 10 }
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    cell.border = {
      bottom: { style: 'thin', color: { argb: COLORS.tealDark } },
    }
  })
}

function configureTableSheet(worksheet: ExcelJS.Worksheet, columnCount: number): void {
  worksheet.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }]
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columnCount },
  }
  worksheet.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  }
  worksheet.properties.defaultRowHeight = 20
}

function detailValues(row: ReportDetailRow): Record<DetailKey, ExcelJS.CellValue> {
  return {
    id: row.id,
    status: STATUS_LABELS[row.status],
    matchType: MATCH_TYPE_LABELS[row.matchType],
    confidence: row.confidence,
    matchReason: row.matchReason,
    confirmationState: CONFIRMATION_LABELS[row.confirmationState],
    baselineSourceRowNumber: row.baselineSourceRowNumber,
    targetSourceRowNumber: row.targetSourceRowNumber,
    baselineItemCode: row.baselineItemCode,
    targetItemCode: row.targetItemCode,
    baselineItemName: row.baselineItemName,
    targetItemName: row.targetItemName,
    baselineItemDescription: row.baselineItemDescription,
    targetItemDescription: row.targetItemDescription,
    baselineUnit: row.baselineUnit,
    targetUnit: row.targetUnit,
    baselineQuantity: row.baselineQuantity,
    targetQuantity: row.targetQuantity,
    quantityChange: row.quantityChange,
    quantityPercentageChange: row.quantityPercentageChange,
    baselineUnitPrice: row.baselineUnitPrice,
    targetUnitPrice: row.targetUnitPrice,
    unitPriceChange: row.unitPriceChange,
    unitPricePercentageChange: row.unitPricePercentageChange,
    baselineTotalPrice: row.baselineTotalPrice,
    targetTotalPrice: row.targetTotalPrice,
    baselineTotalPriceSource: TOTAL_SOURCE_LABELS[row.baselineTotalPriceSource],
    targetTotalPriceSource: TOTAL_SOURCE_LABELS[row.targetTotalPriceSource],
    totalPriceChange: row.totalPriceChange,
    totalPricePercentageChange: row.totalPricePercentageChange,
    amountImpact: row.amountImpact,
    manuallyConfirmed: row.manuallyConfirmed ? '是' : '否',
    note: row.note,
  }
}

function addDetailSheet(
  workbook: ExcelJS.Workbook,
  requestedName: string,
  rows: readonly ReportDetailRow[],
  usedNames: Set<string>,
): ExcelJS.Worksheet {
  const name = sanitizeWorksheetName(requestedName, usedNames)
  usedNames.add(name)
  const worksheet = workbook.addWorksheet(name)
  worksheet.columns = DETAIL_COLUMNS.map((column) => ({
    key: column.key,
    header: column.header,
    width: column.width,
    style: {
      alignment: {
        vertical: 'top',
        horizontal: column.align ?? 'left',
        wrapText: true,
      },
      ...(column.numberFormat ? { numFmt: column.numberFormat } : {}),
    },
  }))
  configureTableSheet(worksheet, DETAIL_COLUMNS.length)
  formatHeader(worksheet.getRow(1))

  rows.forEach((source) => {
    const row = worksheet.addRow(detailValues(source))
    row.height = 32
    const fill = statusFill(source.status)
    if (fill) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }
      })
    }
  })
  return worksheet
}

function addSectionRow(worksheet: ExcelJS.Worksheet, rowNumber: number, title: string): void {
  worksheet.mergeCells(rowNumber, 1, rowNumber, 4)
  const cell = worksheet.getCell(rowNumber, 1)
  cell.value = title
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.tealPale } }
  cell.font = { bold: true, color: { argb: COLORS.tealDark } }
  cell.alignment = { vertical: 'middle', horizontal: 'left' }
  worksheet.getRow(rowNumber).height = 24
}

function comparisonDate(value: string): Date | string {
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) ? parsed : value
}

function addSummarySheet(
  workbook: ExcelJS.Workbook,
  data: ReportWorkbookData,
  usedNames: Set<string>,
): ExcelJS.Worksheet {
  const name = sanitizeWorksheetName('差异汇总', usedNames)
  usedNames.add(name)
  const worksheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
  worksheet.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }]
  worksheet.columns = [{ width: 23 }, { width: 42 }, { width: 23 }, { width: 42 }]
  worksheet.mergeCells('A1:D1')
  worksheet.getCell('A1').value = 'BOQ Diff 清单差异复核报告'
  worksheet.getCell('A1').font = { bold: true, size: 18, color: { argb: COLORS.white } }
  worksheet.getCell('A1').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: COLORS.teal },
  }
  worksheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' }
  worksheet.getRow(1).height = 34

  addSectionRow(worksheet, 3, '来源信息')
  worksheet.addRow([
    '基准版文件',
    data.summary.baseline.fileName,
    '对比版文件',
    data.summary.target.fileName,
  ])
  worksheet.addRow([
    '基准版工作表',
    data.summary.baseline.sheetName,
    '对比版工作表',
    data.summary.target.sheetName,
  ])
  worksheet.addRow([
    '有效清单项',
    data.summary.baseline.itemCount,
    '有效清单项',
    data.summary.target.itemCount,
  ])
  worksheet.addRow([
    '无法计算合价项',
    data.summary.baseline.missingTotalCount,
    '无法计算合价项',
    data.summary.target.missingTotalCount,
  ])

  addSectionRow(worksheet, 9, '比较结果')
  const counts = data.summary.countsAndAmounts
  worksheet.addRow([
    '比较时间',
    comparisonDate(data.summary.comparedAt),
    '待确认数量',
    counts.pendingCount,
  ])
  worksheet.addRow(['新增数量', counts.addedCount, '删除数量', counts.removedCount])
  worksheet.addRow(['修改数量', counts.changedCount, '未变化数量', counts.unchangedCount])
  worksheet.addRow([
    '基准版总额',
    data.summary.baseline.effectiveTotal,
    '对比版总额',
    data.summary.target.effectiveTotal,
  ])
  worksheet.addRow([
    '已确认净金额影响',
    counts.confirmedNetAmountImpact,
    '待确认金额',
    counts.pendingAmountImpact,
  ])
  worksheet.addRow(['金额影响无法计算项', counts.unavailableAmountImpactCount, '', ''])

  addSectionRow(worksheet, 17, '字段映射')
  const baselineMappingRow = worksheet.addRow([
    '基准版字段映射',
    mappingText(data.summary.baseline.columnMapping),
  ])
  worksheet.mergeCells(baselineMappingRow.number, 2, baselineMappingRow.number, 4)
  const targetMappingRow = worksheet.addRow([
    '对比版字段映射',
    mappingText(data.summary.target.columnMapping),
  ])
  worksheet.mergeCells(targetMappingRow.number, 2, targetMappingRow.number, 4)

  addSectionRow(worksheet, 21, '免责声明')
  const disclaimerRow = worksheet.addRow(['说明', data.summary.disclaimer])
  worksheet.mergeCells(disclaimerRow.number, 2, disclaimerRow.number, 4)
  disclaimerRow.height = 54

  for (let rowNumber = 4; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber)
    row.alignment = { vertical: 'top', wrapText: true }
    for (const column of [1, 3]) {
      const cell = row.getCell(column)
      if (cell.value !== null && cell.value !== '') {
        cell.font = { bold: true, color: { argb: COLORS.slate } }
      }
    }
  }
  worksheet.getCell('B10').numFmt = 'yyyy-mm-dd hh:mm'
  for (const address of ['B13', 'D13', 'B14', 'D14']) worksheet.getCell(address).numFmt = '#,##0.00'
  return worksheet
}

function stringifyRawCells(rawCells: ReportExcludedRow['rawCells']): string {
  try {
    const value = JSON.stringify(rawCells)
    if (value.length <= 30_000) return value
    return `${value.slice(0, 29_997)}…`
  } catch {
    return '[无法序列化的原始单元格]'
  }
}

function addExcludedSheet(
  workbook: ExcelJS.Workbook,
  rows: readonly ReportExcludedRow[],
  usedNames: Set<string>,
): ExcelJS.Worksheet {
  const name = sanitizeWorksheetName('未参与行', usedNames)
  usedNames.add(name)
  const worksheet = workbook.addWorksheet(name)
  worksheet.columns = [
    { key: 'sourceType', header: '来源版本', width: 12 },
    { key: 'fileName', header: '源文件名', width: 28 },
    { key: 'sheetName', header: '源工作表名', width: 24 },
    { key: 'sourceRowNumber', header: '来源行号', width: 14 },
    { key: 'rowType', header: '行类型', width: 14 },
    { key: 'exclusionReason', header: '未参与原因', width: 34 },
    { key: 'itemCode', header: '项目编码', width: 18 },
    { key: 'itemName', header: '项目名称', width: 24 },
    { key: 'itemDescription', header: '项目特征', width: 42 },
    { key: 'unit', header: '单位', width: 12 },
    { key: 'rawCells', header: '原始单元格', width: 60 },
  ]
  configureTableSheet(worksheet, worksheet.columnCount)
  formatHeader(worksheet.getRow(1))
  rows.forEach((source) => {
    const row = worksheet.addRow({
      sourceType: source.sourceType === 'baseline' ? '基准版' : '对比版',
      fileName: source.fileName,
      sheetName: source.sheetName,
      sourceRowNumber: source.sourceRowNumber,
      rowType: ROW_TYPE_LABELS[source.rowType],
      exclusionReason: EXCLUSION_LABELS[source.exclusionReason],
      itemCode: source.itemCode,
      itemName: source.itemName,
      itemDescription: source.itemDescription,
      unit: source.unit,
      rawCells: stringifyRawCells(source.rawCells),
    })
    row.alignment = { vertical: 'top', wrapText: true }
    row.height = 32
  })
  return worksheet
}

function parameterValue(value: string | number | boolean | null): ExcelJS.CellValue {
  if (typeof value === 'boolean') return value ? '是' : '否'
  return value
}

function addParametersSheet(
  workbook: ExcelJS.Workbook,
  data: ReportWorkbookData,
  usedNames: Set<string>,
): ExcelJS.Worksheet {
  const name = sanitizeWorksheetName('比较参数', usedNames)
  usedNames.add(name)
  const worksheet = workbook.addWorksheet(name)
  worksheet.columns = [
    { key: 'key', header: '参数键', width: 30 },
    { key: 'label', header: '参数说明', width: 38 },
    { key: 'value', header: '参数值', width: 48 },
  ]
  configureTableSheet(worksheet, worksheet.columnCount)
  formatHeader(worksheet.getRow(1))
  data.parameters.forEach((parameter) => {
    const row = worksheet.addRow({
      key: parameter.key,
      label: parameter.label,
      value: parameterValue(parameter.value),
    })
    row.alignment = { vertical: 'top', wrapText: true }
  })
  return worksheet
}

export function buildDiffReportWorkbook(data: ReportWorkbookData): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'BOQ Diff'
  workbook.lastModifiedBy = 'BOQ Diff'
  const comparedAt = new Date(data.summary.comparedAt)
  const reportDate = Number.isFinite(comparedAt.getTime()) ? comparedAt : new Date()
  workbook.created = reportDate
  workbook.modified = reportDate
  workbook.properties.date1904 = false
  workbook.calcProperties.fullCalcOnLoad = false

  const usedNames = new Set<string>()
  addSummarySheet(workbook, data, usedNames)
  addDetailSheet(workbook, '差异明细', data.detailRows, usedNames)
  addDetailSheet(workbook, '新增项目', data.addedRows, usedNames)
  addDetailSheet(workbook, '删除项目', data.removedRows, usedNames)
  addDetailSheet(workbook, '修改项目', data.changedRows, usedNames)
  addDetailSheet(workbook, '待确认项目', data.pendingRows, usedNames)
  addExcludedSheet(workbook, data.excludedRows, usedNames)
  addParametersSheet(workbook, data, usedNames)
  return workbook
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

export function createReportFileName(date = new Date()): string {
  return [
    'BOQ_Diff_',
    String(date.getFullYear()),
    twoDigits(date.getMonth() + 1),
    twoDigits(date.getDate()),
    '_',
    twoDigits(date.getHours()),
    twoDigits(date.getMinutes()),
    '.xlsx',
  ].join('')
}

export interface ExportDiffReportOptions {
  now?: Date
}

export interface ExportedDiffReport {
  fileName: string
  bytes: Uint8Array
  blob: Blob
}

export async function exportDiffReport(
  input: ReportWorkbookData | BuildReportDataInput,
  options: ExportDiffReportOptions = {},
): Promise<ExportedDiffReport> {
  const data = 'summary' in input ? input : buildReportData(input)
  const workbook = buildDiffReportWorkbook(data)
  const buffer = await workbook.xlsx.writeBuffer({ useStyles: true, useSharedStrings: true })
  const bytes = new Uint8Array(buffer)
  const blobBytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  return {
    fileName: createReportFileName(options.now),
    bytes,
    blob: new Blob([blobBytes], { type: MIME_XLSX }),
  }
}

/** Browser-only convenience; exportDiffReport itself is side-effect free. */
export function downloadDiffReport(report: Pick<ExportedDiffReport, 'blob' | 'fileName'>): void {
  const url = URL.createObjectURL(report.blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = report.fileName
  anchor.style.display = 'none'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
