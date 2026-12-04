import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { usePlacesStore } from '../../../state/places-store'
import { monthNeeds } from '../../../data/logic/history/backfill'
import { historySites } from '../../../data/logic/history/sites'
import { SITES_PER_REQUEST } from '../../../data/logic/history/open-meteo'
import { formatMonth, todayLocal } from '../../../data/logic/history/time'
import { buttonStyle, sectionStyle } from '../plan/plan-styles'
import { note } from './history-ui'

/** The month's fetch prompts. Every fetch starts here, from a tap. */
export function BackfillBar({ month }: { month: string }) {
  const { actuals, windows, limits, siteId, job, backfill, cancelBackfill, months } = useHistoryStore()
  const launchSites = usePlacesStore(s => s.launchSites)
  const today = todayLocal()
  const pts = historySites(launchSites).filter(s => siteId === 'all' || s.id === siteId)
  const needs = monthNeeds(pts, month, actuals, windows, limits, today)
  const name = formatMonth(month)
  const incomplete = months.some(m => m.month === month && m.status === 'partial' && pts.some(p => p.id === m.siteId))

  if (job) {
    return (
      <div style={{ ...sectionStyle, display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ flex: 1, fontSize: theme.size.small, color: theme.colors.cream }}>
          {job.month === month ? '' : `${formatMonth(job.month)}: `}{job.progress}
        </span>
        <button onClick={cancelBackfill} style={buttonStyle()}>Cancel</button>
      </div>
    )
  }
  if (!pts.length) return null
  if (needs.pastDays === 0) {
    return <div style={{ ...note, marginBottom: '10px' }}>{name} has no past days yet — actuals are stored only for dates before today.</div>
  }

  const btn = { ...buttonStyle(true), width: '100%', marginTop: '6px' }
  return (
    <div style={sectionStyle}>
      {needs.missing.length > 0 ? (
        <button onClick={() => backfill(month, 'missing')} style={btn}>Backfill history for {name}?</button>
      ) : needs.provisional.length > 0 ? (
        <button onClick={() => backfill(month, 'refresh')} style={{ ...buttonStyle(), width: '100%' }}>Refresh recent days</button>
      ) : (
        <div style={{ fontSize: theme.size.small, color: theme.colors.dim }}>All past days stored.</div>
      )}
      {needs.windowGaps.map(g => (
        <button key={g.window.id} onClick={() => backfill(month, 'window', g.window.id)} style={{ ...buttonStyle(), width: '100%', marginTop: '6px' }}>
          Backfill {g.window.name} hours for {name}?
        </button>
      ))}
      <div style={{ ...note, marginTop: '6px' }}>
        {needs.missing.length > 0
          ? `${needs.missing.length} site${needs.missing.length === 1 ? '' : 's'} (${needs.missing.map(p => p.name).join(', ')}), up to ${SITES_PER_REQUEST} per request to the Open-Meteo Historical Forecast API, HRRR first.`
          : needs.provisional.length > 0
            ? 'Days fetched within 3 days of their date are provisional and can be refreshed; final days are never overwritten.'
            : 'Final days are never overwritten.'}
        {incomplete && ' Last fetch was interrupted — this month is marked incomplete.'}
      </div>
    </div>
  )
}
