import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  apiError,
  callsTo,
  findScreen,
  json,
  setupDom,
  type Route,
} from '../../test/harness'
import { STATUS_COPY as P } from './policyCopy'
import { body, detail, open, PERF } from './viewTestKit'
import { VIEW_COPY as T } from './viewCopy'

setupDom()

beforeEach(() => {
  Element.prototype.getAnimations = () => []
})

const ME = `${PERF}/members/me`
const NOT_PARTICIPANT: Record<string, Route> = {
  [`GET ${ME}`]: () => apiError('NOT_FOUND', 404),
}
const WARNINGS = `${PERF}/warnings`
const POLICY = `${PERF}/policy`
const checklist = () =>
  json({
    items: [
      { checkId: 'L-01', result: 'SATISFIED', message: '' },
      {
        checkId: 'L-05',
        result: 'UNMET',
        message: '참여 승인 대기 2명',
        targetId: '1',
      },
      {
        checkId: 'L-07',
        result: 'WARNING',
        message: '드럼이 1명 부족합니다.',
        targetId: '3',
      },
    ],
  })
// The quick button of a feature row.
const quickButton = async (feature: string) =>
  (await screen.findAllByText(feature))
    .map((e) => e.closest('li'))
    .find((li) => li !== null)
    ?.querySelector('button:not(.perf-feature)') as Element
const draft = () => ({
  [`GET ${PERF}`]: () =>
    json(detail({ status: 'DRAFT' }, { candidateState: 'CLOSED' })),
  ...NOT_PARTICIPANT,
})

describe('PERF-003 5 quick open / close', () => {
  it('sends only that feature state with the performance version', async () => {
    const { fetchMock } = open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...draft(),
      [`PATCH ${POLICY}`]: () => json({ policy: {}, warnings: [] }),
    })
    await findScreen('PERF-003')
    fireEvent.click(await quickButton(T.featureName.candidate))
    await waitFor(() => expect(callsTo(fetchMock, POLICY)).toHaveLength(1))
    expect(body(fetchMock, POLICY)).toEqual({
      version: '8',
      candidateState: 'OPEN',
    })
  })

  it('closes an open feature', async () => {
    const { fetchMock } = open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...NOT_PARTICIPANT,
      [`PATCH ${POLICY}`]: () => json({ policy: {}, warnings: [] }),
    })
    fireEvent.click(await quickButton(T.featureName.application))
    await waitFor(() => expect(callsTo(fetchMock, POLICY)).toHaveLength(1))
    expect(body(fetchMock, POLICY)).toEqual({
      version: '8',
      applicationState: 'CLOSED',
    })
  })

  it('sends to PERF-004 instead of opening availability without a season', async () => {
    const { fetchMock, router } = open(
      '/clubs/10/performances/31',
      'CLUB_ADMIN',
      {
        [`GET ${PERF}`]: () =>
          json(detail({ status: 'ACTIVE' }, { availabilityState: 'CLOSED' })),
        ...NOT_PARTICIPANT,
      },
    )
    await findScreen('PERF-003')
    fireEvent.click(await quickButton(T.featureName.availability))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/clubs/10/performances/31/policy',
      ),
    )
    expect(callsTo(fetchMock, POLICY)).toHaveLength(0)
  })

  it('opens availability through API-042 when a season exists', async () => {
    const { fetchMock } = open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      [`GET ${PERF}`]: () =>
        json(
          detail(
            { status: 'ACTIVE' },
            {
              availabilityState: 'CLOSED',
              practiceSeasonStart: '2026-10-15',
              practiceSeasonEnd: '2026-11-10',
            },
          ),
        ),
      ...NOT_PARTICIPANT,
      [`PATCH ${POLICY}`]: () => json({ policy: {}, warnings: [] }),
    })
    fireEvent.click(await quickButton(T.featureName.availability))
    await waitFor(() => expect(callsTo(fetchMock, POLICY)).toHaveLength(1))
    expect(body(fetchMock, POLICY)).toEqual({
      version: '8',
      availabilityState: 'OPEN',
    })
  })

  it('has no buttons once locked, for members, or in an inactive club', async () => {
    const locked = { [`GET ${PERF}`]: () => json(detail({ status: 'LOCKED' })) }
    open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...locked,
      ...NOT_PARTICIPANT,
    })
    await screen.findByText(T.banner.LOCKED?.(true) ?? '')
    expect(screen.queryByRole('button', { name: T.close })).toBeNull()
  })

  it('shows members neither the buttons nor the officer sections', async () => {
    open('/clubs/10/performances/31', 'MEMBER', NOT_PARTICIPANT)
    await screen.findByText(T.features)
    expect(screen.queryByRole('button', { name: T.close })).toBeNull()
    expect(screen.queryByRole('button', { name: T.open })).toBeNull()
    expect(screen.queryByText(T.readyTitle)).toBeNull()
  })

  it('hides the buttons while the club is inactive', async () => {
    open('/clubs/10/performances/31', 'CLUB_ADMIN', NOT_PARTICIPANT, {
      clubStatus: 'INACTIVE',
    })
    await screen.findByText(T.features)
    expect(screen.queryByRole('button', { name: T.close })).toBeNull()
    expect(screen.queryByRole('button', { name: T.open })).toBeNull()
  })
})

describe('PERF-003 8 readiness check', () => {
  it('shows the checklist of an ACTIVE performance', async () => {
    open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...NOT_PARTICIPANT,
      [`GET ${WARNINGS}`]: checklist,
    })
    await screen.findByText(T.readyTitle)
    await screen.findByText('드럼이 1명 부족합니다.')
    expect(screen.getByText(T.readySummary(5, 6))).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: P.required['L-05'] })
        .getAttribute('href'),
    ).toBe('/clubs/10/performances/31/members')
    expect(screen.getByText('참여 승인 대기 2명')).toBeTruthy()
  })

  it('is not shown for a DRAFT performance and does not call API-052', async () => {
    const { fetchMock } = open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...draft(),
      [`GET ${WARNINGS}`]: checklist,
    })
    await screen.findByText(T.banner.DRAFT?.(true) ?? '')
    expect(screen.queryByText(T.readyTitle)).toBeNull()
    expect(callsTo(fetchMock, WARNINGS)).toHaveLength(0)
  })
})
