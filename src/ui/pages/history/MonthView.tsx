import { useMemo } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { cellResult, countVerdicts, effectivePick, pickedWindows, siteResult, sitesIn } from '../../../data/logic/history/view'
import { best, type VerdictResult } from '../../../data/logic/history/verdict'
import { addMonths, formatMonth, monthDates, todayLocal, weekday } from '../../../data/logic/history/time'
import { sectionStyle } from '../plan/plan-styles'
import { Stepper, VerdictDot, note, verdictColor } from './history-ui'
import { WindowPicker } from './WindowPicker'
import { BackfillBar } from './BackfillBar'

const CELL = 30
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const FUTURE: VerdictResult = { verdict: 'grey', reason: null, worst: 0 }

interface Row { id: string; label: string; best: boolean; results: VerdictResult[] }

/** One row per site (plus a "best" row when there are several), one column per day. */
export function MonthView({ month }: { month: string }) {
  const { setRoute, siteId, windowPick, forecasts, setSetting } = useHistoryStore()
  const ctx = useHistoryContext()
  const today = todayLocal()
  const dates = monthDates(month)
  const pick = effectivePick(ctx, windowPick)

  const { rows, counts, forecastDates } = useMemo(() => {
    const ws = pickedWindows(ctx, pick)
    const sites = sitesIn(ctx, siteId)
    const top = dates.map(d => (d < today ? cellResult(ctx, siteId, d, pick) : FUTURE))
    const rows: Row[] = sites.length > 1 ? [{ id: 'best', label: 'Best site', best: true, results: top }] : []
    for (const s of sites) {
      rows.push({ id: s.id, label: s.name, best: false,
        results: dates.map(d => (d < today ? best(ws.map(w => siteResult(ctx, s, d, w))) : FUTURE)) })
    }
    // A dot under a day: saved forecasts exist for one of these sites
    const ids = new Set(sites.map(s => s.id))
    const forecastDates = new Set(forecasts.filter(f => ids.has(f.siteId) && f.date.startsWith(month)).map(f => f.date))
    return { rows, counts: countVerdicts(top.map(r => r.verdict)), forecastDates }
  }, [ctx, pick, siteId, dates, today, forecasts, month])

  const goDay = (date: string) => setRoute({ level: 'day', date })

  return (
    <div>
      <Stepper title={formatMonth(month)} onPrev={() => setRoute({ level: 'month', month: addMonths(month, -1) })}
        onNext={() => setRoute({ level: 'month', month: addMonths(month, 1) })} />
      <BackfillBar month={month} />
      <WindowPicker allowAny />
      <div style={{ display: 'flex', gap: '12px', fontSize: theme.size.small, marginBottom: '8px', alignItems: 'center' }}>
        <span><VerdictDot v="green" size={10} /> {counts.green} flyable</span>
        <span><VerdictDot v="yellow" size={10} /> {counts.yellow} marginal</span>
        <span><VerdictDot v="red" size={10} /> {counts.red} no-go</span>
      </div>

      <div style={{ ...sectionStyle, padding: 0, overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ position: 'sticky', left: 0, background: theme.colors.darkCard, minWidth: '110px' }} />
              {dates.map(d => (
                <th key={d} style={{ width: CELL, minWidth: CELL, fontSize: theme.size.tiny, color: d === today ? theme.colors.cream : theme.colors.dim, fontWeight: 400, padding: '4px 0' }}>
                  <div>{DAY_LETTERS[weekday(d)]}</div><div>{Number(d.slice(8))}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} style={{ borderTop: `1px solid ${theme.colors.darkBorder}` }}>
                <td style={{ position: 'sticky', left: 0, background: theme.colors.darkCard, zIndex: 1, padding: 0 }}>
                  <button onClick={() => !r.best && setSetting('siteId', r.id)} disabled={r.best}
                    title={r.best ? undefined : `Show only ${r.label}`}
                    style={{ minHeight: theme.tapTarget, width: '110px', display: 'flex', alignItems: 'center', background: 'none', border: 'none',
                      padding: '0 6px', cursor: r.best ? 'default' : 'pointer', textAlign: 'left', fontFamily: theme.font.primary }}>
                    <span style={{ fontSize: theme.size.tiny, color: r.best ? theme.colors.cream : theme.colors.light, fontWeight: r.best ? 700 : 400,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
                  </button>
                </td>
                {r.results.map((res, i) => (
                  <td key={dates[i]} style={{ padding: '2px' }}>
                    <button onClick={() => goDay(dates[i])} title={`${dates[i]}${res.reason ? ` · ${res.reason}` : ''}`} aria-label={`${dates[i]} ${res.verdict}`}
                      style={{ width: CELL - 4, height: CELL + 8, border: 'none', borderRadius: '4px', padding: 0, cursor: 'pointer',
                        background: verdictColor(res.verdict), opacity: dates[i] >= today ? 0.35 : 1 }} />
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td style={{ position: 'sticky', left: 0, background: theme.colors.darkCard, fontSize: theme.size.tiny, color: theme.colors.dim, padding: '2px 6px' }}>forecasts</td>
              {dates.map(d => (
                <td key={d} style={{ textAlign: 'center', color: theme.colors.cream, fontSize: '10px', lineHeight: 1 }}>{forecastDates.has(d) ? '●' : ''}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div style={note}>Tap a day for its drift tracks and winds; tap a site name to show only that site. ● = saved forecasts for that day (they never colour the grid).</div>
    </div>
  )
}
