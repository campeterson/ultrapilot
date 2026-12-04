import { useMemo, useState } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { usePlacesStore } from '../../../state/places-store'
import { useHistoryContext } from '../../hooks/useHistoryContext'
import { useUnits } from '../../hooks/useUnits'
import { buildDay, summarizeHours } from '../../../data/logic/history/day'
import { addDays, formatClock, formatDate, formatSavedAt, todayLocal } from '../../../data/logic/history/time'
import { modelLabel } from '../../../data/logic/forecast-logic'
import { compassPoint, formatDeg } from '../../../data/logic/gps-logic'
import { distanceText } from '../../../data/logic/units-logic'
import { zoneRatingLabel } from '../../../data/logic/zone-logic'
import { ZONE_COLORS } from '../map/place-layers'
import type { HistoryMapOptions } from '../map/history-layers'
import { chipStyle, sectionStyle, sectionTitle } from '../plan/plan-styles'
import { Chips, Stepper, VerdictDot, note } from './history-ui'
import { DayMap } from './DayMap'
import { ComparePanel } from './ComparePanel'
import { GroundTable, WindTable } from './HourTables'

/** One date: tracks (Balloon) or ground tables (Ultralight), per site. */
export function DayView({ date }: { date: string }) {
  const { setRoute, groupId, forecasts, dayAltitude, dayDuration, setSetting } = useHistoryStore()
  const zones = usePlacesStore(s => s.zones)
  const ctx = useHistoryContext()
  const units = useUnits()
  const today = todayLocal()
  const [windowId, setWindowId] = useState<string | null>(null)
  const w = ctx.windows.find(x => x.id === windowId) ?? ctx.windows[0]
  const [hiddenSaves, setHiddenSaves] = useState<Set<string>>(new Set())
  const [showActual, setShowActual] = useState(true)
  const balloon = ctx.mode === 'balloon'

  const day = useMemo(() => (w ? buildDay(ctx, ctx.launchSites, groupId, date, w, dayAltitude, dayDuration, forecasts, zones) : null),
    [ctx, groupId, date, w, dayAltitude, dayDuration, forecasts, zones])
  const mapOptions = useMemo<HistoryMapOptions>(() => ({
    altitude: dayAltitude, duration: dayDuration, showActual,
    shownSaves: new Set((day?.saves ?? []).map(s => s.key).filter(k => !hiddenSaves.has(k))),
  }), [dayAltitude, dayDuration, showActual, day, hiddenSaves])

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

      {day && (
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
              <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                <button style={chipStyle(dayAltitude === 500)} onClick={() => setSetting('dayAltitude', 500)}>500 ft</button>
                <button style={chipStyle(dayAltitude === 1000)} onClick={() => setSetting('dayAltitude', 1000)}>1,000 ft</button>
                <button style={chipStyle(dayDuration === 60)} onClick={() => setSetting('dayDuration', 60)}>60 min</button>
                <button style={chipStyle(dayDuration === 90)} onClick={() => setSetting('dayDuration', 90)}>90 min</button>
              </div>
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
              <DayMap day={day} options={mapOptions} />
              <div style={note}>Solid = actual (group colour), dashed grey = saved forecast. Constant altitude, no climb or descent; the model has no valley drainage, fog or inversions.</div>
            </div>
          )}

          <div style={sectionStyle}>
            <div style={sectionTitle}>Sites · {w?.name} · launch + {dayDuration} min{balloon ? ` at ${dayAltitude === 1000 ? '1,000' : '500'} ft` : ''}</div>
            {day.sites.map(s => {
              const src = s.actual ?? Object.values(s.forecasts)[0] ?? null
              const isForecast = !s.actual && !!src
              const tr = src?.tracks[dayAltitude]
              const end = dayDuration === 90 ? tr?.at90 : tr?.at60
              return (
                <div key={s.site.id} style={{ borderTop: `1px solid ${theme.colors.darkBorder}`, padding: '8px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <VerdictDot v={src?.verdict.verdict ?? 'grey'} />
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: s.group.color }} />
                    <span style={{ flex: 1, color: theme.colors.cream, fontSize: theme.size.body }}>{s.site.name}</span>
                    <span style={{ color: theme.colors.dim, fontSize: theme.size.tiny }}>launch {formatClock(s.launchMin)}</span>
                  </div>
                  <div style={{ fontSize: theme.size.small, color: theme.colors.light, marginTop: '2px', paddingLeft: '20px' }}>
                    {isForecast && <span style={{ color: theme.colors.forecastTrack }}>forecast · </span>}
                    {src ? (src.verdict.reason ?? 'inside every limit') : 'no data'}
                    {balloon && end && <> · lands {distanceText(end.distNM, units.distance)} {formatDeg(end.bearingDeg)} {compassPoint(end.bearingDeg)}</>}
                    {balloon && end?.zone && <span style={{ color: ZONE_COLORS[end.zone.rating] }}> · {end.zone.name} ({zoneRatingLabel(end.zone.rating)})</span>}
                    {balloon && src && !end && tr === null && ' · no wind data aloft'}
                  </div>
                </div>
              )
            })}
          </div>

          {day.points.map(p => {
            const rec = p.actual
            const fallback = day.saves.map(s => s.records.find(r => r.pointId === p.point.id)).find(Boolean)
            const hours = rec?.hours ?? fallback?.hours
            if (!hours) return null
            const summary = summarizeHours(hours, p.launchMin, p.keys)
            const users = ctx.sites.filter(s => (s.ownWeatherPoint ? s.id : s.groupId) === p.point.id).map(s => s.name)
            return (
              <div key={p.point.id} style={sectionStyle}>
                <div style={sectionTitle}>
                  {p.point.name} · {rec ? `${modelLabel(rec.model)} · ${rec.quality}` : 'forecast'}{users.length ? ` · ${users.join(', ')}` : ''}
                </div>
                {balloon ? <WindTable s={summary} /> : <GroundTable s={summary} />}
                {rec?.notes?.length ? <div style={{ ...note, marginTop: '4px' }}>{rec.notes.join(' · ')}</div> : null}
              </div>
            )
          })}

          {day.compare.length > 0 && <ComparePanel day={day} />}
        </>
      )}
    </div>
  )
}
