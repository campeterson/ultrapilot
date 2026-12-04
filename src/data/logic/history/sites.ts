// Groups, launch sites and weather points for Wind History, plus the seeded
// limits and windows. Pure.
import type { HistoryLimits, HistoryMode, LaunchSite, SiteGroup, TimeWindow } from '../../models'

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

export const GROUP_COLORS = ['#e91e63', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#6d4c41', '#3949ab']

export function nextGroupColor(groups: SiteGroup[]): string {
  const used = new Set(groups.map(g => g.color))
  return GROUP_COLORS.find(c => !used.has(c)) ?? GROUP_COLORS[groups.length % GROUP_COLORS.length]
}

export function newHistoryId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

/** Launch sites in History: grouped, and (if a mode is given) scored in it. */
export function historySites(sites: LaunchSite[], groups: SiteGroup[], mode?: HistoryMode): LaunchSite[] {
  const ids = new Set(groups.map(g => g.id))
  return sites.filter(s => s.groupId && ids.has(s.groupId) && (!mode || s.modes.includes(mode)))
}

/** The point whose weather a site uses: its own, or its group's. */
export function sitePointId(site: LaunchSite): string {
  return site.ownWeatherPoint ? site.id : site.groupId!
}

export interface WeatherPoint {
  id: string
  name: string
  lat: number
  lon: number
  groupId: string
  /** True for a site's own point. */
  isSite: boolean
}

/** A group's weather point: its own, else the average of its sites. */
export function groupPoint(group: SiteGroup, sites: LaunchSite[]): { lat: number; lon: number } | null {
  if (group.lat != null && group.lon != null) return { lat: group.lat, lon: group.lon }
  const mine = sites.filter(s => s.groupId === group.id)
  if (!mine.length) return null
  return { lat: mine.reduce((a, s) => a + s.lat, 0) / mine.length, lon: mine.reduce((a, s) => a + s.lon, 0) / mine.length }
}

/** Every point weather is fetched for: a group's point when any of its sites
 *  uses it, plus each site with its own point. Mode doesn't matter — both
 *  modes share one dataset. */
export function weatherPoints(groups: SiteGroup[], sites: LaunchSite[]): WeatherPoint[] {
  const inHistory = historySites(sites, groups)
  const out: WeatherPoint[] = []
  for (const g of groups) {
    const mine = inHistory.filter(s => s.groupId === g.id)
    if (mine.some(s => !s.ownWeatherPoint)) {
      const p = groupPoint(g, mine)
      if (p) out.push({ id: g.id, name: g.name, ...p, groupId: g.id, isSite: false })
    }
    for (const s of mine.filter(x => x.ownWeatherPoint)) {
      out.push({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, groupId: g.id, isSite: true })
    }
  }
  return out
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
