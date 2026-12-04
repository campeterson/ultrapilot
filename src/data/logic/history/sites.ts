// Launch sites for Wind History (each is its own weather point), plus the seeded
// limits and windows. Pure.
import type { HistoryLimits, HistoryMode, LaunchSite, TimeWindow } from '../../models'

export const HISTORY_MODES: { id: HistoryMode; label: string }[] = [
  { id: 'balloon', label: 'Balloon' },
  { id: 'ultralight', label: 'Ultralight' },
]

/** Starting limits — placeholders to tune in History settings. */
export const DEFAULT_LIMITS: HistoryLimits[] = [
  { id: 'balloon', mode: 'balloon', name: 'Balloon limits', surfaceMaxKt: 8, gustMaxKt: 10, aloftMaxKt: 15, capeMaxJkg: 500, launchOffsetMin: 0 },
  { id: 'ultralight', mode: 'ultralight', name: 'Ultralight limits', surfaceMaxKt: 10, gustMaxKt: 12, aloftMaxKt: null, capeMaxJkg: 500, launchOffsetMin: 0 },
]

export const MORNING_WINDOW: TimeWindow = {
  id: 'morning', name: 'Morning', anchor: 'sunrise', startOffsetMin: 0, durationMin: 120,
  modes: ['balloon', 'ultralight'], enabled: true,
}

export function newHistoryId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

/** Launch sites in History: Fetch history on, and (if a mode is given) scored in it. */
export function historySites(sites: LaunchSite[], mode?: HistoryMode): LaunchSite[] {
  return sites.filter(s => s.fetchHistory && (!mode || s.modes.includes(mode)))
}

/** Max launch offset across limits — stored hours must cover the latest launch. */
export function maxLaunchOffset(limits: HistoryLimits[]): number {
  return Math.max(0, ...limits.map(l => l.launchOffsetMin))
}

export function limitsFor(limits: HistoryLimits[], mode: HistoryMode): HistoryLimits {
  return limits.find(l => l.mode === mode) ?? DEFAULT_LIMITS.find(l => l.mode === mode)!
}

export function windowsFor(windows: TimeWindow[], mode: HistoryMode): TimeWindow[] {
  return windows.filter(w => w.enabled && w.modes.includes(mode))
}
