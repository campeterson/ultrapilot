// Year / Month / Day aggregation: which colour each cell gets. Colours come
// from actuals only — saved forecasts never change them. Pure.
import type { HistoryLimits, HistoryMode, LaunchSite, SiteGroup, TimeWindow } from '../../models'
import { actualKey, type ActualsIndex } from './backfill'
import { historySites, limitsFor, sitePointId, weatherPoints, windowsFor } from './sites'
import { best, siteVerdict, type Verdict, type VerdictResult } from './verdict'
import type { HistoryAltitude } from './wind'

/** Year / Month verdicts use a 60 min flight at the better altitude. */
export const SUMMARY_DURATION_MIN = 60

export interface HistoryContext {
  mode: HistoryMode
  groups: SiteGroup[]
  /** Launch sites in History for this mode. */
  sites: LaunchSite[]
  actuals: ActualsIndex
  limits: HistoryLimits
  /** Enabled windows for this mode. */
  windows: TimeWindow[]
}

export function makeContext(
  mode: HistoryMode, groups: SiteGroup[], launchSites: LaunchSite[], actuals: ActualsIndex,
  limits: HistoryLimits[], windows: TimeWindow[],
): HistoryContext {
  return {
    mode, groups, sites: historySites(launchSites, groups, mode), actuals,
    limits: limitsFor(limits, mode), windows: windowsFor(windows, mode),
  }
}

/** 'any' = the best of every window; otherwise one window id. */
export type WindowPick = string

export function pickedWindows(ctx: HistoryContext, pick: WindowPick): TimeWindow[] {
  return pick === 'any' ? ctx.windows : ctx.windows.filter(w => w.id === pick)
}

export function siteResult(
  ctx: HistoryContext, site: LaunchSite, date: string, w: TimeWindow,
  durationMin = SUMMARY_DURATION_MIN, altitude: HistoryAltitude | 'best' = 'best',
): VerdictResult {
  const rec = ctx.actuals.get(actualKey(sitePointId(site), date))
  return siteVerdict(site, rec?.hours, w, date, ctx.limits, ctx.mode, durationMin, altitude)
}

export function sitesIn(ctx: HistoryContext, groupId: string | 'all'): LaunchSite[] {
  return groupId === 'all' ? ctx.sites : ctx.sites.filter(s => s.groupId === groupId)
}

/** Best site (and window, for 'any') of a group, or of every group. */
export function cellResult(ctx: HistoryContext, groupId: string | 'all', date: string, pick: WindowPick): VerdictResult {
  const ws = pickedWindows(ctx, pick)
  return best(sitesIn(ctx, groupId).flatMap(s => ws.map(w => siteResult(ctx, s, date, w))))
}

export interface Counts { green: number; yellow: number; red: number }

export function countVerdicts(vs: Verdict[]): Counts {
  return {
    green: vs.filter(v => v === 'green').length,
    yellow: vs.filter(v => v === 'yellow').length,
    red: vs.filter(v => v === 'red').length,
  }
}

/** Any actual stored for the group's points in a month. */
export function monthHasData(ctx: HistoryContext, launchSites: LaunchSite[], groupId: string | 'all', dates: string[]): boolean {
  const pts = weatherPoints(ctx.groups, launchSites).filter(p => groupId === 'all' || p.groupId === groupId)
  return pts.some(p => dates.some(d => ctx.actuals.has(actualKey(p.id, d))))
}

/** The remembered window pick if this mode has it, else its first window. */
export function effectivePick(ctx: HistoryContext, pick: WindowPick): WindowPick {
  if (pick === 'any' || ctx.windows.some(w => w.id === pick)) return pick
  return ctx.windows[0]?.id ?? 'any'
}
