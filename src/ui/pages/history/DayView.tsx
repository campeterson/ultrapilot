import { useMemo, useState } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { usePlacesStore } from '../../../state/places-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import type { FlightPlanView } from '../../hooks/useFlightPlan'
import { buildDay, summarizeHours, wxLabel, type DaySite, type DaySource } from '../../../data/logic/history/day'
import { sitesIn } from '../../../data/logic/history/view'
import { addDays, formatClock, formatDate, formatSavedAt, todayLocal } from '../../../data/logic/history/time'
import { modelLabel } from '../../../data/logic/forecast-logic'
import { chipStyle, sectionStyle, sectionTitle } from '../plan/plan-styles'
import { SiteResultCard } from '../plan/SiteResultCard'
import { DriftOptions } from '../plan/DriftOptions'
import { DriftLegend } from '../plan/HourScrubber'
import { AltitudeControls } from '../plan/AltitudeControls'
import { Chips, Stepper, VerdictDot, note } from './history-ui'
import { DayMap } from './DayMap'
import { ComparePanel } from './ComparePanel'
import { GroundTable } from './HourTables'

/** What a site's card shows: the actual, else the first shown saved forecast. */
function shown(s: DaySite, hidden: Set<string>): { src: DaySource; label: string } | null {
  if (s.actual) return { src: s.actual, label: `Actual · ${modelLabel(s.actual.record.model)} · ${s.actual.record.quality}` }
  const key = Object.keys(s.forecasts).find(k => !hidden.has(k))
  return key ? { src: s.forecasts[key], label: `Forecast · saved ${formatSavedAt(key)}` } : null
}

/** One date, run through the Flight Plan: tracks per altitude (Balloon) or
 *  ground tables (Ultralight), per site. */
