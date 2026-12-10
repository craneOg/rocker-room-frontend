import {
  Button,
  IconButton,
  Modal,
  ModalContainer,
  ModalContent,
  ModalHeading,
} from '@montage-ui/core'
import { IconPencil, IconPlus } from '@montage-ui/icon'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { COPY } from '../../shared/ui/copy'
import { MY_COPY as T } from '../my/copy'
import { uploadProfileImage, type ImageUpload } from './api'
import { AUTH_COPY as A } from './copy'
import {
  hasReason,
  IMAGE_ACCEPT,
  IMAGE_EXTENSION,
  MAX_IMAGE_BYTES,
  showTooLarge,
  showUnsupported,
} from './profileImage'

/**
 * Profile photo with its picker (file checks, API-129 upload, back to the default image), shared by
 * MY-002 (`buttons`: two text buttons) and AUTH-002 1 (`overlay`: a + / pencil button on the photo;
 * with a photo it opens the action sheet).
 */
export function ProfilePhotoField({
  photo,
  initial,
  variant,
  onUploaded,
  onReset,
  onBusyChange,
}: {
  photo: string | null | undefined
  /** Shown in place of a missing photo. */
  initial: string
  variant: 'buttons' | 'overlay'
  onUploaded: (upload: ImageUpload) => void
  onReset: () => void
  onBusyChange?: (busy: boolean) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const uploading = useMutation({
    mutationFn: uploadProfileImage,
    onSuccess: onUploaded,
    onError: (e) => {
      // The global handler stays silent on VALIDATION_ERROR; the file rules show a modal (1-1, 1-2).
      if (hasReason(e, 'FILE_TOO_LARGE')) void showTooLarge()
      else if (
        hasReason(
          e,
          'UNSUPPORTED_FORMAT',
          'INVALID_IMAGE',
          'UNSUPPORTED_MEDIA_TYPE',
        )
      )
        void showUnsupported()
    },
  })
  useEffect(
    () => onBusyChange?.(uploading.isPending),
    [uploading.isPending, onBusyChange],
  )

  const pick = (file: File) => {
    if (!IMAGE_EXTENSION.test(file.name)) return void showUnsupported()
    if (file.size > MAX_IMAGE_BYTES) return void showTooLarge()
    uploading.mutate(file)
  }
  const choose = () => fileInput.current?.click()

  const circle = (
    <div className="profile-photo" role="img" aria-label={A.profilePhoto}>
      {photo ? <img src={photo} alt="" /> : <span>{initial}</span>}
    </div>
  )
  const input = (
    <input
      ref={fileInput}
      type="file"
      accept={IMAGE_ACCEPT}
      hidden
      data-testid="photo-input"
      onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = '' // lets the same file be picked again after an error
        if (file) pick(file)
      }}
    />
  )

  if (variant === 'buttons')
    return (
      <>
        {circle}
        {input}
        <div className="start-card-actions">
          <Button
            type="button"
            size="small"
            variant="outlined"
            color="assistive"
            loading={uploading.isPending}
            onClick={choose}
          >
            {photo ? T.changePhoto : T.addPhoto}
          </Button>
          {photo ? (
            <Button
              type="button"
              size="small"
              variant="outlined"
              color="assistive"
              onClick={onReset}
            >
              {T.defaultPhoto}
            </Button>
          ) : null}
        </div>
      </>
    )

  return (
    <div className="profile-photo-wrap">
      {circle}
      {input}
      <IconButton
        type="button"
        className="profile-photo-edit"
        aria-label={photo ? T.changePhoto : T.addPhoto}
        size="small"
        disabled={uploading.isPending}
        onClick={photo ? () => setSheetOpen(true) : choose}
      >
        {photo ? <IconPencil /> : <IconPlus />}
      </IconButton>
      <Modal open={sheetOpen} onOpenChange={setSheetOpen}>
        <ModalContainer variant="bottom">
          <ModalContent>
            <ModalHeading>{A.profilePhoto}</ModalHeading>
            <Button
              type="button"
              variant="outlined"
              color="assistive"
              fullWidth
              onClick={() => {
                setSheetOpen(false)
                choose()
              }}
            >
              {T.changePhoto}
            </Button>
            <Button
              type="button"
              variant="outlined"
              color="assistive"
              fullWidth
              onClick={() => {
                setSheetOpen(false)
                onReset()
              }}
            >
              {T.defaultPhoto}
            </Button>
            <Button
              type="button"
              variant="outlined"
              color="assistive"
              fullWidth
              onClick={() => setSheetOpen(false)}
            >
              {COPY.cancel}
            </Button>
          </ModalContent>
        </ModalContainer>
      </Modal>
    </div>
  )
}
