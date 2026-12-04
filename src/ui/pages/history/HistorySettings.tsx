import { useState } from 'react'
import { theme } from '../../theme'
import { useHistoryStore } from '../../../state/history-store'
import { usePlacesStore } from '../../../state/places-store'
import { HISTORY_MODES, MORNING_WINDOW, weatherPoints } from '../../../data/logic/history/sites'
import type { HistoryLimits, HistoryMode, TimeWindow, WindowAnchor } from '../../../data/models'
import { buttonStyle, chipStyle, inputStyle, labelStyle, sectionStyle, sectionTitle } from '../plan/plan-styles'
import { note } from './history-ui'
import { HistoryDataControls } from './HistoryDataControls'

function NumberField({ label, value, onCommit, suffix }: { label: string; value: number; onCommit: (n: number) => void; suffix: string }) {
  const [text, setText] = useState(String(value))
  const commit = () => {
    const n = Number(text)
    if (Number.isFinite(n) && text.trim() !== '') onCommit(Math.round(n))
    else setText(String(value))
  }
  return (
    <div style={{ flex: '1 1 45%' }}>
      <label style={labelStyle}>{label} ({suffix})</label>
      <input style={inputStyle} value={text} inputMode="numeric" onChange={e => setText(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
    </div>
  )
}

function LimitsCard({ l }: { l: HistoryLimits }) {
  const saveLimits = useHistoryStore(s => s.saveLimits)
  const set = (patch: Partial<HistoryLimits>) => saveLimits({ ...l, ...patch })
  return (
    <div style={sectionStyle}>
      <div style={sectionTitle}>{l.name}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <NumberField label="Surface wind" suffix="kt" value={l.surfaceMaxKt} onCommit={n => set({ surfaceMaxKt: n })} />
        <NumberField label="Gust" suffix="kt" value={l.gustMaxKt} onCommit={n => set({ gustMaxKt: n })} />
        {l.mode === 'balloon' && <NumberField label="Wind at flight altitude" suffix="kt" value={l.aloftMaxKt ?? 15} onCommit={n => set({ aloftMaxKt: n })} />}
        <NumberField label="CAPE" suffix="J/kg" value={l.capeMaxJkg} onCommit={n => set({ capeMaxJkg: n })} />
        <NumberField label="Launch after window start" suffix="min" value={l.launchOffsetMin} onCommit={n => set({ launchOffsetMin: n })} />
      </div>
      <div style={{ ...note, marginTop: '6px' }}>
        Red: over any limit, any precipitation, or a thunderstorm code (95–99). Yellow: inside every limit but at 80% or more. Changes recolour everything — nothing is fetched.
      </div>
    </div>
  )
}

const ANCHORS: { value: WindowAnchor; label: string }[] = [
  { value: 'sunrise', label: 'Sunrise' }, { value: 'sunset', label: 'Sunset' }, { value: 'clock', label: 'Clock' },
]

function WindowCard({ w }: { w: TimeWindow }) {
  const { saveWindow, removeWindow } = useHistoryStore()
  const [confirm, setConfirm] = useState(false)
  const set = (patch: Partial<TimeWindow>) => saveWindow({ ...w, ...patch })
  const toggleMode = (m: HistoryMode) => {
    const modes = w.modes.includes(m) ? w.modes.filter(x => x !== m) : [...w.modes, m]
    if (modes.length) set({ modes })
  }
  const isMorning = w.id === MORNING_WINDOW.id
  return (
    <div style={{ borderTop: `1px solid ${theme.colors.darkBorder}`, padding: '10px 0' }}>
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        <input style={{ ...inputStyle, flex: 1 }} defaultValue={w.name} aria-label="Window name"
          onBlur={e => e.target.value.trim() && e.target.value !== w.name && set({ name: e.target.value.trim() })} />
        <button style={{ ...chipStyle(w.enabled), flex: 'none' }} onClick={() => set({ enabled: !w.enabled })}>{w.enabled ? 'On' : 'Off'}</button>
      </div>
      <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
        {ANCHORS.map(a => <button key={a.value} style={chipStyle(w.anchor === a.value)} onClick={() => set({ anchor: a.value })}>{a.label}</button>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
        <NumberField key={`o${w.anchor}`} label={w.anchor === 'clock' ? 'Start, minutes after midnight' : `Start, minutes from ${w.anchor}`} suffix="min"
          value={w.startOffsetMin} onCommit={n => set({ startOffsetMin: n })} />
        <NumberField label="Length" suffix="min" value={w.durationMin} onCommit={n => set({ durationMin: Math.max(30, n) })} />
      </div>
      <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
        {HISTORY_MODES.map(m => <button key={m.id} style={chipStyle(w.modes.includes(m.id))} onClick={() => toggleMode(m.id)}>{m.label}</button>)}
      </div>
      {!isMorning && (confirm ? (
        <div style={{ marginTop: '6px', fontSize: theme.size.small }}>
          Delete {w.name}? Its stored hours can be removed too (hours another window needs are kept).
          <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
            <button onClick={() => setConfirm(false)} style={{ ...buttonStyle(), flex: 1 }}>Cancel</button>
            <button onClick={() => removeWindow(w.id, false)} style={{ ...buttonStyle(), flex: 1 }}>Keep hours</button>
            <button onClick={() => removeWindow(w.id, true)} style={{ ...buttonStyle(), flex: 1, color: theme.colors.red }}>Remove hours</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setConfirm(true)} style={{ ...buttonStyle(), marginTop: '6px', color: theme.colors.dim }}>Delete window…</button>
      ))}
    </div>
  )
}

/** Limits per mode, time windows, groups summary, and data export / import. */
export function HistorySettings() {
  const { limits, windows, saveWindow } = useHistoryStore()
  const { groups, launchSites } = usePlacesStore()
  const pts = weatherPoints(groups, launchSites)
  const sorted = [...windows].sort((a, b) => (a.id === MORNING_WINDOW.id ? -1 : b.id === MORNING_WINDOW.id ? 1 : a.name.localeCompare(b.name)))

  return (
    <div>
      {HISTORY_MODES.map(m => {
        const l = limits.find(x => x.mode === m.id)
        return l ? <LimitsCard key={`${l.id}-${JSON.stringify(l)}`} l={l} /> : null
      })}

      <div style={sectionStyle}>
        <div style={sectionTitle}>Time windows</div>
        <div style={note}>
          Every enabled window is judged on every day. Adding or widening one fetches nothing — the month view then offers “Backfill &lt;window&gt; hours”.
          Disabling hides a window and keeps its hours.
        </div>
        {sorted.map(w => <WindowCard key={`${w.id}-${w.anchor}-${w.startOffsetMin}-${w.durationMin}`} w={w} />)}
        <button style={{ ...buttonStyle(), width: '100%', marginTop: '8px' }}
          onClick={() => saveWindow({ name: 'Evening', anchor: 'sunset', startOffsetMin: -150, durationMin: 150, modes: ['ultralight'], enabled: true })}>
          + Add window (Evening: sunset − 150 min)
        </button>
      </div>

      <div style={sectionStyle}>
        <div style={sectionTitle}>Groups &amp; weather points</div>
        {groups.length === 0 && <div style={note}>No groups yet — create them on the Places page.</div>}
        {groups.map(g => {
          const sites = launchSites.filter(s => s.groupId === g.id)
          return (
            <div key={g.id} style={{ fontSize: theme.size.small, padding: '4px 0', display: 'flex', gap: '6px', alignItems: 'baseline' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: g.color, flexShrink: 0 }} />
              <span><b style={{ color: theme.colors.cream }}>{g.name}</b> · {sites.length ? sites.map(s => s.name + (s.ownWeatherPoint ? ' (own point)' : '')).join(', ') : 'no sites'}</span>
            </div>
          )
        })}
        <div style={{ ...note, marginTop: '6px' }}>
          {pts.length} weather point{pts.length === 1 ? '' : 's'}: one per group, plus each site with its own. Manage groups, and assign sites, on the Places page.
        </div>
      </div>

      <div style={sectionStyle}>
        <div style={sectionTitle}>Data</div>
        <HistoryDataControls />
      </div>
    </div>
  )
}
