import { create } from 'zustand'
import {
  addForecasts, deleteForecast as dbDeleteForecast, deleteWindow as dbDeleteWindow, listPlaces,
  loadHistoryRecords, putActuals, putLimits, putMonths, putWindow, replaceHistoryData, type HistoryDump,
} from '../data/db'
import type { ActualRecord, ForecastRecord, HistoryLimits, HistoryMode, LaunchSite, MonthRecord, TimeWindow } from '../data/models'
import { ARCHIVE_API, FORECAST_API, PRIMARY_MODEL, chunks, fetchSitesDays } from '../data/logic/history/open-meteo'
import { DEFAULT_LIMITS, MORNING_WINDOW, historySites, limitsFor, maxLaunchOffset, newHistoryId } from '../data/logic/history/sites'
import {
  actualKey, indexActuals, keepHoursFn, mergeActual, monthNeeds, monthRecord, monthStatus, pastDates, pruneHours,
  type ActualsIndex,
} from '../data/logic/history/backfill'
import { formatMonth, localToMs, monthOf, todayLocal, windowHours, windowRange } from '../data/logic/history/time'
import { buildHistoryFile, historyFileSummary, parseHistoryFile } from '../data/logic/history/io'
import { downloadText } from '../data/place-io'
import { usePlacesStore } from './places-store'
import { trackEvent } from '../lib/analytics'
import type { HistoryRoute } from '../data/logic/history/route'

export type { HistoryRoute }

const SETTINGS_KEY = 'ultrapilot_historySettings'

interface Settings {
  mode: HistoryMode | null   // null until first visit: seeded from the flight mode
  /** 'all' or a launch-site id. */
  siteId: string
  /** 'any' or a window id (Year / Month colouring). */
  windowPick: string
  persistRequested: boolean
}

const DEFAULT_SETTINGS: Settings = { mode: null, siteId: 'all', windowPick: 'morning', persistRequested: false }

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) {
      const { mode, siteId, windowPick, persistRequested } = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as Settings
      return { mode, siteId, windowPick, persistRequested }
    }
  } catch {}
  return { ...DEFAULT_SETTINGS }
}

export type BackfillKind = 'missing' | 'refresh' | 'window'

export interface BackfillJob {
  month: string
  kind: BackfillKind
  progress: string
}

interface HistoryStore extends Settings {
  loaded: boolean
  route: HistoryRoute
  limits: HistoryLimits[]
  windows: TimeWindow[]
  actuals: ActualsIndex
  forecasts: ForecastRecord[]
  months: MonthRecord[]
  job: BackfillJob | null
  /** Result of the last backfill / save / import, shown once. */
  message: string | null

  init: (fallbackMode: HistoryMode) => Promise<void>
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void
  setRoute: (r: HistoryRoute) => void
  setMessage: (m: string | null) => void

  /** Fetch a month for the picked site (or all). Started by a tap. */
  backfill: (month: string, kind: BackfillKind, windowId?: string) => Promise<void>
  cancelBackfill: () => void

  saveLimits: (l: HistoryLimits) => Promise<void>
  saveWindow: (w: Omit<TimeWindow, 'id'> & { id?: string }) => Promise<void>
  /** Delete a window; with removeHours, drop stored hours no other window needs. */
  removeWindow: (id: string, removeHours: boolean) => Promise<void>

  /** Save a forecast for the chosen sites that have Fetch history on. Started by a tap. */
  saveForecast: (siteIds: string[], date: string, hour: number, model: string) => Promise<string>
  removeForecast: (id: number) => Promise<void>

  exportData: () => Promise<void>
  /** Parse a file; returns its summary for a confirm, and the dump to apply. */
  readImport: (file: File) => Promise<{ summary: string; dump: HistoryDump }>
  applyImport: (dump: HistoryDump) => Promise<void>
  clearAll: () => Promise<void>
}

let abort: AbortController | null = null

function pickedSites(siteId: string): LaunchSite[] {
  return historySites(usePlacesStore.getState().launchSites).filter(s => siteId === 'all' || s.id === siteId)
}

const names = (sites: LaunchSite[]) => (sites.length <= 3 ? sites.map(s => s.name).join(', ') : `${sites[0].name} + ${sites.length - 1} more`)

