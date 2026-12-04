// Year / Month / Day aggregation: which colour each cell gets. Colours come
// from actuals only — saved forecasts never change them. Pure.
import type { HistoryLimits, HistoryMode, LaunchSite, TimeWindow } from '../../models'
import { actualKey, type ActualsIndex } from './backfill'
import { historySites, limitsFor, windowsFor } from './sites'
import { best, siteVerdict, type Cruise, type Verdict, type VerdictResult } from './verdict'

/** Year / Month verdicts use a 60 min flight at the cruise altitude. */
export const SUMMARY_DURATION_MIN = 60

export interface HistoryContext {
  mode: HistoryMode
  /** Launch sites in History for this mode. */
  sites: LaunchSite[]
  actuals: ActualsIndex
  limits: HistoryLimits
  /** Enabled windows for this mode. */
  windows: TimeWindow[]
  /** The flight plan's cruise altitude. */
  cruise: Cruise
}

export function makeContext(
  mode: HistoryMode, launchSites: LaunchSite[], actuals: ActualsIndex,
  limits: HistoryLimits[], windows: TimeWindow[], cruise: Cruise,
): HistoryContext {
  return {
    mode, sites: historySites(launchSites, mode), actuals,
    limits: limitsFor(limits, mode), windows: windowsFor(windows, mode), cruise,
  }
}

/** 'any' = the best of every window; otherwise one window id. */
export type WindowPick = string

export function pickedWindows(ctx: HistoryContext, pick: WindowPick): TimeWindow[] {
  return pick === 'any' ? ctx.windows : ctx.windows.filter(w => w.id === pick)
}

export function siteResult(ctx: HistoryContext, site: LaunchSite, date: string, w: TimeWindow, durationMin = SUMMARY_DURATION_MIN): VerdictResult {
  return siteVerdict(site, ctx.actuals.get(actualKey(site.id, date)), w, ctx.limits, ctx.mode, durationMin, ctx.cruise)
}

/** 'all' or one site id. */
export type SitePick = string

export function sitesIn(ctx: HistoryContext, pick: SitePick): LaunchSite[] {
  return pick === 'all' ? ctx.sites : ctx.sites.filter(s => s.id === pick)
}

/** Best site (and window, for 'any') of the pick. */
export function cellResult(ctx: HistoryContext, pick: SitePick, date: string, windowPick: WindowPick): VerdictResult {
  const ws = pickedWindows(ctx, windowPick)
  return best(sitesIn(ctx, pick).flatMap(s => ws.map(w => siteResult(ctx, s, date, w))))
}

export interface Counts { green: number; yellow: number; red: number }

export function countVerdicts(vs: Verdict[]): Counts {
  return {
    green: vs.filter(v => v === 'green').length,
    yellow: vs.filter(v => v === 'yellow').length,
    red: vs.filter(v => v === 'red').length,
  }
}

/** Any actual stored for the picked sites in a month. */
export function monthHasData(ctx: HistoryContext, pick: SitePick, dates: string[]): boolean {
  return sitesIn(ctx, pick).some(s => dates.some(d => ctx.actuals.has(actualKey(s.id, d))))
}

/** The remembered window pick if this mode has it, else its first window. */
export function effectivePick(ctx: HistoryContext, pick: WindowPick): WindowPick {
  if (pick === 'any' || ctx.windows.some(w => w.id === pick)) return pick
  return ctx.windows[0]?.id ?? 'any'
}
