// Saved forecast vs actual for one date: landing miss and wind error. Pure.
import type { HourMap } from '../../models'
import { haversineNM } from '../gps-logic'
import { H, fromUV, type HistoryAltitude } from './wind'
import type { SiteTrack } from './track'

/** Distance between predicted and actual 60 min end points, nm. */
export function landingMissNM(actual: SiteTrack | null, forecast: SiteTrack | null): number | null {
  if (!actual?.at60 || !forecast?.at60) return null
  return haversineNM(actual.at60.lat, actual.at60.lon, forecast.at60.lat, forecast.at60.lon)
}

export interface WindError {
  /** Mean absolute speed error, kt. */
  speedKt: number
  /** Mean absolute direction error, degrees. null for surface-only gust. */
  dirDeg: number | null
  hours: number
}

const angleDiff = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

function errorOver(keys: string[], speed: (h: HourMap, k: string) => { kt: number; dir: number | null } | null, a: HourMap, f: HourMap): WindError | null {
  let n = 0, sp = 0, dir = 0, nDir = 0
  for (const k of keys) {
    const x = speed(a, k), y = speed(f, k)
    if (!x || !y) continue
    n++
    sp += Math.abs(y.kt - x.kt)
    // Direction is meaningless in near-calm air
    if (x.dir != null && y.dir != null && Math.max(x.kt, y.kt) >= 2) { dir += angleDiff(x.dir, y.dir); nDir++ }
  }
  if (!n) return null
  return { speedKt: sp / n, dirDeg: nDir ? dir / nDir : null, hours: n }
}

/** Hour keys covering minutes [from, to]. */
export function hourKeysBetween(from: number, to: number): string[] {
  const out: string[] = []
  for (let h = Math.floor(from / 60); h <= Math.ceil(to / 60); h++) out.push(String(h).padStart(2, '0'))
  return out
}

/** Wind error aloft over the given hours. */
export function aloftError(actual: HourMap, forecast: HourMap, keys: string[], altitude: HistoryAltitude): WindError | null {
  const iu = altitude === 500 ? H.u500 : H.u1000
  const iv = altitude === 500 ? H.v500 : H.v1000
  return errorOver(keys, (h, k) => {
    const r = h[k]
    if (!r || r[iu] == null || r[iv] == null) return null
    const w = fromUV(r[iu]!, r[iv]!)
    return { kt: w.speedKt, dir: w.dirFrom }
  }, actual, forecast)
}

export function surfaceError(actual: HourMap, forecast: HourMap, keys: string[]): WindError | null {
  return errorOver(keys, (h, k) => {
    const r = h[k]
    return r && r[H.sfcKt] != null ? { kt: r[H.sfcKt]!, dir: r[H.sfcDir] } : null
  }, actual, forecast)
}

export function gustError(actual: HourMap, forecast: HourMap, keys: string[]): WindError | null {
  return errorOver(keys, (h, k) => {
    const r = h[k]
    return r && r[H.gustKt] != null ? { kt: r[H.gustKt]!, dir: null } : null
  }, actual, forecast)
}
