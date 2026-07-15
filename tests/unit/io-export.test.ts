import { readFile } from 'node:fs/promises'
import path from 'node:path'

import ExcelJS from 'exceljs'

import { createDemoComparisonRows, createDemoParsedSheet } from '../../src/demo'
import { buildDiffReportWorkbook, createReportFileName } from '../../src/domain/export'
import { matchBoqRows } from '../../src/domain/matching'
import { buildReportData, sanitizeWorksheetName } from '../../src/domain/report'
import {
  assertImportFileSize,
  BoqImportError,
  detectSheetMapping,
  mapSheetToBoqRows,
  MAX_IMPORT_FILE_BYTES,
  MAX_SHEET_DATA_ROWS,
} from '../../src/io'
import { openImportedWorkbook, parseImportedSheet } from '../../src/workers/parseWorkbook'

function exactArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer
}

describe('BOQ file import', () => {
  it('detects independent demo header rows and field orders from scan metadata', () => {
    const baseline = detectSheetMapping(createDemoParsedSheet('baseline').sheet)
    const target = detectSheetMapping(createDemoParsedSheet('target').sheet)

    expect(baseline?.headerRow).toBe(4)
    expect(baseline?.mapping.itemNameColumn).toBe(2)
    expect(baseline?.mapping.totalPriceColumn).toBe(7)
    expect(target?.headerRow).toBe(5)
    expect(target?.mapping.itemNameColumn).toBe(0)
    expect(target?.mapping.totalPriceColumn).toBe(6)
  })

  it('parses the XLSX fixture with metadata, displayed leading zeroes and cached formulas', async () => {
    const file = await readFile(path.resolve('tests/fixtures/demo-baseline.xlsx'))
    const handle = await openImportedWorkbook({
      workbookId: 'baseline-fixture',
      sourceType: 'baseline',
      fileName: 'demo-baseline.xlsx',
      fileSize: file.byteLength,
      format: 'xlsx',
      bytes: exactArrayBuffer(file),
    })
    const parsed = parseImportedSheet(handle, '虚构清单_基准', { headerRow: 4 })

    expect(handle.metadata.sheetCount).toBe(2)
    expect(handle.metadata.sheets[0]?.scanRows.length).toBeLessThanOrEqual(30)
    expect(parsed.rows.find((row) => row.sourceRowNumber === 15)?.cells[1]).toMatchObject({
      rawValue: 2002,
      displayText: '002002',
      numberFormat: '000000',
    })
    expect(parsed.rows.find((row) => row.sourceRowNumber === 19)?.cells[7]).toMatchObject({
      rawValue: 102_004.1,
      kind: 'formula',
      formulaResultState: 'cached',
    })
  })

  it('uses the Papa Parse CSV path and retains quoted thousands text', async () => {
    const file = await readFile(path.resolve('tests/fixtures/demo-target.csv'))
    const handle = await openImportedWorkbook({
      workbookId: 'target-csv-fixture',
      sourceType: 'target',
      fileName: 'demo-target.csv',
      fileSize: file.byteLength,
      format: 'csv',
      bytes: exactArrayBuffer(file),
    })
    const parsed = parseImportedSheet(handle, 'demo-target', { headerRow: 5 })
    const thousandsCell = parsed.rows.find((row) => row.sourceRowNumber === 19)?.cells[4]

    expect(handle.metadata.csvDialect?.delimiter).toBe(',')
    expect(thousandsCell?.displayText).toBe('1,234.500')
  })

  it('marks formulas without cached results as unresolved instead of inventing a value', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('公式')
    sheet.addRow(['项目编码', '工程量'])
    sheet.addRow(['000001', { formula: '1+1' } as ExcelJS.CellFormulaValue])
    const file = await workbook.xlsx.writeBuffer()
    const bytes = new Uint8Array(file)
    const handle = await openImportedWorkbook({
      workbookId: 'formula-fixture',
      sourceType: 'baseline',
      fileName: 'formula.xlsx',
      fileSize: bytes.byteLength,
      format: 'xlsx',
      bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    })

    const parsed = parseImportedSheet(handle, '公式', { headerRow: 1 })
    expect(parsed.rows[0]?.cells[1]).toMatchObject({
      rawValue: null,
      formulaResultState: 'missing',
    })
  })

  it('retains interior blank rows for the unparticipated-row audit trail', async () => {
    const bytes = new TextEncoder().encode('项目编码\r\n\r\n001001')
    const handle = await openImportedWorkbook({
      workbookId: 'blank-row-fixture',
      sourceType: 'baseline',
      fileName: 'blank-row.csv',
      fileSize: bytes.byteLength,
      format: 'csv',
      bytes: bytes.buffer,
    })
    const parsed = parseImportedSheet(handle, 'blank-row', { headerRow: 1 })
    const mapped = mapSheetToBoqRows(parsed, {
      headerRow: 1,
      itemCodeColumn: 0,
      itemNameColumn: null,
      itemDescriptionColumn: null,
      unitColumn: null,
      quantityColumn: null,
      unitPriceColumn: null,
      totalPriceColumn: null,
    })

    expect(parsed.rows.map((row) => row.sourceRowNumber)).toEqual([2, 3])
    expect(mapped.excludedRows[0]).toMatchObject({
      sourceRowNumber: 2,
      rowType: 'blank',
      exclusionReason: 'blank-row',
    })
  })

  it('rejects oversized files and sheets with clear limit errors', async () => {
    expect(() => assertImportFileSize('large.xlsx', MAX_IMPORT_FILE_BYTES + 1)).toThrow(
      BoqImportError,
    )

    const csv = [
      '项目编码',
      ...Array.from({ length: MAX_SHEET_DATA_ROWS + 1 }, (_, i) => `X${i}`),
    ].join('\n')
    const bytes = new TextEncoder().encode(csv)
    const handle = await openImportedWorkbook({
      workbookId: 'too-many-rows',
      sourceType: 'baseline',
      fileName: 'too-many-rows.csv',
      fileSize: bytes.byteLength,
      format: 'csv',
      bytes: bytes.buffer,
    })

    expect(() => parseImportedSheet(handle, 'too-many-rows', { headerRow: 1 })).toThrowError(
      expect.objectContaining({ code: 'SHEET_ROW_LIMIT_EXCEEDED' }),
    )
  })
})

