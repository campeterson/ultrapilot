// Drift tracks from stored hours, through the flight plan's drift integrator
// (drift-logic.driftTrack: one-minute steps, wind linear in time). The same
// function runs on actuals and saved forecasts, so Compare is a straight diff.
import type { ForecastHour, HourMap, Zone } from '../../models'
import { driftTrack, type DriftTrack } from '../drift-logic'
import { zoneAt } from '../zone-logic'
import { bearing, haversineNM } from '../gps-logic'
import { H, fromUV, type HistoryAltitude } from './wind'
import { localToMs } from './time'

export const TRACK_MINUTES = 90
export const MARK_MINUTES = 60

export interface TrackPoint {
  minutes: number
  lat: number
  lon: number
  distNM: number
  bearingDeg: number
  /** Zone the point falls in (most restrictive), if any. */
  zone: Zone | null
}

export interface SiteTrack {
  altitude: HistoryAltitude
  track: DriftTrack
  at60: TrackPoint | null
  at90: TrackPoint | null
}

/** Stored hours as plan-style soundings with one level: the altitude asked
 *  for, on a nominal MSL axis (ground 0) — the track only needs that one level. */
export function hoursAsForecast(hours: HourMap, date: string, altitude: HistoryAltitude): ForecastHour[] {
  const iu = altitude === 500 ? H.u500 : H.u1000
  const iv = altitude === 500 ? H.v500 : H.v1000
  return Object.keys(hours).sort().map(k => {
    const row = hours[k]
    const u = row[iu], v = row[iv]
    const w = u == null || v == null ? null : fromUV(u, v)
    return {
      ts: localToMs(date, Number(k) * 60),
      levels: w ? [{ mslFt: altitude, speedKt: w.speedKt, dirFrom: w.dirFrom }] : [],
      surfaceSpeedKt: row[H.sfcKt], surfaceDirFrom: row[H.sfcDir], gustKt: row[H.gustKt], precipProb: null,
    }
  })
}

function pointAt(track: DriftTrack, minutes: number, lat0: number, lon0: number, zones: Zone[]): TrackPoint | null {
  if (track.minutes < minutes) return null
  const tick = track.ticks.find(t => t.minutes === minutes)
  const c = tick ? [tick.lon, tick.lat] : track.coords[minutes]
  if (!c) return null
  const [lon, lat] = c
  return {
    minutes, lat, lon,
    distNM: haversineNM(lat0, lon0, lat, lon),
    bearingDeg: bearing(lat0, lon0, lat, lon),
    zone: zoneAt(zones, lon, lat),
  }
}

/** One track at one altitude from launchMin, flown TRACK_MINUTES with a
 *  mark at MARK_MINUTES. null when there's no wind at launch. */
export function projectSite(
  lat: number, lon: number, hours: HourMap, date: string, launchMin: number, altitude: HistoryAltitude, zones: Zone[],
): SiteTrack | null {
  const fh = hoursAsForecast(hours, date, altitude)
  const track = driftTrack(fh, lat, lon, localToMs(date, launchMin), altitude, TRACK_MINUTES)
  if (!track || track.coords.length < 2) return null
  return {
    altitude, track,
    at60: pointAt(track, MARK_MINUTES, lat, lon, zones),
    at90: pointAt(track, TRACK_MINUTES, lat, lon, zones),
  }
}
