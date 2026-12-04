// One date in the Day view: per-site verdicts and tracks for the actual and
// for each saved forecast, the per-point hourly summary, and the compare rows.
// Pure — the Day view only draws this.
import type { ActualRecord, ForecastRecord, HourMap, LaunchSite, SiteGroup, TimeWindow, Zone } from '../../models'
import { actualKey } from './backfill'
import { sitePointId, weatherPoints, type WeatherPoint } from './sites'
import { sampleAt, siteVerdict, launchMinutes, type VerdictResult } from './verdict'
import { projectSite, TRACK_MINUTES, type SiteTrack } from './track'
import { aloftError, gustError, hourKeysBetween, landingMissNM, surfaceError, type WindError } from './compare'
import { H, HISTORY_ALTITUDES, fromUV, type HistoryAltitude } from './wind'
import type { HistoryContext } from './view'

/** Forecasts saved together (one tap of Save forecast: one record per point). */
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

type Tracks = Record<HistoryAltitude, SiteTrack | null>

export interface DaySource {
  verdict: VerdictResult
  tracks: Tracks
}

export interface DaySite {
  site: LaunchSite
  group: SiteGroup
  pointId: string
  launchMin: number
  /** null when no actual is stored for the date. */
  actual: DaySource | null
  /** Keyed by ForecastSave.key; only saves that include this site's point. */
  forecasts: Record<string, DaySource>
}

export interface DayPoint {
  point: WeatherPoint
  actual: ActualRecord | undefined
  launchMin: number
  /** Hour keys covering launch → launch + 90 min. */
  keys: string[]
}

export interface CompareRow {
  save: ForecastSave
  sites: { site: LaunchSite; forecast: VerdictResult; actual: VerdictResult; missNM: Record<HistoryAltitude, number | null> }[]
  /** Averaged over the weather points both have. */
  aloft: Record<HistoryAltitude, WindError | null>
  surface: WindError | null
  gust: WindError | null
}

export interface DayModel {
  sites: DaySite[]
  points: DayPoint[]
  saves: ForecastSave[]
  compare: CompareRow[]
  hasActual: boolean
}

function source(site: LaunchSite, hours: HourMap, ctx: HistoryContext, w: TimeWindow, date: string, durationMin: number, altitude: HistoryAltitude, launchMin: number, zones: Zone[]): DaySource {
  const tracks = {} as Tracks
  if (ctx.mode === 'balloon') {
    for (const a of HISTORY_ALTITUDES) tracks[a] = projectSite(site.lat, site.lon, hours, date, launchMin, a, zones)
  } else {
    tracks[500] = null; tracks[1000] = null
  }
  return { verdict: siteVerdict(site, hours, w, date, ctx.limits, ctx.mode, durationMin, altitude), tracks }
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
  ctx: HistoryContext, launchSites: LaunchSite[], groupId: string | 'all', date: string, w: TimeWindow,
  altitude: HistoryAltitude, durationMin: number, forecasts: ForecastRecord[], zones: Zone[],
): DayModel {
  const groups = ctx.groups.filter(g => groupId === 'all' || g.id === groupId)
  const groupIds = new Set(groups.map(g => g.id))
  const pts = weatherPoints(ctx.groups, launchSites).filter(p => groupIds.has(p.groupId))
  const pointIds = new Set(pts.map(p => p.id))
  const saves = groupSaves(forecasts.filter(f => f.date === date && f.windowId === w.id && pointIds.has(f.pointId)))
  const sites = ctx.sites.filter(s => groupIds.has(s.groupId!))

  const daySites: DaySite[] = sites.map(site => {
    const pointId = sitePointId(site)
    const launchMin = launchMinutes(site, w, date, ctx.limits)
    const rec = ctx.actuals.get(actualKey(pointId, date))
    const fc: Record<string, DaySource> = {}
    for (const save of saves) {
      const r = save.records.find(x => x.pointId === pointId)
      if (r) fc[save.key] = source(site, r.hours, ctx, w, date, durationMin, altitude, launchMin, zones)
    }
    return {
      site, group: groups.find(g => g.id === site.groupId)!, pointId, launchMin,
      actual: rec ? source(site, rec.hours, ctx, w, date, durationMin, altitude, launchMin, zones) : null,
      forecasts: fc,
    }
  })

  const points: DayPoint[] = pts.map(p => {
    const launchMin = launchMinutes(p, w, date, ctx.limits)
    return { point: p, actual: ctx.actuals.get(actualKey(p.id, date)), launchMin, keys: hourKeysBetween(launchMin, launchMin + TRACK_MINUTES) }
  })

  const compare: CompareRow[] = []
  if (daySites.some(s => s.actual)) {
    for (const save of saves) {
      const rows = daySites.filter(s => s.actual && s.forecasts[save.key]).map(s => {
        const a = s.actual!, f = s.forecasts[save.key]
        return {
          site: s.site, forecast: f.verdict, actual: a.verdict,
          missNM: { 500: landingMissNM(a.tracks[500], f.tracks[500]), 1000: landingMissNM(a.tracks[1000], f.tracks[1000]) },
        }
      })
      const pairs = points.flatMap(p => {
        const r = save.records.find(x => x.pointId === p.point.id)
        return p.actual && r ? [{ a: p.actual.hours, f: r.hours, keys: p.keys }] : []
      })
      compare.push({
        save, sites: rows,
        aloft: {
          500: meanError(pairs.map(x => aloftError(x.a, x.f, x.keys, 500))),
          1000: meanError(pairs.map(x => aloftError(x.a, x.f, x.keys, 1000))),
        },
        surface: meanError(pairs.map(x => surfaceError(x.a, x.f, x.keys))),
        gust: meanError(pairs.map(x => gustError(x.a, x.f, x.keys))),
      })
    }
  }

  return { sites: daySites, points, saves, compare, hasActual: daySites.some(s => s.actual) }
}

// ─── Hourly summary ──────────────────────────────────────────────────────────

export interface HourSummaryRow {
  key: string
  sfc: { speedKt: number; dirFrom: number } | null
  gustKt: number | null
  w500: { speedKt: number; dirFrom: number } | null
  w1000: { speedKt: number; dirFrom: number } | null
  tempC: number | null
  precipMm: number | null
  capeJkg: number | null
  wxCode: number | null
}

export interface PointSummary {
  tempAtLaunchC: number | null
  precipMm: number
  capeMax: number | null
  wxCodes: number[]
  rows: HourSummaryRow[]
}

export function summarizeHours(hours: HourMap, launchMin: number, keys: string[]): PointSummary {
  const rows: HourSummaryRow[] = keys.filter(k => hours[k]).map(k => {
    const r = hours[k]
    const uv = (iu: number, iv: number) => (r[iu] == null || r[iv] == null ? null : fromUV(r[iu]!, r[iv]!))
    return {
      key: k,
      sfc: r[H.sfcKt] != null && r[H.sfcDir] != null ? { speedKt: r[H.sfcKt]!, dirFrom: r[H.sfcDir]! } : null,
      gustKt: r[H.gustKt], w500: uv(H.u500, H.v500), w1000: uv(H.u1000, H.v1000),
      tempC: r[H.tempC], precipMm: r[H.precipMm], capeJkg: r[H.capeJkg], wxCode: r[H.wxCode],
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
