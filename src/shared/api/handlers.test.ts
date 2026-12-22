import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { COPY } from '../ui/copy'
import {
  notFoundStore,
  registerFeedback,
  warningsStore,
} from '../ui/feedbackBus'
import { extractWarnings } from './assumptions'
import { ApiError, fieldErrors, parseErrorBody } from './errors'
import { createCaches, handleApiError, withConfirmation } from './handlers'

const toast = vi.fn()
const dialog = vi.fn()

beforeEach(() => {
  toast.mockReset()
  dialog.mockReset().mockResolvedValue('confirm')
  notFoundStore.set(false)
  warningsStore.set([])
  registerFeedback({ toast, dialog })
})

const err = (
  code: ApiError['code'],
  status = 409,
  extra: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
) => new ApiError({ status, code, message: `${code} message`, ...extra })

describe('handleApiError', () => {
  it('shows the concurrent-edit dialog for VERSION_CONFLICT and refetches', async () => {
    const qc = new QueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')
    await handleApiError(err('VERSION_CONFLICT'), qc)
    expect(dialog).toHaveBeenCalledWith(
      expect.objectContaining({ title: COPY.versionConflictTitle }),
    )
    expect(spy).toHaveBeenCalled()
  })

  it('shows the state-conflict dialog with the server message', async () => {
    await handleApiError(err('STATE_CONFLICT'))
    expect(dialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: COPY.stateConflictTitle,
        description: 'STATE_CONFLICT message',
      }),
    )
  })

  it('shows the rule-violation dialog', async () => {
    await handleApiError(err('RULE_VIOLATION', 422))
    expect(dialog).toHaveBeenCalledWith(
      expect.objectContaining({ title: COPY.ruleViolationTitle }),
    )
  })

  it('asks to retry later on RATE_LIMITED instead of the rule-violation dialog', async () => {
    await handleApiError(
      err('RULE_VIOLATION', 429, {
        details: [{ field: 'request', reason: 'RATE_LIMITED' }],
      }),
    )
    expect(toast).toHaveBeenCalledWith(COPY.rateLimited, 'negative')
    expect(dialog).not.toHaveBeenCalled()
  })

  it('toasts "임원만 할 수 있어요" on FORBIDDEN', async () => {
    await handleApiError(err('FORBIDDEN', 403))
    expect(toast).toHaveBeenCalledWith(COPY.officerOnly, 'negative')
  })

  it('flags the not-found screen on NOT_FOUND', async () => {
    await handleApiError(err('NOT_FOUND', 404))
    expect(notFoundStore.get()).toBe(true)
  })

  it('leaves a NOT_FOUND about an upload key to the screen (no not-found page)', async () => {
    await handleApiError(
      err('NOT_FOUND', 404, { details: [{ reason: 'IMAGE_KEY_NOT_FOUND' }] }),
    )
    expect(notFoundStore.get()).toBe(false)
  })

  it('leaves VALIDATION_ERROR, CONFIRMATION_REQUIRED and UNAUTHENTICATED to their owners', async () => {
    await handleApiError(err('VALIDATION_ERROR', 400))
    await handleApiError(err('CONFIRMATION_REQUIRED'))
    await handleApiError(err('UNAUTHENTICATED', 401))
    expect(toast).not.toHaveBeenCalled()
    expect(dialog).not.toHaveBeenCalled()
  })

  it('leaves 502 handling to the withdrawal owner only', async () => {
    await handleApiError(err('UNKNOWN', 502), undefined, ['me', 'withdrawal'])
    expect(toast).not.toHaveBeenCalled()

    await handleApiError(err('UNKNOWN', 502), undefined, ['me', 'profile'])
    expect(toast).toHaveBeenCalledWith(COPY.unknownError, 'negative')
  })

  it('is wired into the QueryClient caches', async () => {
    const qc: QueryClient = new QueryClient(createCaches(() => qc))
    await qc
      .fetchQuery({
        queryKey: ['x'],
        queryFn: () => Promise.reject(err('FORBIDDEN', 403)),
        retry: false,
      })
      .catch(() => {})
    expect(toast).toHaveBeenCalledWith(COPY.officerOnly, 'negative')

    await qc
      .getMutationCache()
      .build(qc, { mutationFn: () => Promise.reject(err('NOT_FOUND', 404)) })
      .execute(undefined)
      .catch(() => {})
    expect(notFoundStore.get()).toBe(true)
  })

  it('puts success warnings into the banner store via the mutation cache', async () => {
    const qc: QueryClient = new QueryClient(createCaches(() => qc))
    await qc
      .getMutationCache()
      .build(qc, {
        mutationFn: () =>
          Promise.resolve({ warnings: ['w1', { message: 'w2' }] }),
      })
      .execute(undefined)
    expect(warningsStore.get()).toEqual(['w1', 'w2'])
  })
})

