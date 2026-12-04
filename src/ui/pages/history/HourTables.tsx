import { theme } from '../../theme'
import { useUnits } from '../../hooks/useUnits'
import { formatDeg } from '../../../data/logic/gps-logic'
import { formatSpeed, SPEED_LABELS } from '../../../data/logic/units-logic'
import { wxLabel, type GroundSummary } from '../../../data/logic/history/day'
import { isThunder } from '../../../data/logic/history/verdict'

const cell: React.CSSProperties = { padding: '5px 4px', fontFamily: theme.font.mono, fontSize: theme.size.small, color: theme.colors.cream, whiteSpace: 'nowrap' }
const head: React.CSSProperties = { ...cell, color: theme.colors.dim, fontFamily: theme.font.primary, fontSize: theme.size.tiny, textAlign: 'left' }

/** The ground table — hour, wind, direction, gust, temperature, precipitation, CAPE / weather. */
export function GroundTable({ s }: { s: GroundSummary }) {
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
