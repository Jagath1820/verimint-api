import type { NextFunction, Request, Response } from 'express'
import { VeriMintError } from './services/verimint.service'
import { AppHttpError, resolveStatusDefinition } from './constants/responseCatalog'
import { sendError } from './middleware/responseHandler.middleware'

export const errorHandler = (
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (res.headersSent) return

  if (error instanceof VeriMintError) {
    sendError(res, error.statusCode, {
      code: error.code,
      message: error.message,
      details: error.details,
      expose: error.statusCode < 500,
    })
    return
  }

  if (error instanceof AppHttpError) {
    sendError(res, error.statusCode, {
      code: error.code,
      message: error.message,
      details: error.details,
      expose: error.expose,
    })
    return
  }

  const errObj = error as { status?: number; statusCode?: number; code?: string; message?: string }
  const statusCode = Number(errObj?.status ?? errObj?.statusCode ?? 500)
  const resolvedStatus = Number.isFinite(statusCode) && statusCode >= 400 ? statusCode : 500
  const def = resolveStatusDefinition(resolvedStatus)

  sendError(res, resolvedStatus, {
    code: typeof errObj?.code === 'string' ? errObj.code : def.code,
    message: resolvedStatus < 500 && errObj?.message ? errObj.message : def.message,
    expose: resolvedStatus < 500,
  })
}