describe('helpers', () => {
  it('maps VALIDATION_ERROR details to field helper text', () => {
    const e = err('VALIDATION_ERROR', 400, {
      details: [
        { field: 'name', reason: 'INVALID_VALUE' },
        { field: 'name', reason: 'OTHER' },
        { reason: 'INVALID_VALUE' },
      ],
    })
    expect(fieldErrors(e)).toEqual({ name: '입력한 내용을 확인해 주세요' })
    expect(fieldErrors(new Error('x'))).toEqual({})
  })

  it('never yields an empty helper text for an unknown reason', () => {
    const e = err('VALIDATION_ERROR', 400, {
      details: [{ field: 'title', reason: 'INVALID_VALUE' }],
    })
    expect(fieldErrors(e).title).toBeTruthy()
  })

  it('extracts warnings from data.warnings only', () => {
    expect(extractWarnings({ warnings: ['a'] })).toEqual(['a'])
    expect(extractWarnings({ other: 1 })).toEqual([])
    expect(extractWarnings(null)).toEqual([])
  })
})

describe('withConfirmation', () => {
  const needsConfirm = err('CONFIRMATION_REQUIRED', 409, {
    details: [{ message: 'W1' }, { message: 'W2' }],
  })

  it('re-runs with confirmed=true after the user continues', async () => {
    const run = vi.fn((confirmed: boolean) =>
      confirmed ? Promise.resolve('done') : Promise.reject(needsConfirm),
    )
    await expect(withConfirmation(run)).resolves.toBe('done')
    expect(run.mock.calls.map(([c]) => c)).toEqual([false, true])
    expect(dialog).toHaveBeenCalledWith(
      expect.objectContaining({
        items: ['W1', 'W2'],
        cancelLabel: COPY.cancel,
        confirmLabel: COPY.proceed,
      }),
    )
  })

  it('lists the warnings of error.warnings (strings or {message}) before details', async () => {
    const withWarnings = new ApiError({
      status: 409,
      code: 'CONFIRMATION_REQUIRED',
      message: 'x',
      details: [{ message: 'D1' }],
      warnings: [
        { type: 'MESSAGE', message: 'W1' },
        {
          type: 'PART_SHORTAGE',
          partName: '기타',
          requiredCount: 2,
          assignedCount: 1,
        },
      ],
    })
    const run = vi.fn((confirmed: boolean) =>
      confirmed ? Promise.resolve('done') : Promise.reject(withWarnings),
    )
    await withConfirmation(run)
    expect(dialog).toHaveBeenCalledWith(
      expect.objectContaining({
        items: ['W1', '기타 파트가 1명 부족해요 (필요 2명, 현재 1명)'],
      }),
    )
  })

  it('parses error.warnings from the response body', () => {
    const e = parseErrorBody(409, {
      error: {
        code: 'CONFIRMATION_REQUIRED',
        message: 'm',
        details: [],
        warnings: [
          'A',
          { type: 'SONG_COUNT_EXCEEDED', songCount: 3 },
          { message: 'B' },
          7,
          '',
        ],
      },
    })
    expect(e.warnings).toEqual([
      { type: 'MESSAGE', message: 'A' },
      { type: 'SONG_COUNT_EXCEEDED', songCount: 3, message: undefined },
      { type: 'UNKNOWN', message: 'B' },
    ])
    expect(
      parseErrorBody(409, { error: { code: 'DUPLICATE' } }).warnings,
    ).toEqual([])
  })

  it('does not re-run when the user cancels', async () => {
    dialog.mockResolvedValue('cancel')
    const run = vi.fn(() => Promise.reject(needsConfirm))
    await expect(withConfirmation(run)).rejects.toMatchObject({
      name: 'ConfirmationDeclinedError',
    })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('passes other errors through and skips the dialog', async () => {
    await expect(
      withConfirmation(() => Promise.reject(err('RULE_VIOLATION', 422))),
    ).rejects.toMatchObject({ code: 'RULE_VIOLATION' })
    expect(dialog).not.toHaveBeenCalled()
  })
})
