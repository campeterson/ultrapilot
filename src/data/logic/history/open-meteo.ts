// Open-Meteo requests for Wind History. Every call is started by a tap —
// nothing in History fetches on its own. Many sites go in one request
// (comma-separated coordinates), as the flight plan does.
import type { LaunchSite } from '../../models'
import { forecastResults, type OpenMeteoResult } from '../forecast-logic'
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

/** Sites per request — keeps each response a few MB at most. */
export const SITES_PER_REQUEST = 8

export function buildHistoryUrl(api: string, sites: { lat: number; lon: number }[], start: string, end: string, model: string): string {
  const qs = new URLSearchParams({
    latitude: sites.map(s => s.lat.toFixed(4)).join(','),
    longitude: sites.map(s => s.lon.toFixed(4)).join(','),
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

async function getResults(url: string, signal?: AbortSignal): Promise<OpenMeteoResult[]> {
  const res = await fetch(url, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok) throw new Error((json as { reason?: string } | null)?.reason ?? `HTTP ${res.status}`)
  return forecastResults(json)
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

/** siteId → date → day. */
export type FetchedSites = Map<string, Map<string, FetchedDay>>

/**
 * Fetch a date range for up to SITES_PER_REQUEST sites: one request with
 * `model`; days it leaves incomplete are fetched again from FALLBACK_MODEL
 * (one more request for the sites that need it) and noted on the record.
 */
export async function fetchSitesDays(opts: {
  api: string
  sites: LaunchSite[]
  start: string
  end: string
  model: string
  keepHours: (site: LaunchSite) => (date: string) => number[]
  signal?: AbortSignal
}): Promise<FetchedSites> {
  const { api, sites, start, end, model, keepHours, signal } = opts
  const out: FetchedSites = new Map(sites.map(s => [s.id, new Map()]))
  let primaryError: string | null = null
  try {
    const results = await getResults(buildHistoryUrl(api, sites, start, end, model), signal)
    sites.forEach((site, i) => {
      if (!results[i]) return
      for (const [d, r] of reduceResult(results[i], site, keepHours(site))) out.get(site.id)!.set(d, { ...r, model, notes: [] })
    })
  } catch (e) {
    if (signal?.aborted) throw e
    primaryError = (e as Error).message
  }

  const dates = datesBetween(start, end)
  const need = new Map(sites.map(s => [s.id, primaryError ? dates : dates.filter(d => !out.get(s.id)!.get(d)?.complete)]))
  const fbSites = sites.filter(s => need.get(s.id)!.length)
  if (!fbSites.length || model === FALLBACK_MODEL) {
    if (primaryError) throw new Error(primaryError)
    return out
  }

  const all = fbSites.flatMap(s => need.get(s.id)!).sort()
  let results: OpenMeteoResult[]
  try {
    results = await getResults(buildHistoryUrl(api, fbSites, all[0], all[all.length - 1], FALLBACK_MODEL), signal)
  } catch (e) {
    if (signal?.aborted || primaryError) throw e
    return out   // keep the incomplete primary days rather than nothing
  }
  fbSites.forEach((site, i) => {
    if (!results[i]) return
    const fb = reduceResult(results[i], site, keepHours(site))
    const days = out.get(site.id)!
    for (const d of need.get(site.id)!) {
      const g = fb.get(d)
      if (!g) continue
      const prior = days.get(d)
      if (prior && !g.complete && prior.gaps.length <= g.gaps.length) continue
      const why = primaryError ? `${model} unavailable (${primaryError})` : `${model} missing ${prior?.gaps.join(', ') || 'data'}`
      days.set(d, { ...g, model: FALLBACK_MODEL, notes: [why] })
    }
  })
  return out
}

/** Split a list into request-sized chunks. */
export function chunks<T>(xs: T[], n = SITES_PER_REQUEST): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}
