// What a month needs (missing days, provisional days, window hours), and how
// fetched days merge into stored actuals. Pure.
import type { ActualRecord, HistoryLimits, LaunchSite, MonthRecord, MonthStatus, TimeWindow } from '../../models'
import { daysBetween, hourKey, monthDates, windowHours } from './time'
import { maxLaunchOffset } from './sites'
import type { FetchedDay } from './open-meteo'

/** Fetched fewer than this many days after its date = provisional. */
export const PROVISIONAL_DAYS = 3

export const actualKey = (siteId: string, date: string) => `${siteId}|${date}`
export type ActualsIndex = Map<string, ActualRecord>

export function indexActuals(records: ActualRecord[]): ActualsIndex {
  return new Map(records.map(r => [actualKey(r.siteId, r.date), r]))
}

/** Dates of a month that can hold actuals: before today. */
export function pastDates(month: string, today: string): string[] {
  return monthDates(month).filter(d => d < today)
}

/** Local hours to keep on a date at a site: every enabled window's hours. */
export function keepHoursFn(site: LaunchSite, windows: TimeWindow[], limits: HistoryLimits[]): (date: string) => number[] {
  const enabled = windows.filter(w => w.enabled)
  const offset = maxLaunchOffset(limits)
  return (date) => {
    const set = new Set<number>()
    for (const w of enabled) windowHours(w, date, site.lat, site.lon, offset).forEach(h => set.add(h))
    return [...set].sort((a, b) => a - b)
  }
}

export function qualityFor(date: string, fetchedDate: string): ActualRecord['quality'] {
  return daysBetween(date, fetchedDate) >= PROVISIONAL_DAYS ? 'final' : 'provisional'
}

/**
 * Merge a fetched day into what's stored. Never stores today or later.
 * - nothing stored → the fetched day
 * - provisional → replaced by the fetch (keeping stored hours it lacks)
 * - final → never overwritten; only hours it doesn't have are added
 * Returns null when nothing changes.
 */
export function mergeActual(
  siteId: string, existing: ActualRecord | undefined, fetched: FetchedDay, fetchedAt: string, today: string,
): ActualRecord | null {
  if (fetched.date >= today) return null
  const fetchedDate = today   // fetchedAt is "now"; today is its local date
  if (!existing) {
    return {
      siteId, date: fetched.date, model: fetched.model, fetchedAt, quality: qualityFor(fetched.date, fetchedDate),
      groundFt: fetched.groundFt, elevationM: fetched.elevationM, hours: fetched.hours, ...(fetched.notes.length ? { notes: fetched.notes } : {}),
    }
  }
  if (existing.quality === 'provisional') {
    return {
      ...existing, model: fetched.model, fetchedAt, quality: qualityFor(fetched.date, fetchedDate),
      groundFt: fetched.groundFt, elevationM: fetched.elevationM ?? existing.elevationM, hours: { ...existing.hours, ...fetched.hours },
      ...(fetched.notes.length ? { notes: fetched.notes } : {}),
    }
  }
  const added = Object.keys(fetched.hours).filter(k => !(k in existing.hours))
  if (!added.length) return null
  const hours = { ...existing.hours }
  for (const k of added) hours[k] = fetched.hours[k]
  return { ...existing, hours }
}

/** True when a stored record lacks some hour a window needs on its date. */
export function windowHoursMissing(rec: ActualRecord, w: TimeWindow, site: LaunchSite, limits: HistoryLimits[]): boolean {
  return windowHours(w, rec.date, site.lat, site.lon, maxLaunchOffset(limits)).some(h => !(hourKey(h) in rec.hours))
}

export interface MonthNeeds {
  /** Sites missing at least one past day. */
  missing: LaunchSite[]
  /** Sites with provisional days (and none missing). */
  provisional: LaunchSite[]
  /** Enabled windows some stored day lacks hours for, with the sites affected. */
  windowGaps: { window: TimeWindow; sites: LaunchSite[] }[]
  /** Past days in the month. */
  pastDays: number
}

export function monthNeeds(
  sites: LaunchSite[], month: string, actuals: ActualsIndex, windows: TimeWindow[], limits: HistoryLimits[], today: string,
): MonthNeeds {
  const dates = pastDates(month, today)
  const missing: LaunchSite[] = []
  const provisional: LaunchSite[] = []
  const gaps = new Map<string, LaunchSite[]>()
  for (const p of sites) {
    const recs = dates.map(d => actuals.get(actualKey(p.id, d)))
    if (recs.some(r => !r)) missing.push(p)
    else if (recs.some(r => r!.quality === 'provisional')) provisional.push(p)
    for (const w of windows.filter(x => x.enabled)) {
      if (recs.some(r => r && windowHoursMissing(r, w, p, limits))) {
        if (!gaps.has(w.id)) gaps.set(w.id, [])
        gaps.get(w.id)!.push(p)
      }
    }
  }
  const windowGaps = [...gaps].map(([id, pts]) => ({ window: windows.find(w => w.id === id)!, sites: pts }))
  return { missing, provisional, windowGaps, pastDays: dates.length }
}

/** A month's status for one site after a fetch. A failed fetch leaves it partial. */
export function monthStatus(siteId: string, month: string, actuals: ActualsIndex, today: string, failed: boolean): MonthStatus {
  const dates = pastDates(month, today)
  const recs = dates.map(d => actuals.get(actualKey(siteId, d)))
  if (failed || recs.some(r => !r)) return 'partial'
  if (recs.some(r => r!.quality === 'provisional')) return 'provisional'
  // The current month isn't complete until it's over
  return dates.length < monthDates(month).length ? 'partial' : 'complete'
}

export function monthRecord(siteId: string, month: string, status: MonthStatus, windows: TimeWindow[], prior?: MonthRecord): MonthRecord {
  const covered = new Set([...(prior?.hoursCovered ?? []), ...windows.filter(w => w.enabled).map(w => w.id)])
  return { siteId, month, status, fetchedAt: new Date().toISOString(), hoursCovered: [...covered] }
}

/** Hours of a record still needed by the remaining windows (deleting a window). */
export function pruneHours(rec: ActualRecord, remaining: TimeWindow[], site: LaunchSite, limits: HistoryLimits[]): ActualRecord | null {
  const keep = new Set(keepHoursFn(site, remaining.map(w => ({ ...w, enabled: true })), limits)(rec.date).map(hourKey))
  const hours = Object.fromEntries(Object.entries(rec.hours).filter(([k]) => keep.has(k)))
  return Object.keys(hours).length === Object.keys(rec.hours).length ? null : { ...rec, hours }
}
