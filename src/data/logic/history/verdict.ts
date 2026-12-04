// Green / yellow / red for a site, window and date, from stored hours.
// Nothing computed here is stored, so a changed limit recolours everything.
import type { HistoryLimits, HistoryMode, HourMap, HourRow, LaunchSite, TimeWindow } from '../../models'
import { H, type HistoryAltitude } from './wind'
import { formatClock, hourKey, windowRange } from './time'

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
  altitude: HistoryAltitude | null
}

export const GREY: VerdictResult = { verdict: 'grey', reason: 'no data', worst: Infinity, altitude: null }

export function betterOf(a: VerdictResult, b: VerdictResult): VerdictResult {
  if (RANK[a.verdict] !== RANK[b.verdict]) return RANK[a.verdict] > RANK[b.verdict] ? a : b
  return a.worst <= b.worst ? a : b
}

export function best(results: VerdictResult[]): VerdictResult {
  return results.reduce(betterOf, GREY)
}

export interface Sample {
  sfcKt: number | null
  gustKt: number | null
  tempC: number | null
  precipMm: number | null
  capeJkg: number | null
  wxCode: number | null
  aloft: Record<HistoryAltitude, number | null>
}

const rowAt = (hours: HourMap, h: number): HourRow | undefined => hours[hourKey(h)]

/** Values at `t` minutes after local midnight: linear between the two hours
 *  around it (wind aloft by u/v); precipitation, CAPE and weather code take
 *  the worse of the two. null when either hour isn't stored. */
export function sampleAt(hours: HourMap, t: number): Sample | null {
  const h0 = Math.floor(t / 60)
  const f = t / 60 - h0
  const a = rowAt(hours, h0)
  const b = f > 0 ? rowAt(hours, h0 + 1) : a
  if (!a || !b) return null
  const lerp = (i: number) => (a[i] == null || b[i] == null ? null : a[i]! + (b[i]! - a[i]!) * f)
  const worse = (i: number) => (a[i] == null || b[i] == null ? null : Math.max(a[i]!, b[i]!))
  const aloft = (iu: number, iv: number) => {
    const u = lerp(iu), v = lerp(iv)
    return u == null || v == null ? null : Math.hypot(u, v)
  }
  return {
    sfcKt: lerp(H.sfcKt), gustKt: lerp(H.gustKt), tempC: lerp(H.tempC),
    precipMm: worse(H.precipMm), capeJkg: worse(H.capeJkg), wxCode: worse(H.wxCode),
    aloft: { 500: aloft(H.u500, H.v500), 1000: aloft(H.u1000, H.v1000) },
  }
}

export const isThunder = (code: number | null) => code != null && code >= 95 && code <= 99

const altLabel = (a: HistoryAltitude) => (a === 1000 ? '1,000 ft wind' : '500 ft wind')

/**
 * Score a flight from launchMin for durationMin. Balloon scores the wind at
 * `altitude` too; ultralight only ground weather.
 */
export function evaluate(
  hours: HourMap, launchMin: number, durationMin: number, limits: HistoryLimits, mode: HistoryMode, altitude: HistoryAltitude | null,
): VerdictResult {
  let worst = 0
  let caution: { ratio: number; text: string } | null = null
  for (let t = launchMin; t <= launchMin + durationMin + 0.001; t += SAMPLE_STEP_MIN) {
    const s = sampleAt(hours, t)
    const at = formatClock(t)
    const checks: { label: string; value: number | null; limit: number | null; unit: string }[] = [
      { label: 'surface', value: s?.sfcKt ?? null, limit: limits.surfaceMaxKt, unit: 'kt' },
      { label: 'gust', value: s?.gustKt ?? null, limit: limits.gustMaxKt, unit: 'kt' },
      { label: 'CAPE', value: s?.capeJkg ?? null, limit: limits.capeMaxJkg, unit: 'J/kg' },
    ]
    if (mode === 'balloon' && altitude) {
      checks.splice(2, 0, { label: altLabel(altitude), value: s?.aloft[altitude] ?? null, limit: limits.aloftMaxKt, unit: 'kt' })
    }
    if (!s || checks.some(c => c.value == null) || s.precipMm == null || s.wxCode == null) {
      return { ...GREY, reason: `no data at ${at}`, altitude }
    }
    if (s.precipMm > 0) return { verdict: 'red', reason: `precipitation ${s.precipMm.toFixed(1)} mm at ${at}`, worst: Infinity, altitude }
    if (isThunder(s.wxCode)) return { verdict: 'red', reason: `thunderstorm (code ${s.wxCode}) at ${at}`, worst: Infinity, altitude }
    for (const c of checks) {
      if (c.limit == null || c.limit <= 0) continue
      const ratio = c.value! / c.limit
      worst = Math.max(worst, ratio)
      const text = `${c.label} ${Math.round(c.value!)} ${c.unit} at ${at}`
      if (c.value! > c.limit) return { verdict: 'red', reason: text, worst: Math.max(worst, ratio), altitude }
      if (ratio >= CAUTION_FRACTION && (!caution || ratio > caution.ratio)) caution = { ratio, text: `${text} (limit ${c.limit})` }
    }
  }
  return caution
    ? { verdict: 'yellow', reason: caution.text, worst, altitude }
    : { verdict: 'green', reason: null, worst, altitude }
}

/** Launch time for a site, window and date: window start + launch offset. */
export function launchMinutes(site: { lat: number; lon: number }, w: TimeWindow, date: string, limits: HistoryLimits): number {
  return windowRange(w, date, site.lat, site.lon).start + limits.launchOffsetMin
}

/** A site's verdict. Balloon with altitude 'best' takes whichever altitude did better. */
export function siteVerdict(
  site: LaunchSite, hours: HourMap | undefined, w: TimeWindow, date: string, limits: HistoryLimits,
  mode: HistoryMode, durationMin: number, altitude: HistoryAltitude | 'best',
): VerdictResult {
  if (!hours) return GREY
  const launch = launchMinutes(site, w, date, limits)
  if (mode === 'ultralight') return evaluate(hours, launch, durationMin, limits, mode, null)
  if (altitude !== 'best') return evaluate(hours, launch, durationMin, limits, mode, altitude)
  return betterOf(evaluate(hours, launch, durationMin, limits, mode, 500), evaluate(hours, launch, durationMin, limits, mode, 1000))
}
