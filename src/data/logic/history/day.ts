// One date in the Day view: per site, the flight plan's what-if (buildSitePlan:
// every altitude, drift tracks, end zones) run on the stored actual and on
// each saved forecast, its verdict, a ground summary, and the compare rows.
// Pure — the Day view only draws this.
import type { ActualRecord, ForecastRecord, HourMap, LaunchSite, PlanAltitudeMode, TimeWindow, Zone } from '../../models'
import { buildSitePlan, type SitePlan } from '../plan-logic'
import { actualKey } from './backfill'
import { asSiteForecast } from './wind'
import { localToMs } from './time'
import { cruiseMslFt, launchMinutes, sampleAt, siteVerdict, type VerdictResult } from './verdict'
import { aloftError, gustError, hourKeysBetween, landingMissNM, surfaceError, type WindError } from './compare'
import type { HistoryContext } from './view'

/** Forecasts saved together (one tap of Save forecast: one record per site). */
export interface ForecastSave {
  key: string           // savedAt
  savedAt: string
  leadHours: number
  model: string
  records: ForecastRecord[]
}

export function groupSaves(forecasts: ForecastRecord[]): ForecastSave[] {
  const by = new Map<string, ForecastRecord[]>()
  for (const f of forecasts) {
    if (!by.has(f.savedAt)) by.set(f.savedAt, [])
    by.get(f.savedAt)!.push(f)
  }
  return [...by].map(([savedAt, records]) => ({
    key: savedAt, savedAt, records,
    leadHours: Math.min(...records.map(r => r.leadHours)),
    model: records[0].model,
  })).sort((a, b) => a.savedAt.localeCompare(b.savedAt))
}

/** The flight plan's altitude settings, shared with History. */
export interface DayPlanSettings {
  mode: PlanAltitudeMode
  altitudesFt: number[]
  cruiseIndex: number
  driftMinutes: number
}

export interface DaySource {
  verdict: VerdictResult
  /** The plan run on this record, at the launch time. */
  plan: SitePlan
  hours: HourMap
  groundFt: number
}

export interface DaySite {
  site: LaunchSite
  launchMin: number
  launchTs: number
  /** null when no actual is stored for the date. */
  actual: (DaySource & { record: ActualRecord }) | null
  /** Keyed by ForecastSave.key; only saves that include this site. */
  forecasts: Record<string, DaySource>
  /** Hour keys covering launch → launch + drift. */
  keys: string[]
}

export interface CompareRow {
  save: ForecastSave
  sites: { site: LaunchSite; forecast: VerdictResult; actual: VerdictResult; missNM: number | null }[]
  /** Averaged over the sites both have. */
  aloft: WindError | null
  surface: WindError | null
  gust: WindError | null
}

export interface DayModel {
  sites: DaySite[]
  saves: ForecastSave[]
  compare: CompareRow[]
  hasActual: boolean
}

function source(
  site: LaunchSite, rec: ActualRecord | ForecastRecord, ctx: HistoryContext, w: TimeWindow,
  p: DayPlanSettings, launchTs: number, zones: Zone[],
): DaySource {
  const { forecast, site: asFetched } = asSiteForecast(rec, site)
  return {
    verdict: siteVerdict(site, rec, w, ctx.limits, ctx.mode, p.driftMinutes, ctx.cruise),
    // Levels sit on the ground they were fetched with; the plan keeps the
    // site itself so the map and cards can find it
    plan: { ...buildSitePlan(asFetched, forecast, launchTs, p.mode, p.altitudesFt, p.driftMinutes, zones), site },
    hours: rec.hours, groundFt: rec.groundFt,
  }
}

function meanError(errs: (WindError | null)[]): WindError | null {
  const xs = errs.filter((e): e is WindError => !!e)
  if (!xs.length) return null
  const dirs = xs.filter(e => e.dirDeg != null)
  return {
    speedKt: xs.reduce((a, e) => a + e.speedKt, 0) / xs.length,
    dirDeg: dirs.length ? dirs.reduce((a, e) => a + e.dirDeg!, 0) / dirs.length : null,
    hours: xs.reduce((a, e) => a + e.hours, 0),
  }
}

