import { BoqImportError } from '../io/import/types'
import type { ImportErrorPayload, ImportProgressStage } from '../io/import/types'
import type { BoqWorkerRequest, BoqWorkerResponse, WorkerOperation } from './protocol'
import {
  openImportedWorkbook,
  parseImportedSheet,
  type ParsedWorkbookHandle,
} from './parseWorkbook'

interface WorkerScope {
  onmessage: ((event: MessageEvent<BoqWorkerRequest>) => void) | null
  postMessage(message: BoqWorkerResponse): void
}

const workerScope = self as unknown as WorkerScope
const workbooks = new Map<string, ParsedWorkbookHandle>()

function postProgress(
  requestId: string,
  stage: ImportProgressStage,
  progress: number,
  message: string,
): void {
  workerScope.postMessage({
    kind: 'progress',
    requestId,
    data: { requestId, stage, progress, message },
  })
}

function failurePayload(error: unknown): ImportErrorPayload {
  if (error instanceof BoqImportError) return error.toPayload()
  return {
    code: 'WORKER_FAILURE',
    message: '文件解析过程中发生错误，请检查文件后重试。',
  }
}

function postSuccess<T extends WorkerOperation>(
  requestId: string,
  operation: T,
  data: Extract<BoqWorkerResponse, { kind: 'success'; operation: T }>['data'],
): void {
  workerScope.postMessage({
    kind: 'success',
    requestId,
    operation,
    data,
  } as Extract<BoqWorkerResponse, { kind: 'success'; operation: T }>)
}

async function handleRequest(request: BoqWorkerRequest): Promise<void> {
  try {
    switch (request.kind) {
      case 'load-workbook': {
        const handle = await openImportedWorkbook(
          {
            workbookId: request.workbookId,
            sourceType: request.sourceType,
            fileName: request.file.name,
            fileSize: request.file.size,
            format: request.file.format,
            bytes: request.file.bytes,
          },
          (stage, progress, message) => {
            postProgress(request.requestId, stage, progress, message)
          },
        )
        workbooks.set(request.workbookId, handle)
        postSuccess(request.requestId, 'load-workbook', handle.metadata)
        return
      }
      case 'parse-sheet': {
        const handle = workbooks.get(request.workbookId)
        if (!handle) {
          throw new BoqImportError({
            code: 'WORKBOOK_NOT_FOUND',
            message: '工作簿数据已释放，请重新选择文件。',
            details: { workbookId: request.workbookId },
          })
        }
        const result = parseImportedSheet(
          handle,
          request.sheetName,
          request.options,
          (stage, progress, message) => {
            postProgress(request.requestId, stage, progress, message)
          },
        )
        postSuccess(request.requestId, 'parse-sheet', result)
        return
      }
      case 'release-workbook': {
        const released = workbooks.delete(request.workbookId)
        postSuccess(request.requestId, 'release-workbook', {
          workbookId: request.workbookId,
          released,
        })
        return
      }
      case 'clear-workbooks': {
        workbooks.clear()
        postSuccess(request.requestId, 'clear-workbooks', { cleared: true })
        return
      }
    }
  } catch (error) {
    workerScope.postMessage({
      kind: 'failure',
      requestId: request.requestId,
      error: failurePayload(error),
    })
  }
}

workerScope.onmessage = (event) => {
  void handleRequest(event.data)
}