export const useHistoryStore = create<HistoryStore>((set, get) => {
  async function reloadRecords() {
    const r = await loadHistoryRecords()
    // Seed the limits and the Morning window on first run
    const limits = [...r.limits]
    for (const d of DEFAULT_LIMITS) if (!limits.some(l => l.id === d.id)) { await putLimits(d); limits.push(d) }
    let windows = r.windows
    if (!windows.length) { await putWindow(MORNING_WINDOW); windows = [MORNING_WINDOW] }
    set({ limits, windows, actuals: indexActuals(r.actuals), forecasts: r.forecasts, months: r.months, loaded: true })
  }

  function persistSettings() {
    const s = get()
    const out: Settings = { mode: s.mode, siteId: s.siteId, windowPick: s.windowPick, persistRequested: s.persistRequested }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(out)) } catch {}
  }

  return {
    ...loadSettings(),
    loaded: false,
    route: { level: 'year', year: Number(todayLocal().slice(0, 4)) },
    limits: [],
    windows: [],
    actuals: new Map(),
    forecasts: [],
    months: [],
    job: null,
    message: null,

    init: async (fallbackMode) => {
      if (!get().mode) { set({ mode: fallbackMode }); persistSettings() }
      // Ask once for storage that the browser won't evict under pressure
      if (!get().persistRequested) {
        try { await navigator.storage?.persist?.() } catch {}
        set({ persistRequested: true }); persistSettings()
      }
      await usePlacesStore.getState().load()
      if (!get().loaded) await reloadRecords()
    },

    setSetting: (key, value) => {
      set({ [key]: value } as Partial<HistoryStore>)
      persistSettings()
    },

    setRoute: (route) => set({ route }),
    setMessage: (message) => set({ message }),

    backfill: async (month, kind, windowId) => {
      if (get().job) return
      const today = todayLocal()
      const { windows, limits } = get()
      const needs = monthNeeds(pickedSites(get().siteId), month, get().actuals, windows, limits, today)
      const targets = kind === 'missing' ? needs.missing
        : kind === 'refresh' ? needs.provisional
        : needs.windowGaps.find(g => g.window.id === windowId)?.sites ?? []
      const dates = pastDates(month, today)
      if (!targets.length || !dates.length) return

      abort = new AbortController()
      const signal = abort.signal
      const failures: string[] = []
      let saved = 0
      let cancelled = false
      let done = 0
      trackEvent(`history_backfill_${kind}`)

      for (const batch of chunks(targets)) {
        set({ job: { month, kind, progress: `${names(batch)} — ${done + 1}–${done + batch.length} of ${targets.length} sites…` } })
        // Refresh fetches just the span of provisional days
        let start = dates[0], end = dates[dates.length - 1]
        if (kind === 'refresh') {
          const prov = dates.filter(d => batch.some(s => get().actuals.get(actualKey(s.id, d))?.quality === 'provisional'))
          if (prov.length) { start = prov[0]; end = prov[prov.length - 1] }
        }
        let failed = false
        try {
          const fetched = await fetchSitesDays({
            api: ARCHIVE_API, sites: batch, start, end, model: PRIMARY_MODEL,
            keepHours: s => keepHoursFn(s, windows, limits), signal,
          })
          const fetchedAt = new Date().toISOString()
          const actuals = new Map(get().actuals)
          const changed: ActualRecord[] = []
          for (const site of batch) {
            for (const day of fetched.get(site.id)?.values() ?? []) {
              const rec = mergeActual(site.id, actuals.get(actualKey(site.id, day.date)), day, fetchedAt, today)
              if (rec) { changed.push(rec); actuals.set(actualKey(site.id, rec.date), rec) }
            }
          }
          await putActuals(changed)
          saved += changed.length
          set({ actuals })
        } catch (e) {
          if (signal.aborted) cancelled = true
          else { failed = true; failures.push(`${names(batch)}: ${(e as Error).message}`) }
        }
        // Keep what was stored; an interrupted month is marked incomplete
        const recs = batch.map(s => monthRecord(s.id, month, monthStatus(s.id, month, get().actuals, today, failed || cancelled), windows,
          get().months.find(m => m.siteId === s.id && m.month === month)))
        await putMonths(recs)
        const ids = new Set(batch.map(s => s.id))
        set({ months: [...get().months.filter(m => !(ids.has(m.siteId) && m.month === month)), ...recs] })
        done += batch.length
        if (cancelled) break
      }

      abort = null
      const offline = typeof navigator !== 'undefined' && !navigator.onLine
      set({
        job: null,
        message: cancelled ? `Cancelled — ${saved} site-day${saved === 1 ? '' : 's'} kept.`
          : failures.length ? `${offline ? 'Offline. ' : ''}Some sites failed (month marked incomplete): ${failures.join('; ')}`
          : `${formatMonth(month)}: ${saved} site-day${saved === 1 ? '' : 's'} stored.`,
      })
    },

    cancelBackfill: () => abort?.abort(),

    saveLimits: async (l) => {
      await putLimits(l)
      set({ limits: [...get().limits.filter(x => x.id !== l.id), l] })
    },

    saveWindow: async (w) => {
      const win: TimeWindow = { ...w, id: w.id ?? newHistoryId('win') }
      await putWindow(win)
      set({ windows: [...get().windows.filter(x => x.id !== win.id), win] })
    },

    removeWindow: async (id, removeHours) => {
      if (id === MORNING_WINDOW.id) return   // Morning always exists
      await dbDeleteWindow(id)
      const remaining = get().windows.filter(w => w.id !== id)
      set({ windows: remaining })
      if (!removeHours) return
      const byId = new Map(usePlacesStore.getState().launchSites.map(s => [s.id, s]))
      const actuals = new Map(get().actuals)
      const changed: ActualRecord[] = []
      for (const rec of actuals.values()) {
        const site = byId.get(rec.siteId)
        if (!site) continue
        const next = pruneHours(rec, remaining, site, get().limits)
        if (next) { changed.push(next); actuals.set(actualKey(rec.siteId, rec.date), next) }
      }
      await putActuals(changed)
      set({ actuals })
    },

    saveForecast: async (siteIds, date, hour, model) => {
      const today = todayLocal()
      if (date < today) return 'Forecasts can be saved for today or later only.'
      if (!get().loaded) await reloadRecords()
      const sites = historySites(usePlacesStore.getState().launchSites).filter(s => siteIds.includes(s.id))
      if (!sites.length) return 'None of the chosen sites has Fetch history on — turn it on in the site’s place form.'
      const { windows, limits, mode } = get()
      const lim = limitsFor(limits, mode ?? 'balloon')
      // The window you're planning in: the first enabled one holding the plan hour
      const enabled = windows.filter(w => w.enabled)
      const windowFor = (s: LaunchSite) => enabled.find(w => {
        const r = windowRange(w, date, s.lat, s.lon)
        return hour * 60 >= Math.floor(r.start / 60) * 60 && hour * 60 <= r.end
      }) ?? enabled.find(w => w.id === MORNING_WINDOW.id) ?? MORNING_WINDOW
      const savedAt = new Date().toISOString()
      const records: ForecastRecord[] = []
      const failures: string[] = []
      for (const batch of chunks(sites)) {
        try {
          const fetched = await fetchSitesDays({
            api: FORECAST_API, sites: batch, start: date, end: date, model,
            keepHours: s => () => windowHours(windowFor(s), date, s.lat, s.lon, maxLaunchOffset(limits)),
            signal: AbortSignal.timeout(30_000),
          })
          for (const s of batch) {
            const day = fetched.get(s.id)?.get(date)
            if (!day || !Object.keys(day.hours).length) { failures.push(`${s.name}: no data`); continue }
            const w = windowFor(s)
            const launchMs = localToMs(date, windowRange(w, date, s.lat, s.lon).start + lim.launchOffsetMin)
            records.push({
              siteId: s.id, date, windowId: w.id, model: day.model, api: FORECAST_API, savedAt,
              leadHours: Math.round(((launchMs - Date.parse(savedAt)) / 3_600_000) * 10) / 10,
              groundFt: day.groundFt, elevationM: day.elevationM, hours: day.hours, ...(day.notes.length ? { notes: day.notes } : {}),
            })
          }
        } catch (e) {
          failures.push(`${names(batch)}: ${(e as Error).message}`)
        }
      }
      if (records.length) {
        const added = await addForecasts(records)
        set({ forecasts: [...get().forecasts, ...added] })
        trackEvent('history_forecast_saved')
      }
      const skipped = siteIds.length - sites.length
      const msg = records.length
        ? `Saved the forecast for ${records.length} site${records.length === 1 ? '' : 's'} on ${date}.${skipped ? ` ${skipped} without Fetch history skipped.` : ''}`
        : 'Nothing saved.'
      return failures.length ? `${msg} ${failures.join('; ')}` : msg
    },

    removeForecast: async (id) => {
      await dbDeleteForecast(id)
      set({ forecasts: get().forecasts.filter(f => f.id !== id) })
    },

    exportData: async () => {
      const [places, records] = await Promise.all([listPlaces(), loadHistoryRecords()])
      const sites = places.filter(p => p.category === 'launch' && p.fetchHistory)
      const file = buildHistoryFile({ sites, ...records })
      downloadText(JSON.stringify(file), `ultrapilot_wind_history_${todayLocal()}.json`, 'application/json')
      trackEvent('history_export')
    },

    readImport: async (file) => {
      const dump = parseHistoryFile(await file.text())
      return { summary: historyFileSummary(dump), dump }
    },

    applyImport: async (dump) => {
      await replaceHistoryData(dump, true)
      await usePlacesStore.getState().refresh()
      await reloadRecords()
      set({ message: `Imported ${historyFileSummary(dump)}.` })
      trackEvent('history_import')
    },

    clearAll: async () => {
      await replaceHistoryData({ sites: [], limits: [], windows: [], actuals: [], forecasts: [], months: [] }, false)
      await reloadRecords()
      set({ message: 'Wind History data deleted. Sites keep Fetch history on — backfill to start again.' })
    },
  }
})

/** The month a route is about (for prompts). */
export function routeMonth(r: HistoryRoute): string | null {
  return r.level === 'month' ? r.month : r.level === 'day' ? monthOf(r.date) : null
}
