import { Typography } from '@montage-ui/core'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { getChecklist, resolvePath, warningsKey } from './policyApi'
import { STATUS_COPY as P } from './policyCopy'
import { VIEW_COPY as T } from './viewCopy'
import './policy.css'

/** PERF-003 8: the home checklist (HOME-001 6) of this performance, opened; ACTIVE only. */
export function ReadinessCheck({
  clubId,
  performanceId,
  base,
}: {
  clubId: string
  performanceId: string
  base: string
}) {
  // confirmed 2026-12-10: row text is API-052's message plus PERF-005's required-condition labels.
  const check = useQuery({
    queryKey: warningsKey(clubId, performanceId),
    queryFn: () => getChecklist(clubId, performanceId),
    // PERF-005 must not reuse this result for a lock.
    gcTime: 0,
  })
  const items = check.data?.items
  if (!items) return null
  const unmetOf = (id: string) =>
    items.filter((i) => i.checkId === id && i.result === 'UNMET')
  const ids = Object.keys(P.required)
  const done = ids.filter((id) => unmetOf(id).length === 0).length
  const warnings = items.filter((i) => i.result === 'WARNING')
  return (
    <section className="perf-section" aria-label={T.readyTitle}>
      <Typography variant="body1" weight="bold" as="h2">
        {T.readyTitle}
      </Typography>
      <Typography variant="body2">
        {T.readySummary(done, ids.length)}
      </Typography>
      <ul className="status-checks">
        {ids.map((id) => {
          const unmet = unmetOf(id)
          const to = resolvePath(id)
          const label = P.required[id]
          return (
            <li key={id}>
              <span
                aria-label={unmet.length ? P.checkMarkUnmet : P.checkMarkOk}
              >
                {unmet.length ? '✕' : '✓'}
              </span>
              {to ? (
                <Link to={`${base}/${to}`}>{label}</Link>
              ) : (
                <Typography variant="body2">{label}</Typography>
              )}
              {unmet.length ? (
                <ul>
                  {unmet.map((i) => (
                    <li key={`${i.targetId}:${i.message}`}>{i.message}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          )
        })}
        {warnings.map((i) => (
          <li key={`${i.checkId}:${i.targetId}:${i.message}`}>
            <span aria-label={P.checkMarkWarning}>△</span>
            <Typography variant="body2">{i.message}</Typography>
          </li>
        ))}
      </ul>
    </section>
  )
}
