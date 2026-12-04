import { theme } from '../../theme'
import { useFlightPlanStore } from '../../../state/flight-plan-store'
import type { FlightPlanView } from '../../hooks/useFlightPlan'
import { FORECAST_MODELS, localDateString } from '../../../data/logic/forecast-logic'
import { inputStyle, labelStyle, sectionStyle, sectionTitle } from './plan-styles'
import { AltitudeControls } from './AltitudeControls'

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const hour12 = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'AM' : 'PM'}`

/** When, which model, which altitudes, how long to drift. */
export function PlanControls({ view }: { view: FlightPlanView }) {
  const { date, hour, model, setSetting } = useFlightPlanStore()

  const modelNote = FORECAST_MODELS.find(m => m.id === model)?.note

  return (
    <div style={sectionStyle}>
      <div style={sectionTitle}>When &amp; how</div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <div style={{ flex: 1.3 }}>
          <label style={labelStyle}>Date</label>
          <input type="date" style={inputStyle} value={date} min={localDateString(new Date())}
            onChange={e => e.target.value && setSetting('date', e.target.value)} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Launch time</label>
          <select style={inputStyle} value={hour} onChange={e => setSetting('hour', Number(e.target.value))}>
            {HOURS.map(h => <option key={h} value={h}>{hour12(h)}</option>)}
          </select>
        </div>
      </div>

      <label style={{ ...labelStyle, marginTop: '10px' }}>Forecast model</label>
      <select style={inputStyle} value={model} onChange={e => setSetting('model', e.target.value)}>
        {FORECAST_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      {modelNote && <div style={{ fontSize: theme.size.tiny, color: theme.colors.dim, marginTop: '4px' }}>{modelNote}</div>}

      <AltitudeControls altitudesFt={view.altitudesFt} />

    </div>
  )
}