export function DayView({ date }: { date: string }) {
  const { setRoute, siteId, forecasts } = useHistoryStore()
  const zones = usePlacesStore(s => s.zones)
  const hasZones = zones.length > 0
  const ctx = useHistoryContext()
  const today = todayLocal()
  const [windowId, setWindowId] = useState<string | null>(null)
  const w = ctx.windows.find(x => x.id === windowId) ?? ctx.windows[0]
  const [hiddenSaves, setHiddenSaves] = useState<Set<string>>(new Set())
  const [showActual, setShowActual] = useState(true)
  const balloon = ctx.mode === 'balloon'
  const p = ctx.plan

  const day = useMemo(() => (w ? buildDay(ctx, sitesIn(ctx, siteId), date, w, p, forecasts, zones) : null),
    [ctx, siteId, date, w, p, forecasts, zones])
  const view = useMemo<FlightPlanView | null>(() => {
    if (!day) return null
    const ts = day.sites[0]?.launchTs ?? 0
    return {
      sites: day.sites.map(s => s.site), baseTs: ts, ts, altitudesFt: p.altitudesFt,
      plans: showActual ? day.sites.flatMap(s => (s.actual ? [s.actual.plan] : [])) : [],
      needsFetch: false, compare: p.compare, cruiseIndex: p.cruiseIndex,
    }
  }, [day, p, showActual])
  const shownSaves = useMemo(() => new Set((day?.saves ?? []).map(s => s.key).filter(k => !hiddenSaves.has(k))), [day, hiddenSaves])

  const toggleSave = (key: string) => setHiddenSaves(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })

  return (
    <div>
      <Stepper title={formatDate(date)} onPrev={() => setRoute({ level: 'day', date: addDays(date, -1) })}
        onNext={() => setRoute({ level: 'day', date: addDays(date, 1) })} />

      {ctx.windows.length > 1 && (
        <div style={{ marginBottom: '10px' }}>
          <Chips value={w?.id ?? ''} options={ctx.windows.map(x => ({ value: x.id, label: x.name }))} onChange={setWindowId} />
        </div>
      )}
      {!w && <div style={note}>No window is enabled for this mode — add one in ⚙ Limits &amp; windows.</div>}

      {day && view && (
        <>
          {date >= today && (
            <div style={{ ...sectionStyle, fontSize: theme.size.small }}>
              {date === today ? 'Today' : 'This date'} isn’t history yet. Plan it in <b>Flight Plan</b> and tap <b>Save forecast</b> — saved forecasts show here, dashed.
            </div>
          )}
          {date < today && !day.hasActual && (
            <div style={{ ...sectionStyle, fontSize: theme.size.small }}>
              {day.saves.length ? 'No actual yet: backfill after this date.' : 'No actual stored for this date.'}{' '}
              <button onClick={() => setRoute({ level: 'month', month: date.slice(0, 7) })} style={{ ...chipStyle(false), flex: 'none', display: 'inline-block', padding: '6px 10px' }}>Go to month to backfill</button>
            </div>
          )}

          {balloon && (
            <div style={sectionStyle}>
              <div style={sectionTitle}>Drift · {w?.name} · launch {day.sites[0] ? formatClock(day.sites[0].launchMin) : ''}</div>
              {(day.hasActual || day.saves.length > 0) && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  {day.hasActual && <button style={{ ...chipStyle(showActual), flex: 'none' }} onClick={() => setShowActual(v => !v)}>Actual</button>}
                  {day.saves.map(s => (
                    <button key={s.key} style={{ ...chipStyle(!hiddenSaves.has(s.key)), flex: 'none' }} onClick={() => toggleSave(s.key)}>
                      Forecast · saved {formatSavedAt(s.savedAt)} · {Math.round(s.leadHours)} h lead
                    </button>
                  ))}
                </div>
              )}
              <DayMap day={day} view={view} shownSaves={shownSaves} />
              <DriftOptions view={view} />
              <DriftLegend altitudesFt={view.altitudesFt} cruiseIndex={view.cruiseIndex} compare={view.compare} sites={view.sites} />
              <AltitudeControls altitudesFt={p.altitudesFt} />
              <div style={{ ...note, marginTop: '6px' }}>
                The Flight Plan’s drift, run on what the model analysed that morning: one track per altitude, dots every 15 min.
                Dashed grey = a saved forecast at the cruise altitude. Altitudes, cruise and duration are shared with Flight Plan.
                No climb or descent; the model has no valley drainage, fog or inversions.
              </div>
            </div>
          )}

          {day.sites.map((s, i) => {
            const pick = shown(s, hiddenSaves)
            const ground = pick ? summarizeHours(pick.src.hours, s.launchMin, s.keys) : null
            const model = s.actual ? s.actual.record.model : (day.saves.find(x => s.forecasts[x.key] && !hiddenSaves.has(x.key))?.model ?? '')
            return (
              <div key={s.site.id}>
                <div style={{ ...sectionStyle, marginBottom: balloon && pick ? '4px' : '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <VerdictDot v={pick?.src.verdict.verdict ?? 'grey'} />
                    <span style={{ flex: 1, color: theme.colors.cream, fontSize: theme.size.body }}>{s.site.name}</span>
                    <span style={{ color: theme.colors.dim, fontSize: theme.size.tiny }}>launch {formatClock(s.launchMin)}</span>
                  </div>
                  <div style={{ fontSize: theme.size.small, color: theme.colors.light, marginTop: '2px', paddingLeft: '20px' }}>
                    {pick ? (pick.src.verdict.reason ?? 'inside every limit') : 'no data'}
                    {pick && <span style={{ color: s.actual ? theme.colors.dim : theme.colors.forecastTrack }}> · {pick.label}</span>}
                  </div>
                  {ground && balloon && (
                    <div style={{ ...note, paddingLeft: '20px', marginTop: '2px' }}>
                      Ground {ground.tempAtLaunchC != null ? `${Math.round(ground.tempAtLaunchC)} °C at launch` : '—'} · precip {ground.precipMm.toFixed(1)} mm
                      {' '}· CAPE {ground.capeMax ?? '—'} J/kg · {ground.wxCodes.length ? ground.wxCodes.map(wxLabel).join(', ') : '—'}
                    </div>
                  )}
                  {ground && !balloon && <div style={{ marginTop: '6px' }}><GroundTable s={ground} /></div>}
                  {s.actual?.record.notes?.length ? <div style={{ ...note, paddingLeft: '20px', marginTop: '2px' }}>{s.actual.record.notes.join(' · ')}</div> : null}
                </div>
                {balloon && pick && (
                  <SiteResultCard plan={pick.src.plan} number={i + 1} cruiseIndex={p.cruiseIndex} compare={p.compare} model={model} hasZones={hasZones} />
                )}
              </div>
            )
          })}

          {day.compare.length > 0 && <ComparePanel day={day} />}
        </>
      )}
    </div>
  )
}
