/**
 * Centralized, reusable HTTP response status & message catalog.
 * Drop-in template shared across services so every 2xx, 4xx, and 5xx response
 * carries consistent, user-friendly messaging without leaking internal details.
 */

export interface StatusDefinition {
  code: string
  message: string
}

export const HTTP_STATUS_CATALOG: Record<number, StatusDefinition> = {
  // 2xx Success
  200: { code: 'OK', message: 'Request completed successfully.' },
  201: { code: 'CREATED', message: 'Created successfully.' },
  202: { code: 'ACCEPTED', message: 'Request accepted and is being processed.' },
  204: { code: 'NO_CONTENT', message: 'Completed successfully.' },

  // 4xx Client Errors
  400: { code: 'BAD_REQUEST', message: 'Invalid request. Please check your input and try again.' },
  401: { code: 'UNAUTHORIZED', message: 'Please sign in to continue.' },
  402: { code: 'PAYMENT_REQUIRED', message: 'Payment is required to complete this action.' },
  403: { code: 'FORBIDDEN', message: 'You do not have permission to perform this action.' },
  404: { code: 'NOT_FOUND', message: 'The requested resource could not be found.' },
  405: { code: 'METHOD_NOT_ALLOWED', message: 'This action is not supported for this endpoint.' },
  406: { code: 'NOT_ACCEPTABLE', message: 'App version is not compatible. Please update the app.' },
  408: { code: 'REQUEST_TIMEOUT', message: 'The request timed out. Please try again.' },
  409: { code: 'CONFLICT', message: 'This record already exists or conflicts with current data.' },
  410: { code: 'GONE', message: 'This resource is no longer available.' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'The uploaded data exceeds the maximum allowed size.' },
  415: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'The provided content format is not supported.' },
  422: { code: 'UNPROCESSABLE_ENTITY', message: 'Some fields are invalid. Please review and try again.' },
  429: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Please wait a moment and try again.' },

  // 5xx Server Errors
  500: { code: 'INTERNAL_SERVER_ERROR', message: 'Something went wrong. Please try again shortly.' },
  501: { code: 'NOT_IMPLEMENTED', message: 'This feature is not available yet.' },
  502: { code: 'BAD_GATEWAY', message: 'Service temporarily unavailable. Please try again shortly.' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable. Please try again shortly.' },
  504: { code: 'GATEWAY_TIMEOUT', message: 'The request took too long to respond. Please try again.' },
}

export const MESSAGE_TEMPLATES = {
  FETCHED: '{entity} loaded successfully.',
  CREATED: '{entity} created successfully.',
  UPDATED: '{entity} updated successfully.',
  DELETED: '{entity} deleted successfully.',
  NOT_FOUND: '{entity} could not be found.',
  ALREADY_EXISTS: '{entity} already exists.',
} as const

export function formatMessage(
  template: string,
  variables: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key) =>
    variables[key] !== undefined ? String(variables[key]) : `{${key}}`,
  )
}

export function resolveStatusDefinition(statusCode: number): StatusDefinition {
  if (HTTP_STATUS_CATALOG[statusCode]) {
    return HTTP_STATUS_CATALOG[statusCode]
  }
  if (statusCode >= 200 && statusCode < 300) {
    return HTTP_STATUS_CATALOG[200]
  }
  if (statusCode >= 400 && statusCode < 500) {
    return HTTP_STATUS_CATALOG[400]
  }
  if (statusCode >= 500) {
    return HTTP_STATUS_CATALOG[500]
  }
  return { code: 'OK', message: 'Request processed.' }
}

/**
 * Reusable typed HTTP error that automatically maps through the global errorHandler.
 */
export class AppHttpError extends Error {
  public readonly statusCode: number
  public readonly code: string
  public readonly details?: unknown
  public readonly expose: boolean

  constructor(
    statusCode: number,
    message?: string,
    code?: string,
    details?: unknown,
    expose = statusCode < 500,
  ) {
    const fallback = resolveStatusDefinition(statusCode)
    super(message || fallback.message)
    this.name = 'AppHttpError'
    this.statusCode = statusCode
    this.code = code || fallback.code
    this.details = details
    this.expose = expose
  }
}
