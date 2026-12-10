import { isApiError } from '../../shared/api/errors'
import { COPY } from '../../shared/ui/copy'
import { feedback } from '../../shared/ui/feedbackBus'
import { MY_COPY as T } from '../my/copy'

// AUTH-002 1 / MY-002: 2MB or less; jpg, jpeg, png, webp only.
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024
export const IMAGE_EXTENSION = /\.(jpe?g|png|webp)$/i
export const IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp'

// 1-1 "file too large", 1-2 "unsupported file type" (same copy as MY-002).
export const showTooLarge = () =>
  feedback.dialog({
    title: T.fileTooLargeTitle,
    description: T.fileTooLarge,
    confirmLabel: COPY.close,
  })
export const showUnsupported = () =>
  feedback.dialog({
    title: T.unsupportedTitle,
    description: T.unsupported,
    confirmLabel: COPY.close,
  })

export const hasReason = (e: unknown, ...reasons: string[]) =>
  isApiError(e) && e.details.some((d) => reasons.includes(d.reason ?? ''))
