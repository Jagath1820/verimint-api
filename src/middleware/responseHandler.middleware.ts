import type { NextFunction, Request, Response } from 'express'
import { resolveStatusDefinition } from '../constants/responseCatalog'

export const RESPONSE_HEADERS = {
  STATUS: 'X-Response-Status',
  CODE: 'X-Response-Code',
  MESSAGE: 'X-Response-Message',
} as const

export interface SendSuccessOptions {
  statusCode?: number
  message?: string
  code?: string
  includeMessageInBody?: boolean
}

export interface SendErrorOptions {
  code?: string
  message?: string
  details?: unknown
  expose?: boolean
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, 240)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Sets a custom standardized message/code on the current response without changing its payload shape.
 */
export function setResponseMessage(res: Response, message: string, code?: string): void {
  res.locals.responseMessage = message
  if (code) res.locals.responseCode = code
}

/**
 * Reusable helper for sending a standardized success response without breaking existing shapes.
 */
export function sendSuccess<T>(
  res: Response,
  payload: T,
  options: SendSuccessOptions = {},
): Response {
  const statusCode = options.statusCode ?? 200
  if (options.message) res.locals.responseMessage = options.message
  if (options.code) res.locals.responseCode = options.code

  if (options.includeMessageInBody && isPlainObject(payload) && !('message' in payload)) {
    const def = resolveStatusDefinition(statusCode)
    return res.status(statusCode).json({
      ...payload,
      message: options.message || def.message,
    })
  }

  return res.status(statusCode).json(payload)
}

/**
 * Reusable helper for sending a standardized error response.
 */
export function sendError(
  res: Response,
  statusCode: number,
  options: SendErrorOptions = {},
): Response {
  const def = resolveStatusDefinition(statusCode)
  const code = options.code || def.code
  const message = options.message || def.message

  res.locals.responseCode = code
  res.locals.responseMessage = message
  if (options.expose) {
    res.locals.exposeErrorMessage = true
  }

  return res.status(statusCode).json({
    message,
    code,
    ...(options.details !== undefined ? { details: options.details } : {}),
  })
}

/**
 * Global non-breaking response standardizer middleware.
 * Automatically handles ALL 2xx, 4xx, and 5xx JSON responses across every route:
 *  - Sets X-Response-Status, X-Response-Code, and X-Response-Message headers.
 *  - Leaves 2xx payloads untouched so no existing API caller or test breaks.
 *  - Guarantees consistent { message, code } on all 4xx/5xx object responses
 *    and prevents raw internal 5xx errors from leaking to users.
 */
export function responseHandlerMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  const originalJson = res.json.bind(res)

  res.json = function standardizedJson(body: unknown): Response {
    const statusCode = res.statusCode || 200
    const isError = statusCode >= 400
    const def = resolveStatusDefinition(statusCode)

    const bodyObj = isPlainObject(body) ? body : null
    const bodyMessage =
      typeof bodyObj?.message === 'string' && bodyObj.message.trim()
        ? bodyObj.message.trim()
        : null
    const bodyCode =
      typeof bodyObj?.code === 'string' && bodyObj.code.trim()
        ? bodyObj.code.trim()
        : null

    const resolvedCode = (res.locals.responseCode as string) || bodyCode || def.code
    const expose5xx = Boolean(res.locals.exposeErrorMessage)
    const safeErrorMessage =
      statusCode >= 500 && !expose5xx ? def.message : bodyMessage || def.message

    const resolvedMessage =
      (res.locals.responseMessage as string) ||
      (isError ? safeErrorMessage : bodyMessage || def.message)

    if (!res.headersSent) {
      res.setHeader(RESPONSE_HEADERS.STATUS, isError ? 'error' : 'success')
      res.setHeader(RESPONSE_HEADERS.CODE, sanitizeHeaderValue(resolvedCode))
      res.setHeader(RESPONSE_HEADERS.MESSAGE, sanitizeHeaderValue(resolvedMessage))
    }

    if (isError && bodyObj) {
      const normalizedBody: Record<string, unknown> = {
        ...bodyObj,
        message: resolvedMessage,
        code: resolvedCode,
      }
      return originalJson(normalizedBody)
    }

    return originalJson(body)
  }

  next()
}
