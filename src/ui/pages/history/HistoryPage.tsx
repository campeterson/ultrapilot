import { useEffect } from 'react'
import { theme } from '../../theme'
import { useHasPanelTitleBar } from '../../shell/panel-title-context'
import { useHistoryStore } from '../../../state/history-store'
import { useFlightModeStore } from '../../../state/flight-mode-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { HISTORY_MODES } from '../../../data/logic/history/sites'
import { formatDate, formatMonth, monthOf } from '../../../data/logic/history/time'
import { buttonStyle, inputStyle, sectionStyle } from '../plan/plan-styles'
import { Chips, note } from './history-ui'
import { YearView } from './YearView'
import { MonthView } from './MonthView'
import { DayView } from './DayView'
import { HistorySettings } from './HistorySettings'

/** Wind History: past mornings per launch site — Year › Month › Day. */
export function HistoryPage() {
  const hasTitleBar = useHasPanelTitleBar()
  const flightMode = useFlightModeStore(s => s.mode)
  const { init, loaded, route, setRoute, mode, setSetting, siteId, message, setMessage } = useHistoryStore()
  const ctx = useHistoryContext()

  useEffect(() => { init(flightMode === 'lta' ? 'balloon' : 'ultralight') }, [init, flightMode])
  // A site that left History (or this mode) falls back to All
  useEffect(() => {
    if (loaded && siteId !== 'all' && !ctx.sites.some(s => s.id === siteId)) setSetting('siteId', 'all')
  }, [loaded, siteId, ctx.sites, setSetting])

  const crumbs: { label: string; go?: () => void }[] = []
  if (route.level !== 'settings') {
    const year = route.level === 'year' ? route.year : Number((route.level === 'month' ? route.month : route.date).slice(0, 4))
    crumbs.push({ label: String(year), go: route.level === 'year' ? undefined : () => setRoute({ level: 'year', year }) })
    if (route.level === 'month' || route.level === 'day') {
      const m = route.level === 'month' ? route.month : monthOf(route.date)
      crumbs.push({ label: formatMonth(m).split(' ')[0], go: route.level === 'day' ? () => setRoute({ level: 'month', month: m }) : undefined })
    }
    if (route.level === 'day') crumbs.push({ label: formatDate(route.date) })
  }

  return (
    <div style={{ padding: '12px', fontFamily: theme.font.primary, color: theme.colors.light }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
        {!hasTitleBar && <div style={{ fontSize: '17px', fontWeight: 700, color: theme.colors.cream, flex: 1 }}>Wind History</div>}
        {hasTitleBar && <div style={{ flex: 1 }} />}
        {route.level === 'settings'
          ? <button onClick={() => setRoute({ level: 'year', year: new Date().getFullYear() })} style={buttonStyle()}>Done</button>
          : <button onClick={() => setRoute({ level: 'settings' })} aria-label="History settings" style={buttonStyle()}>⚙ Limits &amp; windows</button>}
      </div>

      {route.level !== 'settings' && (
        <div style={sectionStyle}>
          <Chips value={mode ?? 'balloon'} options={HISTORY_MODES.map(m => ({ value: m.id, label: m.label }))} onChange={v => setSetting('mode', v)} />
          {ctx.sites.length > 1 && (
            <select value={siteId} onChange={e => setSetting('siteId', e.target.value)} aria-label="Launch site"
              style={{ ...inputStyle, marginTop: '8px' }}>
              <option value="all">All sites ({ctx.sites.length})</option>
              {ctx.sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '8px', alignItems: 'center' }}>
            {crumbs.map((c, i) => (
              <span key={i} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {i > 0 && <span style={{ color: theme.colors.dim }}>›</span>}
                {c.go
                  ? <button onClick={c.go} style={{ ...buttonStyle(), padding: '6px 10px', color: theme.colors.magenta }}>{c.label}</button>
                  : <span style={{ color: theme.colors.cream, fontSize: theme.size.small, padding: '0 6px' }}>{c.label}</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {message && (
        <div style={{ ...sectionStyle, display: 'flex', gap: '8px', alignItems: 'center' }}>
          <span style={{ flex: 1, fontSize: theme.size.small, color: theme.colors.cream }}>{message}</span>
          <button onClick={() => setMessage(null)} aria-label="Dismiss" style={{ ...buttonStyle(), padding: '6px' }}>✕</button>
        </div>
      )}

      {!loaded ? (
        <div style={note}>Loading…</div>
      ) : route.level === 'settings' ? (
        <HistorySettings />
      ) : ctx.sites.length === 0 ? (
        <div style={sectionStyle}>
          <div style={{ color: theme.colors.cream, fontSize: theme.size.body, marginBottom: '6px' }}>No launch sites with Fetch history on{ctx.launchSites.some(s => s.fetchHistory) ? ' for this mode' : ''} yet.</div>
          <div style={note}>
            On the <b>Places</b> page, edit a launch site and turn on <b>Fetch history</b>. History then scores each such site from
            its own weather and drifts it like the Flight Plan. Nothing is fetched until you tap Backfill on a month.
          </div>
        </div>
      ) : route.level === 'year' ? (
        <YearView year={route.year} />
      ) : route.level === 'month' ? (
        <MonthView month={route.month} />
      ) : (
        <DayView date={route.date} />
      )}
    </div>
  )
}
