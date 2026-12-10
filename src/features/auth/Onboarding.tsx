import {
  Button,
  Checkbox,
  IconButton,
  TextField,
  TextFieldContent,
  Typography,
} from '@montage-ui/core'
import { IconClose } from '@montage-ui/icon'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Navigate } from 'react-router'
import { setSignedIn } from '../../shared/api/client'
import { ApiError, fieldErrors } from '../../shared/api/errors'
import { useSession } from '../../shared/auth/session'
import { inviteOr } from '../../shared/lib/pendingInvite'
import { COPY } from '../../shared/ui/copy'
import { feedback } from '../../shared/ui/feedbackBus'
import { FormField } from '../../shared/ui/FormField'
import { logout, saveProfile, type ImageUpload } from './api'
import { AUTH_COPY as T } from './copy'
import { ProfilePhotoField } from './ProfilePhotoField'
import { isNameValid, useHandleAvailability } from './useHandleAvailability'

/** AUTH-002: photo, name and handle. The image store is R2: the FE only handles the `imageKey` of API-129. */
export function Onboarding() {
  const { me } = useSession()
  const queryClient = useQueryClient()
  const termsId = useId()
  const privacyId = useId()
  const [name, setName] = useState(me?.name ?? '')
  const [nameTouched, setNameTouched] = useState(false)
  const [handle, setHandle] = useState('')
  // undefined: photo unchanged (the Kakao photo stays), null: default image, object: an uploaded photo.
  const [upload, setUpload] = useState<ImageUpload | null>()
  const [photoBusy, setPhotoBusy] = useState(false)
  // Consent is client-side only: the server stores no consent time (D-1), so it never enters the request.
  const [agreedTerms, setAgreedTerms] = useState(false)
  const [agreedPrivacy, setAgreedPrivacy] = useState(false)
  const agreed = agreedTerms && agreedPrivacy
  const photo =
    upload === undefined ? (me?.profileImageUrl ?? null) : upload?.previewUrl

  const trimmed = name.trim()
  const nameValid = isNameValid(trimmed)
  const { handleValid, checking, available, taken } =
    useHandleAvailability(handle)

  const save = useMutation({
    mutationFn: saveProfile,
    // Seed the cache with the saved profile first: if the refetch then fails, the
    // session still sees onboardingRequired: false and leaves this screen.
    onSuccess: (saved) => {
      queryClient.setQueryData(['me'], saved)
      return queryClient.invalidateQueries({ queryKey: ['me'] })
    },
  })
  const leave = useMutation({
    mutationFn: logout,
    // The session query now answers 401 (expected, not an expiry); RequireAuth sends us to `/`.
    onSuccess: async () => {
      setSignedIn(false)
      await queryClient.resetQueries()
    },
  })
  // Show a server field error only while the field still holds the value that was submitted.
  const submitted = fieldErrors(save.error)
  const serverErrors = {
    name: save.variables?.name === trimmed ? submitted.name : undefined,
    handle: save.variables?.handle === handle ? submitted.handle : undefined,
  }
  // AUTH-002: someone took the ID between the check and the save (409 DUPLICATE).
  const takenOnSave =
    save.error instanceof ApiError &&
    save.error.code === 'DUPLICATE' &&
    save.variables?.handle === handle

  const onClose = async () => {
    const choice = await feedback.dialog({
      title: T.leaveTitle,
      description: T.leaveDescription,
      cancelLabel: T.keepWriting,
      confirmLabel: T.leave,
    })
    if (choice === 'confirm') leave.mutate()
  }

  const handleError =
    handle && !handleValid
      ? T.handleError
      : taken || takenOnSave
        ? T.handleTaken
        : serverErrors.handle

  // Decided from the session, not component state: the full shell remounts this screen once saved.
  if (me && !me.onboardingRequired)
    return <Navigate to={inviteOr('/start')} replace />

  return (
    <form
      className="onboarding"
      data-screen-id="AUTH-002"
      onSubmit={(e) => {
        e.preventDefault()
        if (nameValid && available && agreed && !photoBusy && !save.isPending)
          save.mutate({
            name: trimmed,
            handle,
            // Only when changed; null = default image.
            ...(upload !== undefined && {
              profileImageUrl: upload?.imageKey ?? null,
            }),
          })
      }}
    >
      <header className="onboarding-top">
        <div>
          <Typography variant="title2" weight="bold" as="h1">
            {T.profileTitle}
          </Typography>
          <Typography
            variant="body2"
            color="semantic.foreground.neutral.secondary"
          >
            {T.profileSubtitle}
          </Typography>
        </div>
        <IconButton
          type="button"
          aria-label={COPY.close}
          size="xlarge"
          onClick={() => void onClose()}
        >
          <IconClose />
        </IconButton>
      </header>

      <ProfilePhotoField
        photo={photo}
        initial={trimmed.charAt(0)}
        variant="overlay"
        onUploaded={setUpload}
        onReset={() => setUpload(null)}
        onBusyChange={setPhotoBusy}
      />

      <FormField
        label={T.name}
        error={nameTouched && !nameValid ? T.nameError : serverErrors.name}
        hint={T.nameHint}
      >
        <TextField
          value={name}
          placeholder={T.namePlaceholder}
          status={nameTouched && !nameValid ? 'negative' : 'normal'}
          onChange={(e) => {
            setName(e.target.value)
            setNameTouched(true)
            // Only reset on error: resetting while isPending would re-enable
            // the submit button mid-flight and allow a duplicate save.
            if (save.isError) save.reset()
          }}
        />
      </FormField>

      <FormField
        label={T.handle}
        error={handleError}
        success={available ? T.handleAvailable : undefined}
        hint={checking ? T.handleChecking : T.handleHint}
      >
        <TextField
          value={handle}
          placeholder={T.handlePlaceholder}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          status={handleError ? 'negative' : 'normal'}
          leadingContent={<TextFieldContent variant="text">@</TextFieldContent>}
          onChange={(e) => {
            setHandle(e.target.value)
            // Same guard as the name field: preserve isPending during a save.
            if (save.isError) save.reset()
          }}
        />
      </FormField>

      {/* Terms links have no target yet: plain text (same as AUTH-001 and MY). */}
      <div className="onboarding-terms">
        {/* The label points at the checkbox button by id: Montage also renders a hidden input, which a wrapping label would pick instead. */}
        <div>
          <Checkbox
            id={termsId}
            aria-label={T.agreeTerms}
            checked={agreedTerms}
            onCheckedChange={setAgreedTerms}
          />
          <label htmlFor={termsId}>
            <Typography variant="body2">{T.agreeTerms}</Typography>
          </label>
        </div>
        <div>
          <Checkbox
            id={privacyId}
            aria-label={T.agreePrivacy}
            checked={agreedPrivacy}
            onCheckedChange={setAgreedPrivacy}
          />
          <label htmlFor={privacyId}>
            <Typography variant="body2">{T.agreePrivacy}</Typography>
          </label>
        </div>
      </div>

      <Button
        type="submit"
        size="large"
        fullWidth
        loading={save.isPending}
        disabled={!nameValid || !available || !agreed || photoBusy}
      >
        {T.submit}
      </Button>
    </form>
  )
}
