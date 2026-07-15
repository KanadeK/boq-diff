import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ExcelJS from 'exceljs'
import Papa from 'papaparse'

type DemoPrimitive = string | number | boolean | null

interface DemoFormulaValue {
  formula: string
  result: DemoPrimitive
}

interface DemoCellSpec {
  value: DemoPrimitive | DemoFormulaValue
  numberFormat?: string
}

type DemoCellValue = DemoPrimitive | DemoCellSpec

interface DemoWorkbookDefinition {
  sourceType: 'baseline' | 'target'
  fileName: string
  sheetName: string
  headerRow: number
  mapping: {
    quantityColumn: number | null
    unitPriceColumn: number | null
    totalPriceColumn: number | null
  }
  rows: readonly (readonly DemoCellValue[])[]
}

interface DemoDataModule {
  DEMO_FIXED_DATE: Date
  DEMO_WORKBOOKS: readonly DemoWorkbookDefinition[]
  isDemoCellSpec: (value: DemoCellValue) => value is DemoCellSpec
  isDemoFormulaValue: (value: unknown) => value is DemoFormulaValue
}

// A non-literal dynamic import keeps the Node-only tsconfig from pulling the
// browser application graph into the fixture build, while retaining one data
// source for both the app and generated files.
const demoModuleUrl: string = new URL('../src/demo/data.ts', import.meta.url).href
const { DEMO_FIXED_DATE, DEMO_WORKBOOKS, isDemoCellSpec, isDemoFormulaValue } = (await import(
  demoModuleUrl
)) as unknown as DemoDataModule

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..')
const requestedOutput = process.argv.find((argument) => argument.startsWith('--output='))
const OUTPUT_DIRECTORY = requestedOutput
  ? path.resolve(PROJECT_ROOT, requestedOutput.slice('--output='.length))
  : path.join(PROJECT_ROOT, 'tests', 'fixtures')

const HEADER_FILL = 'FF0F766E'
const SECTION_FILL = 'FFE8F0EF'
const TOTAL_FILL = 'FFF1F5F4'
const NOTE_FILL = 'FFF8FAFC'

function excelCellValue(value: DemoCellValue): ExcelJS.CellValue {
  const unwrapped = isDemoCellSpec(value) ? value.value : value
  if (isDemoFormulaValue(unwrapped)) {
    return {
      formula: unwrapped.formula,
      result: unwrapped.result,
      date1904: false,
    } as ExcelJS.CellFormulaValue
  }
  return unwrapped
}

function csvCellValue(value: DemoCellValue): string | number | boolean | null {
  const spec = isDemoCellSpec(value) ? value : { value }
  const unwrapped = isDemoFormulaValue(spec.value) ? spec.value.result : spec.value
  if (
    typeof unwrapped === 'number' &&
    spec.numberFormat &&
    /^0+$/.test(spec.numberFormat) &&
    Number.isInteger(unwrapped)
  ) {
    return String(unwrapped).padStart(spec.numberFormat.length, '0')
  }
  if (typeof unwrapped === 'number' && spec.numberFormat?.startsWith('#,##0')) {
    const decimals = spec.numberFormat.includes('.')
      ? (spec.numberFormat.split('.')[1]?.match(/0/g)?.length ?? 0)
      : 0
    return unwrapped.toLocaleString('en-US', {
      useGrouping: true,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  }
  return unwrapped
}

function applyCellFormats(
  worksheet: ExcelJS.Worksheet,
  rowNumber: number,
  values: readonly DemoCellValue[],
): void {
  values.forEach((value, index) => {
    if (!isDemoCellSpec(value) || !value.numberFormat) return
    worksheet.getCell(rowNumber, index + 1).numFmt = value.numberFormat
  })
}

function styleWorksheet(worksheet: ExcelJS.Worksheet, definition: DemoWorkbookDefinition): void {
  worksheet.views = [{ state: 'frozen', ySplit: definition.headerRow }]
  worksheet.autoFilter = {
    from: { row: definition.headerRow, column: 1 },
    to: { row: definition.headerRow, column: 9 },
  }
  worksheet.mergeCells(1, 1, 1, 9)
  worksheet.getRow(1).height = 28
  worksheet.getCell(1, 1).font = { bold: true, size: 16, color: { argb: 'FF0F3D3E' } }
  worksheet.getCell(1, 1).alignment = { vertical: 'middle', horizontal: 'left' }

  const header = worksheet.getRow(definition.headerRow)
  header.height = 24
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
  })

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber <= definition.headerRow) return
    const rowParts: string[] = []
    row.eachCell((cell) => rowParts.push(cell.text))
    const rowText = rowParts.join(' ')
    row.alignment = { vertical: 'top', wrapText: true }
    if (rowText.includes('分部') && !rowText.includes('合计')) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SECTION_FILL } }
        cell.font = { bold: true, color: { argb: 'FF334155' } }
      })
    } else if (rowText.includes('合计')) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } }
        cell.font = { bold: true, color: { argb: 'FF334155' } }
      })
    } else if (rowText.startsWith('说明：')) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NOTE_FILL } }
        cell.font = { italic: true, color: { argb: 'FF64748B' } }
      })
    }
  })

  const widths =
    definition.sourceType === 'baseline'
      ? [8, 16, 22, 36, 12, 14, 16, 18, 26]
      : [22, 16, 12, 36, 14, 16, 18, 28, 8]
  worksheet.columns.forEach((column, index) => {
    column.width = widths[index] ?? 14
  })

  const quantityColumn = (definition.mapping.quantityColumn ?? 0) + 1
  const unitPriceColumn = (definition.mapping.unitPriceColumn ?? 0) + 1
  const totalPriceColumn = (definition.mapping.totalPriceColumn ?? 0) + 1
  worksheet.getColumn(quantityColumn).numFmt = '#,##0.000000'
  worksheet.getColumn(unitPriceColumn).numFmt = '#,##0.00'
  worksheet.getColumn(totalPriceColumn).numFmt = '#,##0.00'
}

