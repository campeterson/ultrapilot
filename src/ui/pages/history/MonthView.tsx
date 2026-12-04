import { useMemo, useState } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { cellResult, countVerdicts, effectivePick, pickedWindows, siteResult } from '../../../data/logic/history/view'
import { best, type VerdictResult } from '../../../data/logic/history/verdict'
import { sitePointId, weatherPoints } from '../../../data/logic/history/sites'
import { addMonths, formatMonth, monthDates, todayLocal, weekday } from '../../../data/logic/history/time'
import { sectionStyle } from '../plan/plan-styles'
import { Stepper, VerdictDot, note, verdictColor } from './history-ui'
import { WindowPicker } from './WindowPicker'
import { BackfillBar } from './BackfillBar'

const CELL = 30
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

interface Row { id: string; label: string; color: string; indent: boolean; results: VerdictResult[]; groupId: string }

/** One row per group (expand for its sites), one column per day. */
export function MonthView({ month }: { month: string }) {
  const { setRoute, groupId, windowPick, forecasts } = useHistoryStore()
  const ctx = useHistoryContext()
  const [open, setOpen] = useState<Set<string>>(new Set())
  const today = todayLocal()
  const dates = monthDates(month)
  const pick = effectivePick(ctx, windowPick)

  const { rows, counts, forecastDates } = useMemo(() => {
    const ws = pickedWindows(ctx, pick)
    const groups = ctx.groups.filter(g => (groupId === 'all' || g.id === groupId) && ctx.sites.some(s => s.groupId === g.id))
    const rows: Row[] = []
    for (const g of groups) {
      rows.push({ id: g.id, label: g.name, color: g.color, indent: false, groupId: g.id,
        results: dates.map(d => (d < today ? cellResult(ctx, g.id, d, pick) : { verdict: 'grey', reason: null, worst: 0, altitude: null } as VerdictResult)) })
      if (open.has(g.id)) {
        for (const s of ctx.sites.filter(x => x.groupId === g.id)) {
          rows.push({ id: s.id, label: s.name, color: g.color, indent: true, groupId: g.id,
            results: dates.map(d => (d < today ? best(ws.map(w => siteResult(ctx, s, d, w))) : { verdict: 'grey', reason: null, worst: 0, altitude: null } as VerdictResult)) })
        }
      }
    }
    const top = dates.map(d => (d < today ? cellResult(ctx, groupId, d, pick).verdict : 'grey' as const))
    // A dot under a day: saved forecasts exist for one of these groups' points
    const pts = new Set(weatherPoints(ctx.groups, ctx.launchSites).filter(p => groupId === 'all' || p.groupId === groupId).map(p => p.id))
    ctx.sites.filter(s => groupId === 'all' || s.groupId === groupId).forEach(s => pts.add(sitePointId(s)))
    const forecastDates = new Set(forecasts.filter(f => pts.has(f.pointId) && f.date.startsWith(month)).map(f => f.date))
    return { rows, counts: countVerdicts(top), forecastDates }
  }, [ctx, pick, groupId, dates, today, open, forecasts, month])

  const toggle = (id: string) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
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
                  <button onClick={() => !r.indent && toggle(r.id)} disabled={r.indent}
                    style={{ minHeight: theme.tapTarget, width: '110px', display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none',
                      padding: r.indent ? '0 6px 0 20px' : '0 6px', cursor: r.indent ? 'default' : 'pointer', textAlign: 'left', fontFamily: theme.font.primary }}>
                    {!r.indent && <span style={{ color: theme.colors.dim, fontSize: theme.size.tiny }}>{open.has(r.id) ? '▾' : '▸'}</span>}
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: r.color, flexShrink: 0 }} />
                    <span style={{ fontSize: theme.size.tiny, color: r.indent ? theme.colors.light : theme.colors.cream, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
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
      <div style={note}>Tap a day for its tracks and hourly winds. ● = saved forecasts for that day (they never colour the grid).</div>
    </div>
  )
}
