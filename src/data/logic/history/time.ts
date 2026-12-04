// Local dates, sunrise / sunset and time windows for Wind History.
// Every date and hour in History is local to HISTORY_TZ — the same zone the
// Open-Meteo requests ask for, so hour keys line up with the API's.
import type { TimeWindow } from '../../models'

export const HISTORY_TZ = 'America/Denver'

const DAY_MS = 86_400_000

const partsFmt = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string): Intl.DateTimeFormat {
  let f = partsFmt.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
    partsFmt.set(tz, f)
  }
  return f
}

interface LocalParts { y: number; m: number; d: number; hh: number; mm: number; ss: number }

function localParts(ms: number, tz: string): LocalParts {
  const p: Record<string, number> = {}
  for (const part of fmt(tz).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value)
  }
  return { y: p.year, m: p.month, d: p.day, hh: p.hour % 24, mm: p.minute, ss: p.second }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** YYYY-MM-DD of an instant, in the history zone. */
export function localDate(ms: number, tz = HISTORY_TZ): string {
  const p = localParts(ms, tz)
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

export function todayLocal(now = Date.now(), tz = HISTORY_TZ): string {
  return localDate(now, tz)
}

/** Minutes after local midnight of an instant. */
export function localMinutes(ms: number, tz = HISTORY_TZ): number {
  const p = localParts(ms, tz)
  return p.hh * 60 + p.mm + p.ss / 60
}

/** The instant of `minutes` after local midnight on `date`. */
export function localToMs(date: string, minutes: number, tz = HISTORY_TZ): number {
  const [y, m, d] = date.split('-').map(Number)
  const naive = Date.UTC(y, m - 1, d) + minutes * 60_000
  // Two passes settle the zone offset across a DST change
  let ms = naive
  for (let i = 0; i < 2; i++) {
    const p = localParts(ms, tz)
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss)
    ms += naive - asUtc
  }
  return ms
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS)
  return t.toISOString().slice(0, 10)
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`)
  const tb = Date.parse(`${b}T00:00:00Z`)
  return Math.round((tb - ta) / DAY_MS)
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const idx = y * 12 + (m - 1) + n
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`
}

/** Every date of a month. */
export function monthDates(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`)
}

/** Day of week, 0 = Sunday. */
export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay()
}

export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function formatDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

/** "07:38" from minutes after midnight. */
export function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

/** "Tue 20:14" in the history zone. */
export function formatSavedAt(iso: string, tz = HISTORY_TZ): string {
  const ms = Date.parse(iso)
  const wd = new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: tz })
  return `${wd} ${formatClock(localMinutes(ms, tz))}`
}

// ── Sunrise / sunset ─────────────────────────────────────────────────────────
// The sunrise equation (NOAA's simplified form), good to about a minute —
// plenty for a launch window. Computed on the device, so windows work offline.

const RAD = Math.PI / 180

/** Sunrise and sunset as instants (ms), or null in polar day/night. */
export function sunTimesMs(date: string, lat: number, lon: number): { rise: number; set: number } | null {
  const noonUtc = Date.parse(`${date}T12:00:00Z`)
  const jd = noonUtc / DAY_MS + 2440587.5
  const n = Math.ceil(jd - 2451545.0 + 0.0008)
  const jStar = n - lon / 360
  const M = (357.5291 + 0.98560028 * jStar) % 360
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD)
  const lambda = (M + C + 180 + 102.9372) % 360
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD)
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD)
  const cosDec = Math.cos(Math.asin(sinDec))
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec)
  if (cosW < -1 || cosW > 1) return null
  const w = Math.acos(cosW) / RAD
  const toMs = (j: number) => (j - 2440587.5) * DAY_MS
  return { rise: toMs(jTransit - w / 360), set: toMs(jTransit + w / 360) }
}

/** Local minutes after midnight for sunrise and sunset. */
export function sunMinutes(date: string, lat: number, lon: number, tz = HISTORY_TZ): { sunrise: number; sunset: number } {
  const s = sunTimesMs(date, lat, lon)
  if (!s) return { sunrise: 6 * 60, sunset: 18 * 60 }
  return { sunrise: localMinutes(s.rise, tz), sunset: localMinutes(s.set, tz) }
}

// ── Windows ──────────────────────────────────────────────────────────────────

/** Window start / end, local minutes after midnight, for a place and date. */
export function windowRange(w: TimeWindow, date: string, lat: number, lon: number): { start: number; end: number } {
  let anchor = 0
  if (w.anchor !== 'clock') {
    const sun = sunMinutes(date, lat, lon)
    anchor = w.anchor === 'sunrise' ? sun.sunrise : sun.sunset
  }
  const start = anchor + w.startOffsetMin
  return { start, end: start + w.durationMin }
}

/** Longest flight History projects. Hours are kept to cover it even when the
 *  launch offset pushes it past the window's end. */
export const MAX_FLIGHT_MIN = 120

/** Local hours (0–23) to keep for a window on a date: every hour bracketing
 *  the window, and the longest flight launched in it. */
export function windowHours(w: TimeWindow, date: string, lat: number, lon: number, maxLaunchOffsetMin: number): number[] {
  const { start, end } = windowRange(w, date, lat, lon)
  const flightEnd = Math.max(end, start + Math.max(0, maxLaunchOffsetMin) + MAX_FLIGHT_MIN)
  const first = Math.max(0, Math.floor(start / 60))
  const last = Math.min(23, Math.ceil(flightEnd / 60))
  const out: number[] = []
  for (let h = first; h <= last; h++) out.push(h)
  return out
}

export function hourKey(h: number): string {
  return pad(h)
}
