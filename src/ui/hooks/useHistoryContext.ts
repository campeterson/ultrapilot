import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useHistoryStore } from '../../state/history-store'
import { usePlacesStore } from '../../state/places-store'
import { makeContext, type HistoryContext } from '../../data/logic/history/view'
import type { LaunchSite } from '../../data/models'

/** Everything a History screen scores from, rebuilt only when it changes. */
export function useHistoryContext(): HistoryContext & { launchSites: LaunchSite[] } {
  const { groups, launchSites } = usePlacesStore(useShallow(s => ({ groups: s.groups, launchSites: s.launchSites })))
  const { mode, actuals, limits, windows } = useHistoryStore(useShallow(s => ({ mode: s.mode, actuals: s.actuals, limits: s.limits, windows: s.windows })))
  return useMemo(() => ({
    ...makeContext(mode ?? 'balloon', groups, launchSites, actuals, limits, windows),
    launchSites,
  }), [mode, groups, launchSites, actuals, limits, windows])
}
