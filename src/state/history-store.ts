import { create } from 'zustand'
import {
  addForecasts, deleteForecast as dbDeleteForecast, deleteWindow as dbDeleteWindow, listGroups, listPlaces,
  loadHistoryRecords, putActuals, putLimits, putMonths, putWindow, replaceHistoryData, type HistoryDump,
} from '../data/db'
import type { ActualRecord, ForecastRecord, HistoryLimits, HistoryMode, MonthRecord, TimeWindow } from '../data/models'
import {
  ARCHIVE_API, FORECAST_API, PRIMARY_MODEL, fetchPointDays,
} from '../data/logic/history/open-meteo'
import {
  DEFAULT_LIMITS, MORNING_WINDOW, limitsFor, maxLaunchOffset, newHistoryId, weatherPoints, type WeatherPoint,
} from '../data/logic/history/sites'
import {
  actualKey, indexActuals, keepHoursFn, mergeActual, monthNeeds, monthRecord, monthStatus, pastDates, pruneHours,
  type ActualsIndex,
} from '../data/logic/history/backfill'
import { formatMonth, localToMs, monthOf, todayLocal, windowHours, windowRange } from '../data/logic/history/time'
import { buildHistoryFile, historyFileSummary, parseHistoryFile } from '../data/logic/history/io'
import type { HistoryAltitude } from '../data/logic/history/wind'
import { downloadText } from '../data/place-io'
import { usePlacesStore } from './places-store'
import { trackEvent } from '../lib/analytics'

const SETTINGS_KEY = 'ultrapilot_historySettings'

import type { HistoryRoute } from '../data/logic/history/route'
export type { HistoryRoute }

interface Settings {
  mode: HistoryMode | null   // null until first visit: seeded from the flight mode
  /** 'all' or a group id. */
  groupId: string
  /** 'any' or a window id (Year / Month colouring). */
  windowPick: string
  dayAltitude: HistoryAltitude
  dayDuration: 60 | 90
  persistRequested: boolean
}

const DEFAULT_SETTINGS: Settings = {
  mode: null, groupId: 'all', windowPick: 'morning', dayAltitude: 1000, dayDuration: 60, persistRequested: false,
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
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

  /** Fetch a month for the points in the selected group (or all). Started by a tap. */
  backfill: (month: string, kind: BackfillKind, windowId?: string) => Promise<void>
  cancelBackfill: () => void

  saveLimits: (l: HistoryLimits) => Promise<void>
  saveWindow: (w: Omit<TimeWindow, 'id'> & { id?: string }) => Promise<void>
  /** Delete a window; with removeHours, drop stored hours no other window needs. */
  removeWindow: (id: string, removeHours: boolean) => Promise<void>

  /** Save the flight plan's forecast for the chosen sites' groups. Started by a tap. */
  saveForecast: (siteIds: string[], date: string, hour: number, model: string) => Promise<string>
  removeForecast: (id: number) => Promise<void>

  exportData: () => Promise<void>
  /** Parse a file; returns its summary for a confirm, and the dump to apply. */
  readImport: (file: File) => Promise<{ summary: string; dump: HistoryDump }>
  applyImport: (dump: HistoryDump) => Promise<void>
  clearAll: () => Promise<void>
}

let abort: AbortController | null = null

