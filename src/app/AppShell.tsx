import {
  BottomNavigation,
  BottomNavigationItem,
  Button,
  PushBadge,
  TopNavigation,
  TopNavigationButton,
  Typography,
  useThemeControl,
} from '@montage-ui/core'
import {
  IconCalendar,
  IconHome,
  IconMusicMicrophone,
  IconPerson,
  IconPersons,
} from '@montage-ui/icon'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import {
  NavLink,
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
  useParams,
} from 'react-router'
import { getHomeBadge } from '../features/home/api'
import { HOME_COPY } from '../features/home/copy'
import { isClubMember, useSession } from '../shared/auth/session'
import { readLastClubId } from '../shared/lib/lastClub'
import { COPY } from '../shared/ui/copy'
import { notFoundStore, warningsStore } from '../shared/ui/feedbackBus'
import { EmptyState, NotFoundView } from '../shared/ui/StateViews'
import { WarningBanner } from '../shared/ui/WarningBanner'
import { ClubSwitcher, useCurrentMembership } from './ClubSwitcher'
import type { RouteHandle } from './routes'

const SERVICE_NAME = COPY.serviceName

type NavItem = {
  id: string
  label: string
  to: string
  icon: ReactNode
  tab: boolean
  badge?: number
}

/** API-139: the home tab number. Decoration only, so a failure just hides it. */
function useHomeBadge(clubId: string | null) {
  const session = useSession()
  const { data } = useQuery({
    queryKey: ['home', clubId, 'badge'],
    // v5 rejects an `undefined` result (the old number would linger), so a failure is `null`.
    queryFn: () => getHomeBadge(clubId ?? '').catch((): null => null),
    enabled: clubId !== null && isClubMember(session, clubId),
  })
  return data ?? undefined
}

function useNavItems(): NavItem[] {
  const params = useParams()
  const session = useSession()
  const lastClubId = readLastClubId()
  const clubId =
    params.clubId ??
    (lastClubId && isClubMember(session, lastClubId) ? lastClubId : null)
  const clubBase = clubId ? `/clubs/${clubId}` : null
  const badge = useHomeBadge(clubId)
  return [
    {
      id: 'home',
      label: '홈',
      to: clubBase ?? '/',
      icon: <IconHome />,
      tab: true,
      badge,
    },
    {
      id: 'performances',
      label: '공연',
      to: clubBase ? `${clubBase}/performances` : '/',
      icon: <IconMusicMicrophone />,
      tab: true,
    },
    {
      id: 'calendar',
      label: '캘린더',
      to: '/calendar',
      icon: <IconCalendar />,
      tab: true,
    },
    // Side navigation only: the bottom bar has 4 tabs.
    {
      id: 'clubs',
      label: '동아리',
      to: '/clubs/search',
      icon: <IconPersons />,
      tab: false,
    },
    { id: 'me', label: '내 정보', to: '/me', icon: <IconPerson />, tab: true },
  ]
}

function activeId(pathname: string): string | undefined {
  if (pathname.startsWith('/calendar')) return 'calendar'
  if (pathname.startsWith('/me')) return 'me'
  if (/^\/clubs\/(search|join|new)/.test(pathname)) return 'clubs'
  if (/^\/clubs\/[^/]+\/performances/.test(pathname)) return 'performances'
  if (
    /^\/clubs\/[^/]+/.test(pathname) ||
    pathname === '/' ||
    pathname === '/start'
  )
    return 'home'
  return undefined
}

/** Temporary light/dark switch until the "내 정보" screen exists. */
function ThemeToggle() {
  const { theme, setTheme } = useThemeControl()
  return (
    <Button
      size="small"
      variant="outlined"
      color="assistive"
      aria-label={COPY.themeLabel}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      {theme === 'dark' ? '라이트 모드' : '다크 모드'}
    </Button>
  )
}

export function AppShell() {
  const session = useSession()
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const matches = useMatches()
  const items = useNavItems()
  const currentClub = useCurrentMembership()
  const notFound = notFoundStore.use()
  const warnings = warningsStore.use()

  useEffect(() => {
    notFoundStore.set(false)
    warningsStore.set([])
  }, [pathname])

  const handle = matches.at(-1)?.handle as RouteHandle | undefined
  const content = (
    <>
      <WarningBanner
        warnings={warnings}
        onClose={() => warningsStore.set([])}
      />
      {notFound ? <NotFoundView onHome={() => navigate('/')} /> : <Outlet />}
    </>
  )

  // Onboarding (AUTH-002) has no club to navigate to: no tabs or side menu. Neither does
  // the restore choice (AUTH-004), and it must render even if memberships fail to load.
  const bare =
    pathname === '/restore' ||
    session.status !== 'authenticated' ||
    session.me?.onboardingRequired
  if (bare) {
    return (
      <div className="shell-bare">
        <main className="main-inner">
          {session.status === 'error' && pathname !== '/restore' ? (
            <EmptyState
              description={COPY.unknownError}
              actionLabel={COPY.retry}
              onAction={() =>
                void queryClient.refetchQueries({ queryKey: ['me'] })
              }
            />
          ) : (
            content
          )}
          <footer className="attribution">{COPY.attribution}</footer>
        </main>
      </div>
    )
  }

  const current = activeId(pathname)
  return (
    <div className="shell">
      <aside className="sidenav" aria-label="주 메뉴">
        <Typography variant="heading2" weight="bold" className="sidenav-brand">
          {SERVICE_NAME}
        </Typography>
        <ClubSwitcher variant="dropdown" />
        <nav className="sidenav-list">
          {items.map((item) => (
            <NavLink
              key={item.id}
              to={item.to}
              className={`sidenav-item${current === item.id ? ' is-active' : ''}`}
              aria-current={current === item.id ? 'page' : undefined}
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidenav-footer">
          <ThemeToggle />
        </div>
      </aside>

      <header className="topbar">
        {handle?.sub ? (
          <TopNavigation
            leadingContent={
              <TopNavigationButton
                variant="back-button"
                aria-label="뒤로"
                onClick={() => navigate(-1)}
              />
            }
            trailingContent={<ThemeToggle />}
          >
            {handle.title}
          </TopNavigation>
        ) : (
          <TopNavigation variant="display" trailingContent={<ThemeToggle />}>
            {currentClub ? <ClubSwitcher variant="sheet" /> : SERVICE_NAME}
          </TopNavigation>
        )}
      </header>

      <main className="main" id="main">
        {/* G-08 / COM-001 1: once for every club screen; sticks to the top of the scroll area. */}
        {currentClub?.club.status === 'INACTIVE' ? (
          <div className="club-inactive-banner" role="status">
            <Typography variant="body2">{HOME_COPY.clubInactive}</Typography>
          </div>
        ) : null}
        <div className="main-inner">
          {content}
          <footer className="attribution">{COPY.attribution}</footer>
        </div>
      </main>

      <nav className="tabbar" aria-label="하단 메뉴">
        <BottomNavigation
          value={current}
          onValueChange={(id) =>
            navigate(items.find((i) => i.id === id)?.to ?? '/')
          }
        >
          {items
            .filter((i) => i.tab)
            .map((i) => (
              <BottomNavigationItem
                key={i.id}
                value={i.id}
                label={i.label}
                icon={
                  i.badge ? (
                    <PushBadge
                      text={i.badge > 99 ? '99+' : i.badge}
                      aria-label={HOME_COPY.tabBadge(i.badge)}
                    >
                      {i.icon}
                    </PushBadge>
                  ) : (
                    i.icon
                  )
                }
              />
            ))}
        </BottomNavigation>
      </nav>
    </div>
  )
}
