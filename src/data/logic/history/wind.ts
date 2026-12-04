// Turn an Open-Meteo hourly response into stored HourRows: surface values as
// returned, and wind at exactly 500 and 1,000 ft above the weather point's
// model ground. The height axis and interpolation are the flight plan's
// (forecast-logic.parseSiteForecast / windAt), so a stored hour and a plan
// hour agree. Raw levels are dropped. Pure.
import type { ForecastHour, HourMap, HourRow, LaunchSite } from '../../models'
import {
  HEIGHT_LEVELS_M, PRESSURE_LEVELS_HPA, parseSiteForecast, windAt, type OpenMeteoResult,
} from '../forecast-logic'
import { metersToFeet } from '../gps-logic'
import { hourKey, localDate, localMinutes } from './time'

/** Index of each value in an HourRow. */
export const H = {
  sfcKt: 0, sfcDir: 1, gustKt: 2, u500: 3, v500: 4, u1000: 5, v1000: 6,
  tempC: 7, precipMm: 8, capeJkg: 9, wxCode: 10,
} as const

export type HistoryAltitude = 500 | 1000
export const HISTORY_ALTITUDES: HistoryAltitude[] = [500, 1000]

/** Everything History asks for. The plan's wind levels (10/80/120/180 m and
 *  pressure levels with geopotential height) plus ground weather.
 *  Checked 2026-12-04: HRRR in the archive returns 80 m and every pressure
 *  level but not 120 / 180 m; its pressure levels are missing before ~2021. */
export const HOURLY_VARS: string[] = [
  ...HEIGHT_LEVELS_M.flatMap(h => [`wind_speed_${h}m`, `wind_direction_${h}m`]),
  ...PRESSURE_LEVELS_HPA.flatMap(p => [`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `geopotential_height_${p}hPa`]),
  'wind_gusts_10m', 'temperature_2m', 'precipitation', 'cape', 'weather_code',
]

/** Wind (speed kt, direction FROM °) → knots the air moves toward east / north. */
export function toUV(speedKt: number, dirFromDeg: number): { u: number; v: number } {
  const r = (dirFromDeg * Math.PI) / 180
  return { u: -speedKt * Math.sin(r), v: -speedKt * Math.cos(r) }
}

/** Components → speed and direction FROM. */
export function fromUV(u: number, v: number): { speedKt: number; dirFrom: number } {
  return { speedKt: Math.hypot(u, v), dirFrom: ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360 }
}

const r0 = (x: number | null) => (x == null ? null : Math.round(x))
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10)

/** One parsed hour + the extra ground values → an HourRow. */
function rowFrom(hour: ForecastHour, groundFt: number, extra: (key: string) => number | null): HourRow {
  const at = (aglFt: number) => {
    const w = hour.levels.length ? windAt([hour], hour.ts, groundFt + aglFt) : null
    return w ? toUV(w.speedKt, w.dirFrom) : null
  }
  const w500 = at(500)
  const w1000 = at(1000)
  return [
    r1(hour.surfaceSpeedKt), r0(hour.surfaceDirFrom), r1(hour.gustKt),
    w500 ? Math.round(w500.u) : null, w500 ? Math.round(w500.v) : null,
    w1000 ? Math.round(w1000.u) : null, w1000 ? Math.round(w1000.v) : null,
    r1(extra('temperature_2m')), r1(extra('precipitation')), r0(extra('cape')), r0(extra('weather_code')),
  ]
}

/** Every value a verdict and a track need (temperature is shown, not scored). */
export function rowComplete(row: HourRow): boolean {
  return [H.sfcKt, H.sfcDir, H.gustKt, H.u500, H.v500, H.u1000, H.v1000, H.precipMm, H.capeJkg, H.wxCode]
    .every(i => row[i] != null)
}

/** What's missing in a row, for record notes. */
export function rowGaps(row: HourRow): string[] {
  const out: string[] = []
  if (row[H.sfcKt] == null || row[H.sfcDir] == null) out.push('surface wind')
  if (row[H.gustKt] == null) out.push('gust')
  if (row[H.u500] == null) out.push('500 ft wind')
  if (row[H.u1000] == null) out.push('1,000 ft wind')
  if (row[H.precipMm] == null) out.push('precipitation')
  if (row[H.capeJkg] == null) out.push('CAPE')
  if (row[H.wxCode] == null) out.push('weather code')
  return out
}

export interface ReducedDay {
  date: string
  elevationM: number | null
  hours: HourMap
  /** Every kept hour has every scored value. */
  complete: boolean
  gaps: string[]
}

/**
 * Reduce one response (requested with timeformat=unixtime) to stored days,
 * keeping only `keepHours(date)` local hours of each date.
 */
export function reduceResult(result: OpenMeteoResult, keepHours: (date: string) => number[]): Map<string, ReducedDay> {
  const out = new Map<string, ReducedDay>()
  const hourly = result.hourly
  if (!hourly || !Array.isArray(hourly.time)) return out
  // Model ground is the AGL reference: a stub site with no elevation of its own
  const stub: LaunchSite = { id: 'point', name: '', lat: 0, lon: 0, elevFt: null, createdAt: '', groupId: null, ownWeatherPoint: false, modes: [] }
  const parsed = parseSiteForecast(result, stub, '', 0)
  const groundFt = parsed.modelElevFt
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
    let complete = true
    for (const hr of keepHours(date)) {
      const i = idx.get(hr)
      if (i == null) { complete = false; gaps.add('hours'); continue }
      const extra = (key: string) => {
        const v = hourly[key]?.[i]
        return v == null || Number.isNaN(v) ? null : v
      }
      const row = rowFrom(parsed.hours[i], groundFt, extra)
      hours[hourKey(hr)] = row
      if (!rowComplete(row)) { complete = false; rowGaps(row).forEach(g => gaps.add(g)) }
    }
    out.set(date, { date, elevationM, hours, complete, gaps: [...gaps] })
  }
  return out
}

export { metersToFeet }
