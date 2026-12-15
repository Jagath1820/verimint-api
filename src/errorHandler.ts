import type { NextFunction, Request, Response } from 'express'
import { VeriMintError } from './services/verimint.service'

export const errorHandler = (
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (res.headersSent) return

  if (error instanceof VeriMintError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
      ...(error.details ? { details: error.details } : {}),
    })
    return
  }

  const message = error instanceof Error ? error.message : 'Unexpected internal error'
  res.status(400).json({ error: message, code: 'BAD_REQUEST' })
}
