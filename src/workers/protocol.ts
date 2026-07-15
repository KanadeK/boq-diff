import type {
  ImportErrorPayload,
  ImportProgress,
  ImportSourceType,
  ImportedWorkbookMetadata,
  ParsedSheet,
  ParseSheetOptions,
  SupportedImportFormat,
} from '../io/import/types'

export interface WorkerFilePayload {
  name: string
  size: number
  type: string
  lastModified: number
  format: SupportedImportFormat
  bytes: ArrayBuffer
}

export interface LoadWorkbookRequest {
  kind: 'load-workbook'
  requestId: string
  workbookId: string
  sourceType: ImportSourceType
  file: WorkerFilePayload
}

export interface ParseSheetRequest {
  kind: 'parse-sheet'
  requestId: string
  workbookId: string
  sheetName: string
  options: ParseSheetOptions
}

export interface ReleaseWorkbookRequest {
  kind: 'release-workbook'
  requestId: string
  workbookId: string
}

export interface ClearWorkbooksRequest {
  kind: 'clear-workbooks'
  requestId: string
}

export type BoqWorkerRequest =
  LoadWorkbookRequest | ParseSheetRequest | ReleaseWorkbookRequest | ClearWorkbooksRequest

export interface LoadWorkbookSuccess {
  kind: 'success'
  requestId: string
  operation: 'load-workbook'
  data: ImportedWorkbookMetadata
}

export interface ParseSheetSuccess {
  kind: 'success'
  requestId: string
  operation: 'parse-sheet'
  data: ParsedSheet
}

export interface ReleaseWorkbookSuccess {
  kind: 'success'
  requestId: string
  operation: 'release-workbook'
  data: { workbookId: string; released: boolean }
}

export interface ClearWorkbooksSuccess {
  kind: 'success'
  requestId: string
  operation: 'clear-workbooks'
  data: { cleared: true }
}

export interface WorkerProgressResponse {
  kind: 'progress'
  requestId: string
  data: ImportProgress
}

export interface WorkerFailureResponse {
  kind: 'failure'
  requestId: string
  error: ImportErrorPayload
}

export type BoqWorkerSuccess =
  LoadWorkbookSuccess | ParseSheetSuccess | ReleaseWorkbookSuccess | ClearWorkbooksSuccess

export type BoqWorkerResponse = BoqWorkerSuccess | WorkerProgressResponse | WorkerFailureResponse

export type WorkerOperation = BoqWorkerSuccess['operation']

export interface WorkerOperationResultMap {
  'load-workbook': ImportedWorkbookMetadata
  'parse-sheet': ParsedSheet
  'release-workbook': { workbookId: string; released: boolean }
  'clear-workbooks': { cleared: true }
}
