import { theme } from '../../theme'
import { useUnits } from '../../hooks/useUnits'
import { formatDeg } from '../../../data/logic/gps-logic'
import { formatSpeed, SPEED_LABELS } from '../../../data/logic/units-logic'
import { wxLabel, type PointSummary } from '../../../data/logic/history/day'
import { isThunder } from '../../../data/logic/history/verdict'

const cell: React.CSSProperties = { padding: '5px 4px', fontFamily: theme.font.mono, fontSize: theme.size.small, color: theme.colors.cream, whiteSpace: 'nowrap' }
const head: React.CSSProperties = { ...cell, color: theme.colors.dim, fontFamily: theme.font.primary, fontSize: theme.size.tiny, textAlign: 'left' }

function useWind() {
  const units = useUnits()
  return (w: { speedKt: number; dirFrom: number } | null) =>
    (w ? `${w.speedKt < 1 ? 'calm' : formatDeg(w.dirFrom)} ${formatSpeed(w.speedKt, units.speed)}` : '—')
}

/** Balloon summary: launch conditions and hour × surface / 500 / 1,000 ft. */
export function WindTable({ s }: { s: PointSummary }) {
  const units = useUnits()
  const wind = useWind()
  return (
    <>
      <div style={{ fontSize: theme.size.small, color: theme.colors.light, margin: '4px 0 6px' }}>
        Ground {s.tempAtLaunchC != null ? `${Math.round(s.tempAtLaunchC)} °C at launch` : '—'} · precip {s.precipMm.toFixed(1)} mm
        {' '}· CAPE {s.capeMax ?? '—'} J/kg · {s.wxCodes.length ? s.wxCodes.map(wxLabel).join(', ') : '—'}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr>
            <th style={head}>Hour</th><th style={head}>Surface</th><th style={head}>Gust</th><th style={head}>500 ft</th><th style={head}>1,000 ft</th>
          </tr></thead>
          <tbody>
            {s.rows.map(r => (
              <tr key={r.key} style={{ borderTop: `1px solid ${theme.colors.darkBorder}` }}>
                <td style={cell}>{r.key}:00</td>
                <td style={cell}>{wind(r.sfc)}</td>
                <td style={cell}>{r.gustKt != null ? formatSpeed(r.gustKt, units.speed) : '—'}</td>
                <td style={cell}>{wind(r.w500)}</td>
                <td style={cell}>{wind(r.w1000)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: theme.size.tiny, color: theme.colors.dim, marginTop: '4px' }}>Direction FROM, speed in {SPEED_LABELS[units.speed]}.</div>
    </>
  )
}

/** Ultralight: the ground table — hour, wind, direction, gust, temperature, precipitation, CAPE / weather. */
export function GroundTable({ s }: { s: PointSummary }) {
  const units = useUnits()
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>
          <th style={head}>Hour</th><th style={head}>Wind {SPEED_LABELS[units.speed]}</th><th style={head}>Dir</th><th style={head}>Gust</th>
          <th style={head}>°C</th><th style={head}>mm</th><th style={head}>CAPE / wx</th>
        </tr></thead>
        <tbody>
          {s.rows.map(r => (
            <tr key={r.key} style={{ borderTop: `1px solid ${theme.colors.darkBorder}` }}>
              <td style={cell}>{r.key}:00</td>
              <td style={cell}>{r.sfc ? formatSpeed(r.sfc.speedKt, units.speed) : '—'}</td>
              <td style={cell}>{r.sfc ? formatDeg(r.sfc.dirFrom) : '—'}</td>
              <td style={cell}>{r.gustKt != null ? formatSpeed(r.gustKt, units.speed) : '—'}</td>
              <td style={cell}>{r.tempC != null ? Math.round(r.tempC) : '—'}</td>
              <td style={{ ...cell, color: (r.precipMm ?? 0) > 0 ? theme.colors.verdict.red : theme.colors.cream }}>{r.precipMm != null ? r.precipMm.toFixed(1) : '—'}</td>
              <td style={{ ...cell, color: isThunder(r.wxCode) ? theme.colors.verdict.red : theme.colors.cream }}>
                {r.capeJkg ?? '—'} / {r.wxCode != null ? wxLabel(r.wxCode) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