export function buildDay(
  ctx: HistoryContext, sites: LaunchSite[], date: string, w: TimeWindow, p: DayPlanSettings,
  forecasts: ForecastRecord[], zones: Zone[],
): DayModel {
  const ids = new Set(sites.map(s => s.id))
  const saves = groupSaves(forecasts.filter(f => f.date === date && f.windowId === w.id && ids.has(f.siteId)))

  const daySites: DaySite[] = sites.map(site => {
    const launchMin = launchMinutes(site, w, date, ctx.limits)
    const launchTs = localToMs(date, launchMin)
    const rec = ctx.actuals.get(actualKey(site.id, date))
    const fc: Record<string, DaySource> = {}
    for (const save of saves) {
      const r = save.records.find(x => x.siteId === site.id)
      if (r) fc[save.key] = source(site, r, ctx, w, p, launchTs, zones)
    }
    return {
      site, launchMin, launchTs,
      actual: rec ? { ...source(site, rec, ctx, w, p, launchTs, zones), record: rec } : null,
      forecasts: fc,
      keys: hourKeysBetween(launchMin, launchMin + p.driftMinutes),
    }
  })

  const compare: CompareRow[] = []
  for (const save of saves) {
    const both = daySites.filter(s => s.actual && s.forecasts[save.key])
    if (!both.length) continue
    const cruise = p.cruiseIndex
    compare.push({
      save,
      sites: both.map(s => {
        const a = s.actual!, f = s.forecasts[save.key]
        return {
          site: s.site, forecast: f.verdict, actual: a.verdict,
          missNM: ctx.mode === 'balloon' ? landingMissNM(a.plan.levels.find(l => l.index === cruise), f.plan.levels.find(l => l.index === cruise)) : null,
        }
      }),
      aloft: meanError(both.map(s => aloftError(s.actual!.hours, s.forecasts[save.key].hours, date, s.keys, cruiseMslFt(ctx.cruise, s.actual!.groundFt)))),
      surface: meanError(both.map(s => surfaceError(s.actual!.hours, s.forecasts[save.key].hours, s.keys))),
      gust: meanError(both.map(s => gustError(s.actual!.hours, s.forecasts[save.key].hours, s.keys))),
    })
  }

  return { sites: daySites, saves, compare, hasActual: daySites.some(s => s.actual) }
}

// ─── Hourly summary ──────────────────────────────────────────────────────────

export interface HourSummaryRow {
  key: string
  sfc: { speedKt: number; dirFrom: number } | null
  gustKt: number | null
  tempC: number | null
  precipMm: number | null
  capeJkg: number | null
  wxCode: number | null
}

export interface GroundSummary {
  tempAtLaunchC: number | null
  precipMm: number
  capeMax: number | null
  wxCodes: number[]
  rows: HourSummaryRow[]
}

export function summarizeHours(hours: HourMap, launchMin: number, keys: string[]): GroundSummary {
  const rows: HourSummaryRow[] = keys.filter(k => hours[k]).map(k => {
    const r = hours[k]
    return {
      key: k,
      sfc: r.sfcKt != null && r.sfcDir != null ? { speedKt: r.sfcKt, dirFrom: r.sfcDir } : null,
      gustKt: r.gustKt, tempC: r.tempC, precipMm: r.precipMm, capeJkg: r.capeJkg, wxCode: r.wxCode,
    }
  })
  const launch = sampleAt(hours, launchMin)
  const capes = rows.map(r => r.capeJkg).filter((x): x is number => x != null)
  return {
    tempAtLaunchC: launch?.tempC ?? null,
    precipMm: rows.reduce((a, r) => a + (r.precipMm ?? 0), 0),
    capeMax: capes.length ? Math.max(...capes) : null,
    wxCodes: [...new Set(rows.map(r => r.wxCode).filter((x): x is number => x != null))],
    rows,
  }
}

/** WMO weather code, short. */
export function wxLabel(code: number): string {
  if (code === 0) return 'clear'
  if (code <= 3) return ['clear', 'mostly clear', 'partly cloudy', 'overcast'][code]
  if (code === 45 || code === 48) return 'fog'
  if (code >= 51 && code <= 57) return 'drizzle'
  if (code >= 61 && code <= 67) return 'rain'
  if (code >= 71 && code <= 77) return 'snow'
  if (code >= 80 && code <= 82) return 'showers'
  if (code === 85 || code === 86) return 'snow showers'
  if (code >= 95) return 'thunderstorm'
  return `code ${code}`
}
