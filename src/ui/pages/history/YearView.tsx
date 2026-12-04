import { useMemo } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { cellResult, countVerdicts, effectivePick, monthHasData } from '../../../data/logic/history/view'
import { formatMonth, monthDates, todayLocal, weekday } from '../../../data/logic/history/time'
import { cruiseLabel, type Verdict } from '../../../data/logic/history/verdict'
import { sectionStyle } from '../plan/plan-styles'
import { Stepper, VerdictDot, note, verdictColor } from './history-ui'
import { WindowPicker } from './WindowPicker'

/** Twelve month grids; each day is the best of the picked sites. */
export function YearView({ year }: { year: number }) {
  const { setRoute, siteId, windowPick } = useHistoryStore()
  const ctx = useHistoryContext()
  const today = todayLocal()
  const pick = effectivePick(ctx, windowPick)

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`
    const dates = monthDates(month)
    const days = dates.map(d => ({ date: d, v: (d < today ? cellResult(ctx, siteId, d, pick).verdict : 'grey') as Verdict }))
    return { month, days, counts: countVerdicts(days.map(d => d.v)), hasData: monthHasData(ctx, siteId, dates.filter(d => d < today)) }
  }), [ctx, year, siteId, pick, today])

  return (
    <div>
      <Stepper title={String(year)} onPrev={() => setRoute({ level: 'year', year: year - 1 })} onNext={() => setRoute({ level: 'year', year: year + 1 })} />
      <WindowPicker allowAny />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '8px' }}>
        {months.map(m => (
          <div key={m.month} style={{ ...sectionStyle, marginBottom: 0, padding: '8px' }}>
            <button onClick={() => setRoute({ level: 'month', month: m.month })}
              style={{ width: '100%', minHeight: theme.tapTarget, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0, fontFamily: theme.font.primary }}>
              <div style={{ color: theme.colors.cream, fontWeight: 700, fontSize: theme.size.small }}>{formatMonth(m.month).split(' ')[0]}</div>
              <div style={{ display: 'flex', gap: '8px', fontSize: theme.size.tiny, color: theme.colors.dim, alignItems: 'center' }}>
                {m.hasData ? (
                  <>
                    <span><VerdictDot v="green" size={8} /> {m.counts.green}</span>
                    <span><VerdictDot v="yellow" size={8} /> {m.counts.yellow}</span>
                    <span><VerdictDot v="red" size={8} /> {m.counts.red}</span>
                  </>
                ) : <span style={{ opacity: 0.6 }}>{m.month < today.slice(0, 7) || m.month === today.slice(0, 7) ? 'Backfill?' : ''}</span>}
              </div>
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', marginTop: '4px' }}>
              {Array.from({ length: weekday(m.days[0].date) }, (_, i) => <span key={`pad${i}`} />)}
              {m.days.map(d => (
                <button key={d.date} onClick={() => setRoute({ level: 'day', date: d.date })} title={d.date}
                  aria-label={`${d.date} ${d.v}`}
                  style={{ aspectRatio: '1', minWidth: 0, padding: 0, border: d.date === today ? `1px solid ${theme.colors.cream}` : 'none', borderRadius: '3px',
                    background: verdictColor(d.v), opacity: d.date >= today ? 0.35 : 1, cursor: 'pointer' }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div style={{ ...note, marginTop: '8px' }}>
        Each day shows the best site: a 60 min flight from the window’s launch time, with the wind checked at the Flight Plan’s
        {' '}cruise altitude ({cruiseLabel(ctx.cruise)}; ground weather only in Ultralight). Colours come from stored actuals only — saved forecasts never change them. Tap a month to backfill it.
      </div>
    </div>
  )
}
