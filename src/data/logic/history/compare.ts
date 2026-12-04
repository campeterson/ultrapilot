// Saved forecast vs actual for one date: landing miss and wind error. Pure.
import type { HourMap } from '../../models'
import type { PlanLevel } from '../plan-logic'
import { haversineNM } from '../gps-logic'
import { windAt } from '../forecast-logic'
import { forecastHours } from './wind'
import { localToMs } from './time'

/** Distance between the predicted and actual drift end points, nm. */
export function landingMissNM(actual: PlanLevel | undefined, forecast: PlanLevel | undefined): number | null {
  const a = actual?.track, f = forecast?.track
  if (!a || !f || a.minutes !== f.minutes) return null
  const [alon, alat] = a.coords[a.coords.length - 1]
  const [flon, flat] = f.coords[f.coords.length - 1]
  return haversineNM(alat, alon, flat, flon)
}

export interface WindError {
  /** Mean absolute speed error, kt. */
  speedKt: number
  /** Mean absolute direction error, degrees. null for gust. */
  dirDeg: number | null
  hours: number
}

const angleDiff = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

type Read = (hours: HourMap, key: string) => { kt: number; dir: number | null } | null

function errorOver(keys: string[], read: Read, a: HourMap, f: HourMap): WindError | null {
  let n = 0, sp = 0, dir = 0, nDir = 0
  for (const k of keys) {
    const x = read(a, k), y = read(f, k)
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

/** Wind error at an MSL altitude over the given hours. */
export function aloftError(actual: HourMap, forecast: HourMap, date: string, keys: string[], mslFt: number): WindError | null {
  const read: Read = (h, k) => {
    if (!h[k]) return null
    const w = windAt(forecastHours(h, date), localToMs(date, Number(k) * 60), mslFt)
    return w ? { kt: w.speedKt, dir: w.dirFrom } : null
  }
  return errorOver(keys, read, actual, forecast)
}

export function surfaceError(actual: HourMap, forecast: HourMap, keys: string[]): WindError | null {
  return errorOver(keys, (h, k) => (h[k]?.sfcKt != null ? { kt: h[k].sfcKt!, dir: h[k].sfcDir } : null), actual, forecast)
}

export function gustError(actual: HourMap, forecast: HourMap, keys: string[]): WindError | null {
  return errorOver(keys, (h, k) => (h[k]?.gustKt != null ? { kt: h[k].gustKt!, dir: null } : null), actual, forecast)
}
