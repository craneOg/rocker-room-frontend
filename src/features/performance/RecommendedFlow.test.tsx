import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  apiError,
  callsTo,
  json,
  setupDom,
  type Route,
} from '../../test/harness'
import { detail, open, PERF } from './viewTestKit'
import { VIEW_COPY as T } from './viewCopy'

setupDom()

beforeEach(() => {
  Element.prototype.getAnimations = () => []
})

const NOT_PARTICIPANT: Record<string, Route> = {
  [`GET ${PERF}/members/me`]: () => apiError('NOT_FOUND', 404),
}
const song = (id: string, setlistOrder: number | null) => ({
  song: { id, title: id, setlistOrder },
  sessions: [],
})
const setlist = (...orders: (number | null)[]) => ({
  [`GET ${PERF}/setlist`]: () =>
    json({
      items: orders.map((o, i) => song(`s${i}`, o)),
      performanceVersion: '8',
    }),
})
// The step link (the tab bar has a link of the same name).
const step = (name: string) =>
  screen.getAllByRole('link', { name }).find((a) => a.closest('ol'))
const mark = (name: string) => step(name)?.closest('li')?.textContent

describe('PERF-003 7 recommended flow', () => {
  it('lists the preset steps with auto completion and remembers the fold', async () => {
    open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      [`GET ${PERF}`]: () =>
        json(detail({ status: 'ACTIVE' }, { applicationState: 'CLOSED' })),
      ...NOT_PARTICIPANT,
    })
    await screen.findByRole('link', { name: '참여자 모집' })
    // CLOSED application and 7 participants: done.
    expect(mark('참여자 모집')).toContain('✓')
    expect(step('참여자 모집')?.getAttribute('href')).toBe(
      '/clubs/10/performances/31/members',
    )
    expect(mark('팀 편성')).toContain('✓')
    expect(mark('합주')).toContain('○')
    fireEvent.click(screen.getByRole('button', { name: T.flowCollapse }))
    expect(screen.queryByRole('link', { name: '참여자 모집' })).toBeNull()
    expect(localStorage.getItem('perfFlowCollapsed')).toBe('1')
  })

  it('starts collapsed when the device remembers it', async () => {
    localStorage.setItem('perfFlowCollapsed', '1')
    open('/clubs/10/performances/31', 'CLUB_ADMIN', NOT_PARTICIPANT)
    await screen.findByRole('button', { name: T.flowExpand })
    expect(screen.queryByRole('link', { name: '참여자 모집' })).toBeNull()
  })

  it('is not shown to members', async () => {
    open('/clubs/10/performances/31', 'MEMBER', NOT_PARTICIPANT)
    await screen.findByText(T.features)
    expect(screen.queryByText(T.flowTitle)).toBeNull()
  })

  it('completes the setlist step only when all confirmed songs have an order', async () => {
    open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...NOT_PARTICIPANT,
      ...setlist(1, 2),
    })
    await screen.findByText(T.flowTitle)
    await waitFor(() => expect(mark('세트리스트')).toContain('✓'))
  })

  it('leaves the setlist step open while a song has no order', async () => {
    const { fetchMock } = open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      ...NOT_PARTICIPANT,
      ...setlist(1, null),
    })
    await screen.findByText(T.flowTitle)
    // The setlist has been read before the step is judged still open.
    await waitFor(() =>
      expect(callsTo(fetchMock, `${PERF}/setlist`)).toHaveLength(1),
    )
    await new Promise((r) => setTimeout(r, 50))
    expect(mark('세트리스트')).toContain('○')
  })

  it('does not complete the setlist step of an empty setlist, even when LOCKED', async () => {
    const { fetchMock } = open('/clubs/10/performances/31', 'CLUB_ADMIN', {
      [`GET ${PERF}`]: () => json(detail({ status: 'LOCKED' })),
      ...NOT_PARTICIPANT,
    })
    await screen.findByText(T.flowTitle)
    // The setlist has been read before the step is judged still open.
    await waitFor(() =>
      expect(callsTo(fetchMock, `${PERF}/setlist`)).toHaveLength(1),
    )
    await new Promise((r) => setTimeout(r, 50))
    expect(mark('세트리스트')).toContain('○')
  })
})
