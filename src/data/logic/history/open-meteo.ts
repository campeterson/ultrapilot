// Open-Meteo requests for Wind History. Every call is started by a tap —
// nothing in History fetches on its own.
import { forecastResults } from '../forecast-logic'
import { HOURLY_VARS, reduceResult, type ReducedDay } from './wind'
import { HISTORY_TZ, addDays } from './time'

export const ARCHIVE_API = 'https://historical-forecast-api.open-meteo.com/v1/forecast'
export const FORECAST_API = 'https://api.open-meteo.com/v1/forecast'

/** Actuals: HRRR (3 km, hourly runs — best for mountain valleys) stitched
 *  from the freshest run each hour. Days it can't fill come from GFS
 *  (seamless — it blends HRRR where it has it). Never ERA5: at ~25 km it
 *  smooths valley winds away. */
export const PRIMARY_MODEL = 'ncep_hrrr_conus'
export const FALLBACK_MODEL = 'gfs_seamless'

export function buildHistoryUrl(api: string, lat: number, lon: number, start: string, end: string, model: string): string {
  const qs = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    start_date: start,
    end_date: end,
    hourly: HOURLY_VARS.join(','),
    timezone: HISTORY_TZ,
    timeformat: 'unixtime',
    wind_speed_unit: 'kn',
    cell_selection: 'land',
  })
  if (model !== 'best_match') qs.set('models', model)
  return `${api}?${qs}`
}

async function getResult(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok) throw new Error((json as { reason?: string } | null)?.reason ?? `HTTP ${res.status}`)
  return forecastResults(json)[0]
}

export interface FetchedDay extends ReducedDay {
  model: string
  notes: string[]
}

function datesBetween(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/**
 * Fetch a date range for one weather point: one request with `model`; any day
 * it leaves incomplete is fetched again from FALLBACK_MODEL (one more request)
 * and noted on the record.
 */
export async function fetchPointDays(opts: {
  api: string
  lat: number
  lon: number
  start: string
  end: string
  model: string
  keepHours: (date: string) => number[]
  signal?: AbortSignal
}): Promise<Map<string, FetchedDay>> {
  const { api, lat, lon, start, end, model, keepHours, signal } = opts
  const out = new Map<string, FetchedDay>()
  let primaryError: string | null = null
  try {
    const result = await getResult(buildHistoryUrl(api, lat, lon, start, end, model), signal)
    for (const [d, r] of reduceResult(result, keepHours)) out.set(d, { ...r, model, notes: [] })
  } catch (e) {
    if (signal?.aborted) throw e
    primaryError = (e as Error).message
  }

  const dates = datesBetween(start, end)
  const need = primaryError ? dates : dates.filter(d => !out.get(d)?.complete)
  if (need.length === 0 || model === FALLBACK_MODEL) {
    if (primaryError) throw new Error(primaryError)
    return out
  }

  let fb: Map<string, ReducedDay>
  try {
    fb = reduceResult(await getResult(buildHistoryUrl(api, lat, lon, need[0], need[need.length - 1], FALLBACK_MODEL), signal), keepHours)
  } catch (e) {
    if (signal?.aborted || out.size === 0) throw e
    return out   // keep the incomplete primary days rather than nothing
  }
  for (const d of need) {
    const g = fb.get(d)
    if (!g) continue
    const prior = out.get(d)
    if (prior && !g.complete && prior.gaps.length <= g.gaps.length) continue
    const why = primaryError ? `${model} unavailable (${primaryError})` : `${model} missing ${prior?.gaps.join(', ') || 'data'}`
    out.set(d, { ...g, model: FALLBACK_MODEL, notes: [why] })
  }
  return out
}
