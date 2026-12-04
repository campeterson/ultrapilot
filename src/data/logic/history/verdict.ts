// Green / yellow / red for a site, window and date, from stored hours.
// Nothing computed here is stored, so a changed limit recolours everything.
// Balloon also scores the wind at the flight plan's cruise altitude, read from
// the stored wind column exactly as the plan reads a forecast.
import type { HistoryHour, HistoryLimits, HistoryMode, HourMap, LaunchSite, PlanAltitudeMode, TimeWindow } from '../../models'
import { windAt } from '../forecast-logic'
import { forecastHours } from './wind'
import { formatClock, hourKey, localToMs, windowRange } from './time'

export type Verdict = 'green' | 'yellow' | 'red' | 'grey'

const RANK: Record<Verdict, number> = { green: 3, yellow: 2, red: 1, grey: 0 }

/** "Yellow" starts at this fraction of a limit. */
export const CAUTION_FRACTION = 0.8
/** Window samples every this many minutes (values interpolated between hours). */
export const SAMPLE_STEP_MIN = 15

export interface VerdictResult {
  verdict: Verdict
  /** Why: "gust 16 kt at 08:00". null when green. */
  reason: string | null
  /** Highest value ÷ limit in the window — breaks ties between equal colours. */
  worst: number
}

export const GREY: VerdictResult = { verdict: 'grey', reason: 'no data', worst: Infinity }

export function betterOf(a: VerdictResult, b: VerdictResult): VerdictResult {
  if (RANK[a.verdict] !== RANK[b.verdict]) return RANK[a.verdict] > RANK[b.verdict] ? a : b
  return a.worst <= b.worst ? a : b
}

export function best(results: VerdictResult[]): VerdictResult {
  return results.reduce(betterOf, GREY)
}

/** The altitude scored aloft: the flight plan's cruise altitude. */
export interface Cruise {
  mode: PlanAltitudeMode
  /** AGL above each site, or one MSL altitude. */
  ft: number
}

export const cruiseMslFt = (c: Cruise, groundFt: number) => (c.mode === 'agl' ? groundFt + c.ft : c.ft)

export const cruiseLabel = (c: Cruise) => `${Math.round(c.ft).toLocaleString('en-US')} ft ${c.mode.toUpperCase()}`

/** What a verdict reads: one stored day at one site. */
export interface DayRecord {
  date: string
  groundFt: number
  hours: HourMap
}

export interface Sample {
  sfcKt: number | null
  gustKt: number | null
  tempC: number | null
  precipMm: number | null
  capeJkg: number | null
  wxCode: number | null
}

type GroundKey = Exclude<keyof HistoryHour, 'levels' | 'sfcDir'>

/** Ground values at `t` minutes after local midnight: linear between the two
 *  hours around it; precipitation, CAPE and weather code take the worse of
 *  the two. null when either hour isn't stored. */
export function sampleAt(hours: HourMap, t: number): Sample | null {
  const h0 = Math.floor(t / 60)
  const f = t / 60 - h0
  const a = hours[hourKey(h0)]
  const b = f > 0 ? hours[hourKey(h0 + 1)] : a
  if (!a || !b) return null
  const lerp = (k: GroundKey) => (a[k] == null || b[k] == null ? null : a[k]! + (b[k]! - a[k]!) * f)
  const worse = (k: GroundKey) => (a[k] == null || b[k] == null ? null : Math.max(a[k]!, b[k]!))
  return {
    sfcKt: lerp('sfcKt'), gustKt: lerp('gustKt'), tempC: lerp('tempC'),
    precipMm: worse('precipMm'), capeJkg: worse('capeJkg'), wxCode: worse('wxCode'),
  }
}

export const isThunder = (code: number | null) => code != null && code >= 95 && code <= 99

/**
 * Score a flight from launchMin for durationMin. Balloon scores the wind at
 * the cruise altitude too; ultralight only ground weather.
 */
export function evaluate(
  rec: DayRecord, launchMin: number, durationMin: number, limits: HistoryLimits, mode: HistoryMode, cruise: Cruise | null,
): VerdictResult {
  const aloft = mode === 'balloon' && cruise ? { msl: cruiseMslFt(cruise, rec.groundFt), label: `wind at ${cruiseLabel(cruise)}` } : null
  if (aloft && aloft.msl <= rec.groundFt) return { ...GREY, reason: `${cruiseLabel(cruise!)} is below this site` }
  const fh = aloft ? forecastHours(rec.hours, rec.date) : []
  let worst = 0
  let caution: { ratio: number; text: string } | null = null
  for (let t = launchMin; t <= launchMin + durationMin + 0.001; t += SAMPLE_STEP_MIN) {
    const s = sampleAt(rec.hours, t)
    const at = formatClock(t)
    const checks: { label: string; value: number | null; limit: number | null; unit: string }[] = [
      { label: 'surface', value: s?.sfcKt ?? null, limit: limits.surfaceMaxKt, unit: 'kt' },
      { label: 'gust', value: s?.gustKt ?? null, limit: limits.gustMaxKt, unit: 'kt' },
      { label: 'CAPE', value: s?.capeJkg ?? null, limit: limits.capeMaxJkg, unit: 'J/kg' },
    ]
    if (aloft) {
      const w = windAt(fh, localToMs(rec.date, t), aloft.msl)
      checks.splice(2, 0, { label: aloft.label, value: w?.speedKt ?? null, limit: limits.aloftMaxKt, unit: 'kt' })
    }
    if (!s || checks.some(c => c.value == null) || s.precipMm == null || s.wxCode == null) {
      return { ...GREY, reason: `no data at ${at}` }
    }
    if (s.precipMm > 0) return { verdict: 'red', reason: `precipitation ${s.precipMm.toFixed(1)} mm at ${at}`, worst: Infinity }
    if (isThunder(s.wxCode)) return { verdict: 'red', reason: `thunderstorm (code ${s.wxCode}) at ${at}`, worst: Infinity }
    for (const c of checks) {
      if (c.limit == null || c.limit <= 0) continue
      const ratio = c.value! / c.limit
      worst = Math.max(worst, ratio)
      const text = `${c.label} ${Math.round(c.value!)} ${c.unit} at ${at}`
      if (c.value! > c.limit) return { verdict: 'red', reason: text, worst }
      if (ratio >= CAUTION_FRACTION && (!caution || ratio > caution.ratio)) caution = { ratio, text: `${text} (limit ${c.limit})` }
    }
  }
  return caution
    ? { verdict: 'yellow', reason: caution.text, worst }
    : { verdict: 'green', reason: null, worst }
}

/** Launch time for a site, window and date: window start + launch offset. */
export function launchMinutes(site: { lat: number; lon: number }, w: TimeWindow, date: string, limits: HistoryLimits): number {
  return windowRange(w, date, site.lat, site.lon).start + limits.launchOffsetMin
}

/** A site's verdict for a stored day (actual or saved forecast). */
export function siteVerdict(
  site: LaunchSite, rec: DayRecord | undefined, w: TimeWindow, limits: HistoryLimits,
  mode: HistoryMode, durationMin: number, cruise: Cruise,
): VerdictResult {
  if (!rec) return GREY
  return evaluate(rec, launchMinutes(site, w, rec.date, limits), durationMin, limits, mode, mode === 'balloon' ? cruise : null)
}