describe('BOQ Excel report export', () => {
  it('builds the required eight formatted sheets from deterministic demo results', () => {
    const demo = createDemoComparisonRows()
    const results = matchBoqRows(demo.baseline.rows, demo.target.rows)
    const reportData = buildReportData({
      baseline: {
        fileName: demo.baseline.fileName,
        sheetName: demo.baseline.sheetName,
        columnMapping: demo.baseline.mapping,
      },
      target: {
        fileName: demo.target.fileName,
        sheetName: demo.target.sheetName,
        columnMapping: demo.target.mapping,
      },
      results,
      excludedRows: [...demo.baseline.excludedRows, ...demo.target.excludedRows],
      comparedAt: '2024-01-15T08:00:00.000Z',
    })
    const workbook = buildDiffReportWorkbook(reportData)

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      '差异汇总',
      '差异明细',
      '新增项目',
      '删除项目',
      '修改项目',
      '待确认项目',
      '未参与行',
      '比较参数',
    ])
    const detail = workbook.getWorksheet('差异明细')
    expect(detail?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(detail?.autoFilter).toBeTruthy()
    expect(detail?.getColumn('amountImpact').numFmt).toContain('#,##0.00')

    const added = workbook.getWorksheet('新增项目')
    expect(added?.getCell('A2').fill).toMatchObject({
      type: 'pattern',
      fgColor: { argb: 'FFEAF6EC' },
    })
    expect(workbook.getWorksheet('未参与行')?.actualRowCount).toBe(7)
  })

  it('creates legal unique sheet names and the required deterministic filename', () => {
    const first = sanitizeWorksheetName(
      "  '超长/非法*工作表名称:用于?测试[一二三四五六七八九十]'  ",
    )
    const second = sanitizeWorksheetName(first, [first])

    expect(first.length).toBeLessThanOrEqual(31)
    expect(first).not.toMatch(/[\\/*?:\[\]]/u)
    expect(second).not.toBe(first)
    expect(createReportFileName(new Date(2024, 0, 15, 16, 30))).toBe('BOQ_Diff_20240115_1630.xlsx')
  })
})
