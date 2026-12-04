import { useEffect, useState } from 'react'
import { theme } from '../../theme'
import { useFlightPlanStore } from '../../../state/flight-plan-store'
import { useUnits } from '../../hooks/useUnits'
import { parseAltitudeList } from '../../../data/logic/plan-logic'
import { altitudeToFeet, convertAltitude, ALTITUDE_LABELS } from '../../../data/logic/units-logic'
import { chipStyle, inputStyle, labelStyle } from './plan-styles'

/** AGL / common-MSL switch and the altitude list. Flight Plan and Wind
 *  History share these settings. */
export function AltitudeControls({ altitudesFt }: { altitudesFt: number[] }) {
  const { mode, mslFt, setSetting } = useFlightPlanStore()
  const units = useUnits()
  const unit = ALTITUDE_LABELS[units.altitude]
  const shown = altitudesFt.map(ft => Math.round(convertAltitude(ft, units.altitude))).join(', ')
  const [altText, setAltText] = useState(shown)
  useEffect(() => setAltText(shown), [shown])

  function commitAltitudes() {
    const vals = parseAltitudeList(altText).map(v => Math.round(altitudeToFeet(v, units.altitude)))
    if (vals.length === 0) { setAltText(shown); return }
    setSetting(mode === 'agl' ? 'aglFt' : 'mslFt', vals)
  }

  return (
    <>
      <label style={{ ...labelStyle, marginTop: '10px' }}>Altitudes</label>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button style={chipStyle(mode === 'agl')} onClick={() => setSetting('mode', 'agl')}>AGL each site</button>
        <button style={chipStyle(mode === 'msl')} onClick={() => setSetting('mode', 'msl')}>Common MSL</button>
      </div>
      <div style={{ display: 'flex', gap: '6px', marginTop: '6px', alignItems: 'center' }}>
        <input style={{ ...inputStyle, flex: 1 }} value={altText} inputMode="numeric"
          onChange={e => setAltText(e.target.value)} onBlur={commitAltitudes}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        <span style={{ color: theme.colors.dim, fontSize: theme.size.small }}>{unit} {mode.toUpperCase()}</span>
        {mode === 'msl' && mslFt && (
          <button style={{ ...chipStyle(false), flex: 'none' }} onClick={() => setSetting('mslFt', null)}>Auto</button>
        )}
      </div>
      <div style={{ fontSize: theme.size.tiny, color: theme.colors.dim, marginTop: '4px' }}>
        {mode === 'agl' ? 'Up to four heights above each site’s ground.' : 'One altitude set flown from every site — compare sites at the same level.'}
      </div>
    </>
  )
}