function addReadmeSheet(workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet('说明')
  sheet.addRows([
    ['BOQ Diff 演示工作簿'],
    ['数据声明', '本工作簿中的项目、材料、数量、价格和名称均为完全虚构。'],
    ['用途', '仅用于开源软件的导入、字段映射、匹配和差异报告测试。'],
    ['隐私', '文件由本地脚本生成，不包含真实项目或商业软件模板。'],
  ])
  sheet.getColumn(1).width = 16
  sheet.getColumn(2).width = 70
  sheet.getRow(1).height = 28
  sheet.getCell('A1').font = { bold: true, size: 15, color: { argb: 'FF0F3D3E' } }
  sheet.mergeCells('A1:B1')
  sheet.eachRow((row) => {
    row.alignment = { vertical: 'top', wrapText: true }
  })
}

async function buildWorkbook(definition: DemoWorkbookDefinition): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'BOQ Diff'
  workbook.lastModifiedBy = 'BOQ Diff'
  workbook.created = DEMO_FIXED_DATE
  workbook.modified = DEMO_FIXED_DATE
  workbook.lastPrinted = DEMO_FIXED_DATE
  workbook.properties.date1904 = false
  workbook.calcProperties.fullCalcOnLoad = true

  const worksheet = workbook.addWorksheet(definition.sheetName, {
    properties: { defaultRowHeight: 20 },
    views: [{ state: 'frozen', ySplit: definition.headerRow }],
  })
  definition.rows.forEach((values, index) => {
    const rowNumber = index + 1
    worksheet.addRow(values.map(excelCellValue))
    applyCellFormats(worksheet, rowNumber, values)
  })
  styleWorksheet(worksheet, definition)
  addReadmeSheet(workbook)

  const buffer = await workbook.xlsx.writeBuffer({
    useStyles: true,
    useSharedStrings: true,
  })
  return normalizeZipTimestamps(new Uint8Array(buffer))
}

/** Normalize DOS timestamps in ZIP headers so repeated generation is byte-stable. */
function normalizeZipTimestamps(input: Uint8Array): Uint8Array {
  const output = input.slice()
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength)
  const dosTime = 0
  const dosDate = ((2024 - 1980) << 9) | (1 << 5) | 1
  for (let offset = 0; offset + 16 <= output.length; offset += 1) {
    const signature = view.getUint32(offset, true)
    if (signature === 0x04034b50) {
      view.setUint16(offset + 10, dosTime, true)
      view.setUint16(offset + 12, dosDate, true)
    } else if (signature === 0x02014b50) {
      view.setUint16(offset + 12, dosTime, true)
      view.setUint16(offset + 14, dosDate, true)
    }
  }
  return output
}

function buildCsv(definition: DemoWorkbookDefinition): string {
  const values = definition.rows.map((row) => row.map(csvCellValue))
  return `\uFEFF${Papa.unparse(values, { newline: '\r\n' })}\r\n`
}

async function generate(): Promise<void> {
  await mkdir(OUTPUT_DIRECTORY, { recursive: true })
  for (const definition of DEMO_WORKBOOKS) {
    const workbookBytes = await buildWorkbook(definition)
    const baseName = definition.sourceType === 'baseline' ? 'demo-baseline' : 'demo-target'
    await Promise.all([
      writeFile(path.join(OUTPUT_DIRECTORY, `${baseName}.xlsx`), workbookBytes),
      writeFile(path.join(OUTPUT_DIRECTORY, `${baseName}.csv`), buildCsv(definition), 'utf8'),
    ])
  }
}

await generate()
