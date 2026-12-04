import { theme } from '../../theme'
import { useUnits } from '../../hooks/useUnits'
import { useHistoryStore } from '../../../state/history-store'
import { modelLabel } from '../../../data/logic/forecast-logic'
import { distanceText, formatSpeed, SPEED_LABELS } from '../../../data/logic/units-logic'
import { formatSavedAt } from '../../../data/logic/history/time'
import type { DayModel } from '../../../data/logic/history/day'
import type { WindError } from '../../../data/logic/history/compare'
import { cruiseLabel } from '../../../data/logic/history/verdict'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { buttonStyle, sectionStyle, sectionTitle } from '../plan/plan-styles'
import { VerdictDot, note } from './history-ui'

/** Each saved forecast for the date against the actual. */
export function ComparePanel({ day }: { day: DayModel }) {
  const units = useUnits()
  const { mode, removeForecast } = useHistoryStore()
  const ctx = useHistoryContext()
  const alt = cruiseLabel(ctx.cruise)
  const err = (e: WindError | null) =>
    (e ? `${formatSpeed(e.speedKt, units.speed)} ${SPEED_LABELS[units.speed]}${e.dirDeg != null ? ` · ${Math.round(e.dirDeg)}°` : ''}` : '—')
  const miss = (nm: number | null) => (nm == null ? '—' : distanceText(nm, units.distance))
  return (
    <div style={sectionStyle}>
      <div style={sectionTitle}>Compare · forecast vs actual</div>
      {day.compare.map(row => (
        <div key={row.save.key} style={{ borderTop: `1px solid ${theme.colors.darkBorder}`, padding: '8px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ flex: 1, fontSize: theme.size.small, color: theme.colors.cream }}>
              Saved {formatSavedAt(row.save.savedAt)} · {Math.round(row.save.leadHours)} h lead · {modelLabel(row.save.model)}
            </span>
            <button onClick={() => row.save.records.forEach(r => r.id != null && removeForecast(r.id))} aria-label="Delete this saved forecast"
              style={{ ...buttonStyle(), padding: '6px', color: theme.colors.dim }}>🗑</button>
          </div>
          {row.sites.map(s => (
            <div key={s.site.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: theme.size.small, marginTop: '4px' }}>
              <VerdictDot v={s.forecast.verdict} size={10} title="Forecast" /><span style={{ color: theme.colors.dim }}>→</span>
              <VerdictDot v={s.actual.verdict} size={10} title="Actual" />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.site.name}</span>
              {mode === 'balloon' && <span style={{ fontFamily: theme.font.mono, color: theme.colors.cream }}>miss {miss(s.missNM)}</span>}
            </div>
          ))}
          <div style={{ fontSize: theme.size.small, color: theme.colors.light, marginTop: '6px', fontFamily: theme.font.mono }}>
            {mode === 'balloon'
              ? <>{alt} err {err(row.aloft)} · surface err {err(row.surface)}</>
              : <>surface err {err(row.surface)} · gust err {err(row.gust)}</>}
          </div>
        </div>
      ))}
      <div style={note}>
        Verdict: forecast → actual. {mode === 'balloon' ? `Miss: distance between the forecast and actual drift end points at ${alt}, ${ctx.plan.driftMinutes} min. ` : ''}
        Error: mean absolute speed (and direction) difference over the flight hours, averaged across sites.
      </div>
    </div>
  )
}
