import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useHistoryStore } from '../../state/history-store'
import { usePlacesStore } from '../../state/places-store'
import { useFlightPlanStore } from '../../state/flight-plan-store'
import { makeContext, type HistoryContext } from '../../data/logic/history/view'
import { historySites } from '../../data/logic/history/sites'
import { defaultMslLevels } from '../../data/logic/forecast-logic'
import { planAltitudes } from '../../data/logic/plan-logic'
import type { DayPlanSettings } from '../../data/logic/history/day'
import type { LaunchSite } from '../../data/models'

export interface HistoryView extends HistoryContext {
  launchSites: LaunchSite[]
  /** The flight plan's altitudes, cruise and drift length — History shares them. */
  plan: DayPlanSettings & { compare: boolean }
}

/** Everything a History screen scores from, rebuilt only when it changes. */
export function useHistoryContext(): HistoryView {
  const launchSites = usePlacesStore(s => s.launchSites)
  const { mode, actuals, limits, windows } = useHistoryStore(useShallow(s => ({ mode: s.mode, actuals: s.actuals, limits: s.limits, windows: s.windows })))
  const fp = useFlightPlanStore(useShallow(s => ({
    mode: s.mode, aglFt: s.aglFt, mslFt: s.mslFt, cruiseIndex: s.cruiseIndex, driftMinutes: s.driftMinutes, compare: s.compare,
  })))
  return useMemo(() => {
    // MSL "Auto" works from History's own sites' ground
    const grounds = historySites(launchSites).map(s => s.elevFt).filter((g): g is number => g != null)
    const altitudesFt = planAltitudes(fp.mode, fp.aglFt, fp.mslFt ?? defaultMslLevels(grounds))
    const cruiseIndex = Math.min(Math.max(0, fp.cruiseIndex), altitudesFt.length - 1)
    const cruise = { mode: fp.mode, ft: altitudesFt[cruiseIndex] }
    return {
      ...makeContext(mode ?? 'balloon', launchSites, actuals, limits, windows, cruise),
      launchSites,
      plan: { mode: fp.mode, altitudesFt, cruiseIndex, driftMinutes: fp.driftMinutes, compare: fp.compare },
    }
  }, [mode, launchSites, actuals, limits, windows, fp])
}
