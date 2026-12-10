import { parseWarnings, warningText, type ApiWarning } from './warnings'

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'STATE_CONFLICT',
  'DUPLICATE',
  'VERSION_CONFLICT',
  'CONFIRMATION_REQUIRED',
  'RULE_VIOLATION',
] as const

export type ApiErrorCode =
  (typeof ERROR_CODES)[number] | 'UNKNOWN' | 'NETWORK_ERROR'

export type ErrorDetail = {
  field?: string
  message?: string
  code?: string
  reason?: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly details: ErrorDetail[]
  /** A CONFIRMATION_REQUIRED error's top-level `error.warnings`. */
  readonly warnings: ApiWarning[]
  readonly requestId?: string

  constructor(init: {
    status: number
    code: ApiErrorCode
    message: string
    details?: ErrorDetail[]
    warnings?: ApiWarning[]
    requestId?: string
  }) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.details = init.details ?? []
    this.warnings = init.warnings ?? []
    this.requestId = init.requestId
  }
}

/** The user dismissed a CONFIRMATION_REQUIRED warning; not a failure to report. */
export class ConfirmationDeclinedError extends Error {
  constructor() {
    super('confirmation declined')
    this.name = 'ConfirmationDeclinedError'
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/** Turns a failed response body `{error: {code, message, details, requestId}}` into an ApiError. */
export function parseErrorBody(status: number, body: unknown): ApiError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : undefined
  const known = ERROR_CODES.find((c) => c === error?.code)
  const details = Array.isArray(error?.details)
    ? error.details.filter(isRecord).map((d) => ({
        field: typeof d.field === 'string' ? d.field : undefined,
        message: typeof d.message === 'string' ? d.message : undefined,
        code: typeof d.code === 'string' ? d.code : undefined,
        reason: typeof d.reason === 'string' ? d.reason : undefined,
      }))
    : []
  const warnings = parseWarnings(error?.warnings)
  return new ApiError({
    status,
    code: known ?? 'UNKNOWN',
    message:
      typeof error?.message === 'string' ? error.message : `HTTP ${status}`,
    details,
    warnings,
    requestId:
      typeof error?.requestId === 'string' ? error.requestId : undefined,
  })
}

export function isApiError(e: unknown, code?: ApiErrorCode): e is ApiError {
  return e instanceof ApiError && (code === undefined || e.code === code)
}

/** 401 of the recovery APIs (131-133): the choice cookie is missing, expired or already used. */
export function isRestorationCookieInvalid(e: unknown): boolean {
  return (
    isApiError(e, 'UNAUTHENTICATED') &&
    e.details.some((d) => d.reason === 'RESTORATION_COOKIE_INVALID')
  )
}

// COM-003 1 (confirmed 2026-12-10): a VALIDATION_ERROR reason without its own helper text shows this common copy.
const FIELD_ERROR_FALLBACK = '입력한 내용을 확인해 주세요'

/** VALIDATION_ERROR details[{field, reason}] -> `{fieldName: helper text}`. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!isApiError(error, 'VALIDATION_ERROR')) return {}
  const result: Record<string, string> = {}
  for (const d of error.details) {
    if (d.field && !(d.field in result)) result[d.field] = FIELD_ERROR_FALLBACK
  }
  return result
}

/** CONFIRMATION_REQUIRED warning sentences: `error.warnings` (backend-confirmed), else `details[].message`. */
export function confirmationWarnings(error: ApiError): string[] {
  if (error.warnings.length > 0) return error.warnings.map(warningText)
  return error.details.flatMap((d) => (d.message ? [d.message] : []))
}
