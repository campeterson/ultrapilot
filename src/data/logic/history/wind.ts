// Turn an Open-Meteo hourly response into stored hours, and stored hours back
// into flight-plan soundings. A stored hour keeps the whole wind column on the
// flight plan's MSL axis (forecast-logic.parseSiteForecast, parsed with the
// launch site itself), so a past morning drifts exactly like a planned one.
// Pure.
import type { ForecastHour, HistoryHour, HourMap, LaunchSite, SiteForecast } from '../../models'
import {
  HEIGHT_LEVELS_M, PRESSURE_LEVELS_HPA, parseSiteForecast, type OpenMeteoResult,
} from '../forecast-logic'
import { metersToFeet } from '../gps-logic'
import { hourKey, localDate, localMinutes, localToMs } from './time'

/** Everything History asks for: the plan's wind levels (10/80/120/180 m and
 *  pressure levels with geopotential height) plus ground weather.
 *  Checked 2026-12-04: HRRR in the archive returns 80 m and every pressure
 *  level but not 120 / 180 m; its pressure levels are missing before ~2021. */
export const HOURLY_VARS: string[] = [
  ...HEIGHT_LEVELS_M.flatMap(h => [`wind_speed_${h}m`, `wind_direction_${h}m`]),
  ...PRESSURE_LEVELS_HPA.flatMap(p => [`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `geopotential_height_${p}hPa`]),
  'wind_gusts_10m', 'temperature_2m', 'precipitation', 'cape', 'weather_code',
]

/** A wind column this shallow has no pressure levels — nothing to drift on
 *  above a few hundred feet. */
export const MIN_COLUMN_FT = 3000

const r0 = (x: number | null) => (x == null ? null : Math.round(x))
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10)

function hourFrom(h: ForecastHour, extra: (key: string) => number | null): HistoryHour {
  return {
    sfcKt: r1(h.surfaceSpeedKt), sfcDir: r0(h.surfaceDirFrom), gustKt: r1(h.gustKt),
    tempC: r1(extra('temperature_2m')), precipMm: r1(extra('precipitation')),
    capeJkg: r0(extra('cape')), wxCode: r0(extra('weather_code')),
    levels: h.levels.map(l => [Math.round(l.mslFt), Math.round(l.speedKt * 10) / 10, Math.round(l.dirFrom)]),
  }
}

/** What's missing from an hour, for record notes. Empty = complete. */
export function hourGaps(h: HistoryHour, groundFt: number): string[] {
  const out: string[] = []
  if (h.sfcKt == null || h.sfcDir == null) out.push('surface wind')
  if (h.gustKt == null) out.push('gust')
  const top = h.levels.length ? h.levels[h.levels.length - 1][0] : -Infinity
  if (top - groundFt < MIN_COLUMN_FT) out.push('winds aloft')
  if (h.precipMm == null) out.push('precipitation')
  if (h.capeJkg == null) out.push('CAPE')
  if (h.wxCode == null) out.push('weather code')
  return out
}

export interface ReducedDay {
  date: string
  groundFt: number
  elevationM: number | null
  hours: HourMap
  /** Every kept hour has every scored value. */
  complete: boolean
  gaps: string[]
}

/**
 * Reduce one response (requested with timeformat=unixtime) for one site to
 * stored days, keeping only `keepHours(date)` local hours of each date.
 */
export function reduceResult(result: OpenMeteoResult, site: LaunchSite, keepHours: (date: string) => number[]): Map<string, ReducedDay> {
  const out = new Map<string, ReducedDay>()
  const hourly = result.hourly
  if (!hourly || !Array.isArray(hourly.time)) return out
  const parsed = parseSiteForecast(result, site, '', 0)
  const groundFt = Math.round(site.elevFt ?? parsed.modelElevFt)
  const elevationM = typeof result.elevation === 'number' ? result.elevation : null

  const byDate = new Map<string, Map<number, number>>()   // date → local hour → index
  parsed.hours.forEach((h, i) => {
    const date = localDate(h.ts)
    const hr = Math.floor(localMinutes(h.ts) / 60)
    if (!byDate.has(date)) byDate.set(date, new Map())
    // Fall-back DST hour repeats; keep the first
    if (!byDate.get(date)!.has(hr)) byDate.get(date)!.set(hr, i)
  })

  for (const [date, idx] of byDate) {
    const hours: HourMap = {}
    const gaps = new Set<string>()
    for (const hr of keepHours(date)) {
      const i = idx.get(hr)
      if (i == null) { gaps.add('hours'); continue }
      const extra = (key: string) => {
        const v = hourly[key]?.[i]
        return v == null || Number.isNaN(v) ? null : v
      }
      const h = hourFrom(parsed.hours[i], extra)
      hours[hourKey(hr)] = h
      hourGaps(h, groundFt).forEach(g => gaps.add(g))
    }
    out.set(date, { date, groundFt, elevationM, hours, complete: gaps.size === 0, gaps: [...gaps] })
  }
  return out
}

// ─── Back to flight-plan soundings ───────────────────────────────────────────

const cache = new WeakMap<HourMap, ForecastHour[]>()

/** Stored hours as plan soundings, oldest first. Cached per (immutable) map. */
export function forecastHours(hours: HourMap, date: string): ForecastHour[] {
  const hit = cache.get(hours)
  if (hit) return hit
  const out = Object.keys(hours).sort().map(k => {
    const h = hours[k]
    return {
      ts: localToMs(date, Number(k) * 60),
      levels: h.levels.map(([mslFt, speedKt, dirFrom]) => ({ mslFt, speedKt, dirFrom })),
      surfaceSpeedKt: h.sfcKt, surfaceDirFrom: h.sfcDir, gustKt: h.gustKt, precipProb: null,
    }
  })
  cache.set(hours, out)
  return out
}

/** A stored day as the flight plan's SiteForecast, plus the site as it was
 *  when fetched (its ground is the one the levels were placed on). */
export function asSiteForecast(
  rec: { model: string; groundFt: number; elevationM: number | null; hours: HourMap; date: string },
  site: LaunchSite,
): { forecast: SiteForecast; site: LaunchSite } {
  return {
    forecast: {
      siteId: site.id, model: rec.model, modelElevFt: rec.elevationM != null ? metersToFeet(rec.elevationM) : rec.groundFt,
      hours: forecastHours(rec.hours, rec.date), fetchedAt: 0,
    },
    site: { ...site, elevFt: rec.groundFt },
  }
}

export { metersToFeet }