function points(groupId: string): WeatherPoint[] {
  const { groups, launchSites } = usePlacesStore.getState()
  return weatherPoints(groups, launchSites).filter(p => groupId === 'all' || p.groupId === groupId)
}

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
    const out: Settings = {
      mode: s.mode, groupId: s.groupId, windowPick: s.windowPick, dayAltitude: s.dayAltitude,
      dayDuration: s.dayDuration, persistRequested: s.persistRequested,
    }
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
      const pts = points(get().groupId)
      const needs = monthNeeds(pts, month, get().actuals, windows, limits, today)
      const targets = kind === 'missing' ? needs.missing
        : kind === 'refresh' ? needs.provisional
        : needs.windowGaps.find(g => g.window.id === windowId)?.points ?? []
      const dates = pastDates(month, today)
      if (!targets.length || !dates.length) return

      abort = new AbortController()
      const signal = abort.signal
      const failures: string[] = []
      let saved = 0
      let cancelled = false
      trackEvent(`history_backfill_${kind}`)

      for (let i = 0; i < targets.length; i++) {
        const p = targets[i]
        set({ job: { month, kind, progress: `${p.name} ${i + 1} of ${targets.length}…` } })
        // Refresh fetches just the provisional days
        let start = dates[0], end = dates[dates.length - 1]
        if (kind === 'refresh') {
          const prov = dates.filter(d => get().actuals.get(actualKey(p.id, d))?.quality === 'provisional')
          if (!prov.length) continue
          start = prov[0]; end = prov[prov.length - 1]
        }
        let failed = false
        try {
          const days = await fetchPointDays({
            api: ARCHIVE_API, lat: p.lat, lon: p.lon, start, end, model: PRIMARY_MODEL,
            keepHours: keepHoursFn(p, windows, limits), signal,
          })
          const fetchedAt = new Date().toISOString()
          const actuals = new Map(get().actuals)
          const changed: ActualRecord[] = []
          for (const day of days.values()) {
            const rec = mergeActual(p.id, actuals.get(actualKey(p.id, day.date)), day, fetchedAt, today)
            if (rec) { changed.push(rec); actuals.set(actualKey(p.id, rec.date), rec) }
          }
          await putActuals(changed)
          saved += changed.length
          set({ actuals })
        } catch (e) {
          if (signal.aborted) cancelled = true
          else { failed = true; failures.push(`${p.name}: ${(e as Error).message}`) }
        }
        // Keep what was stored; an interrupted month is marked incomplete
        const prior = get().months.find(m => m.pointId === p.id && m.month === month)
        const rec = monthRecord(p.id, month, monthStatus(p.id, month, get().actuals, today, failed || cancelled), windows, prior)
        await putMonths([rec])
        set({ months: [...get().months.filter(m => !(m.pointId === p.id && m.month === month)), rec] })
        if (cancelled) break
      }

      abort = null
      const offline = typeof navigator !== 'undefined' && !navigator.onLine
      set({
        job: null,
        message: cancelled ? `Cancelled — ${saved} day${saved === 1 ? '' : 's'} kept.`
          : failures.length ? `${offline ? 'Offline. ' : ''}Some points failed (month marked incomplete): ${failures.join('; ')}`
          : `${formatMonth(month)}: ${saved} day${saved === 1 ? '' : 's'} stored.`,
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
      const byId = new Map(points('all').map(p => [p.id, p]))
      const actuals = new Map(get().actuals)
      const changed: ActualRecord[] = []
      for (const rec of actuals.values()) {
        const p = byId.get(rec.pointId)
        if (!p) continue
        const next = pruneHours(rec, remaining, p, get().limits)
        if (next) { changed.push(next); actuals.set(actualKey(rec.pointId, rec.date), next) }
      }
      await putActuals(changed)
      set({ actuals })
    },

    saveForecast: async (siteIds, date, hour, model) => {
      const today = todayLocal()
      if (date < today) return 'Forecasts can be saved for today or later only.'
      if (!get().loaded) await reloadRecords()
      const { groups, launchSites } = usePlacesStore.getState()
      const groupIds = new Set(launchSites.filter(s => siteIds.includes(s.id) && s.groupId).map(s => s.groupId!))
      if (!groupIds.size) return 'None of the chosen sites is in a group — assign one on the Places page.'
      const pts = weatherPoints(groups, launchSites).filter(p => groupIds.has(p.groupId))
      const { windows, limits, mode } = get()
      const lim = limitsFor(limits, mode ?? 'balloon')
      // The window you're planning in: the first enabled one holding the plan hour
      const enabled = windows.filter(w => w.enabled)
      const holds = (w: TimeWindow, p: WeatherPoint) => {
        const r = windowRange(w, date, p.lat, p.lon)
        return hour * 60 >= Math.floor(r.start / 60) * 60 && hour * 60 <= r.end
      }
      const savedAt = new Date().toISOString()
      const records: ForecastRecord[] = []
      const failures: string[] = []
      for (const p of pts) {
        const w = enabled.find(x => holds(x, p)) ?? enabled.find(x => x.id === MORNING_WINDOW.id) ?? MORNING_WINDOW
        try {
          const days = await fetchPointDays({
            api: FORECAST_API, lat: p.lat, lon: p.lon, start: date, end: date, model,
            keepHours: () => windowHours(w, date, p.lat, p.lon, maxLaunchOffset(limits)),
            signal: AbortSignal.timeout(20_000),
          })
          const day = days.get(date)
          if (!day || !Object.keys(day.hours).length) { failures.push(`${p.name}: no data`); continue }
          const launchMs = localToMs(date, windowRange(w, date, p.lat, p.lon).start + lim.launchOffsetMin)
          records.push({
            pointId: p.id, date, windowId: w.id, model: day.model, api: FORECAST_API, savedAt,
            leadHours: Math.round(((launchMs - Date.parse(savedAt)) / 3_600_000) * 10) / 10,
            elevationM: day.elevationM, hours: day.hours, ...(day.notes.length ? { notes: day.notes } : {}),
          })
        } catch (e) {
          failures.push(`${p.name}: ${(e as Error).message}`)
        }
      }
      if (records.length) {
        const added = await addForecasts(records)
        set({ forecasts: [...get().forecasts, ...added] })
        trackEvent('history_forecast_saved')
      }
      const msg = records.length ? `Saved ${records.length} forecast${records.length === 1 ? '' : 's'} for ${date}.` : 'Nothing saved.'
      return failures.length ? `${msg} ${failures.join('; ')}` : msg
    },

    removeForecast: async (id) => {
      await dbDeleteForecast(id)
      set({ forecasts: get().forecasts.filter(f => f.id !== id) })
    },

    exportData: async () => {
      const [groups, places, records] = await Promise.all([listGroups(), listPlaces(), loadHistoryRecords()])
      const sites = places.filter(p => p.category === 'launch' && p.groupId)
      const file = buildHistoryFile({ groups, sites, ...records })
      downloadText(JSON.stringify(file), `ultrapilot_wind_history_${todayLocal()}.json`, 'application/json')
      trackEvent('history_export')
    },

    readImport: async (file) => {
      const dump = parseHistoryFile(await file.text())
      return { summary: historyFileSummary(dump), dump }
    },

    applyImport: async (dump) => {
      await replaceHistoryData(dump)
      await usePlacesStore.getState().refresh()
      await reloadRecords()
      set({ message: `Imported ${historyFileSummary(dump)}.` })
      trackEvent('history_import')
    },

    clearAll: async () => {
      await replaceHistoryData({ groups: [], sites: [], limits: [], windows: [], actuals: [], forecasts: [], months: [] })
      await usePlacesStore.getState().refresh()
      await reloadRecords()
      set({ message: 'Wind History data deleted. Launch sites are kept, ungrouped.' })
    },
  }
})

/** The month a route is about (for prompts). */
export function routeMonth(r: HistoryRoute): string | null {
  return r.level === 'month' ? r.month : r.level === 'day' ? monthOf(r.date) : null
}
