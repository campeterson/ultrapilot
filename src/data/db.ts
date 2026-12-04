import { openDB, type IDBPDatabase } from 'idb'
import type {
  Session, TrackPoint, StampEvent, Checklist, Waypoint, Route, Tileset, LaunchSite, Zone, Place,
  SiteGroup, HistoryLimits, TimeWindow, ActualRecord, ForecastRecord, MonthRecord,
} from './models'
import { placeFromLaunchSite, placeFromZone } from './logic/place-logic'

const DB_NAME = 'ultrapilot'
const DB_VERSION = 8

type UltraPilotDB = {
  sessions: {
    key: string
    value: Session
  }
  trackPoints: {
    key: string
    value: TrackPoint & { id: string }
    indexes: { by_session: string }
  }
  events: {
    key: string
    value: StampEvent
    indexes: { by_session: string }
  }
  checklists: {
    key: string
    value: Checklist
  }
  waypoints: {
    key: string
    value: Waypoint
  }
  routes: {
    key: string
    value: Route
  }
  tilesets: {
    key: string
    value: Tileset
  }
  // launchSites + zones: v5/v6 only, migrated into places in v7 and dropped
  launchSites: {
    key: string
    value: LaunchSite
  }
  zones: {
    key: string
    value: Zone
  }
  places: {
    key: string
    value: Place
  }
  // ── Wind History (v8) ──
  groups: {
    key: string
    value: SiteGroup
  }
  limits: {
    key: string
    value: HistoryLimits
  }
  windows: {
    key: string
    value: TimeWindow
  }
  actuals: {
    key: [string, string]
    value: ActualRecord
    indexes: { date: string }
  }
  forecasts: {
    key: number
    value: ForecastRecord
    indexes: { point_date: [string, string]; date: string }
  }
  months: {
    key: [string, string]
    value: MonthRecord
  }
}

let _db: IDBPDatabase<UltraPilotDB> | null = null

async function getDB(): Promise<IDBPDatabase<UltraPilotDB>> {
  if (_db) return _db
  _db = await openDB<UltraPilotDB>(DB_NAME, DB_VERSION, {
    async upgrade(db, _oldVersion, _newVersion, tx) {
      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('trackPoints')) {
        const tpStore = db.createObjectStore('trackPoints', { keyPath: 'id' })
        tpStore.createIndex('by_session', 'sessionId')
      }
      if (!db.objectStoreNames.contains('events')) {
        const evStore = db.createObjectStore('events', { keyPath: 'id' })
        evStore.createIndex('by_session', 'sessionId')
      }
      if (!db.objectStoreNames.contains('checklists')) {
        db.createObjectStore('checklists', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('waypoints')) {
        db.createObjectStore('waypoints', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('routes')) {
        db.createObjectStore('routes', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('tilesets')) {
        db.createObjectStore('tilesets', { keyPath: 'id' })
      }
      // v7: launch sites and zones become places (same ids, so flight-plan
      // selections and stored forecasts still match)
      if (!db.objectStoreNames.contains('places')) {
        const places = db.createObjectStore('places', { keyPath: 'id' })
        if (db.objectStoreNames.contains('launchSites')) {
          const old = await tx.objectStore('launchSites').getAll()
          for (const site of old) places.put(placeFromLaunchSite(site))
          db.deleteObjectStore('launchSites')
        }
        if (db.objectStoreNames.contains('zones')) {
          const old = await tx.objectStore('zones').getAll()
          for (const zone of old) places.put(placeFromZone(zone))
          db.deleteObjectStore('zones')
        }
      }
      // v8: Wind History. Launch sites stay in places (groupId on the place).
      if (!db.objectStoreNames.contains('groups')) db.createObjectStore('groups', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('limits')) db.createObjectStore('limits', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('windows')) db.createObjectStore('windows', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('actuals')) {
        db.createObjectStore('actuals', { keyPath: ['pointId', 'date'] }).createIndex('date', 'date')
      }
      if (!db.objectStoreNames.contains('forecasts')) {
        const f = db.createObjectStore('forecasts', { keyPath: 'id', autoIncrement: true })
        f.createIndex('point_date', ['pointId', 'date'])
        f.createIndex('date', 'date')
      }
      if (!db.objectStoreNames.contains('months')) db.createObjectStore('months', { keyPath: ['pointId', 'month'] })
    },
  })
  return _db
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export async function listSessions(): Promise<Session[]> {
  const db = await getDB()
  const all = await db.getAll('sessions')
  return all
    .filter(s => !s.deletedAt)
    .sort((a, b) => b.startTime.localeCompare(a.startTime))
}

export async function listDeletedSessions(): Promise<Session[]> {
  const db = await getDB()
  const all = await db.getAll('sessions')
  return all
    .filter(s => !!s.deletedAt)
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
}

export async function getSession(id: string): Promise<Session | undefined> {
  const db = await getDB()
  return db.get('sessions', id)
}

export async function putSession(session: Session): Promise<void> {
  const db = await getDB()
  await db.put('sessions', session)
}

export async function softDeleteSession(id: string): Promise<void> {
  const db = await getDB()
  const existing = await db.get('sessions', id)
  if (!existing) return
  await db.put('sessions', { ...existing, deletedAt: new Date().toISOString() })
}

export async function restoreSession(id: string): Promise<void> {
  const db = await getDB()
  const existing = await db.get('sessions', id)
  if (!existing) return
  const { deletedAt: _omit, ...rest } = existing
  void _omit
  await db.put('sessions', { ...rest, deletedAt: null })
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['sessions', 'trackPoints', 'events'], 'readwrite')
  await tx.objectStore('sessions').delete(id)
  const tpIndex = tx.objectStore('trackPoints').index('by_session')
  const tpKeys = await tpIndex.getAllKeys(id)
  for (const key of tpKeys) await tx.objectStore('trackPoints').delete(key)
  const evIndex = tx.objectStore('events').index('by_session')
  const evKeys = await evIndex.getAllKeys(id)
  for (const key of evKeys) await tx.objectStore('events').delete(key)
  await tx.done
}

// ─── Track Points ─────────────────────────────────────────────────────────────

export async function addTrackPoint(point: TrackPoint): Promise<void> {
  const db = await getDB()
  const id = `${point.sessionId}_${point.ts}`
  await db.put('trackPoints', { ...point, id })
}

export async function bulkAddTrackPoints(points: TrackPoint[]): Promise<void> {
  if (points.length === 0) return
  const db = await getDB()
  const tx = db.transaction('trackPoints', 'readwrite')
  for (const point of points) {
    const id = `${point.sessionId}_${point.ts}`
    tx.store.put({ ...point, id })
  }
  await tx.done
}

export async function getTrackPoints(sessionId: string): Promise<TrackPoint[]> {
  const db = await getDB()
  const index = db.transaction('trackPoints').store.index('by_session')
  const results = await index.getAll(sessionId)
  return results.sort((a, b) => a.ts - b.ts)
}

// ─── Events ───────────────────────────────────────────────────────────────────

export async function addEvent(event: StampEvent): Promise<void> {
  const db = await getDB()
  await db.put('events', event)
}

export async function getEvents(sessionId: string): Promise<StampEvent[]> {
  const db = await getDB()
  const index = db.transaction('events').store.index('by_session')
  const results = await index.getAll(sessionId)
  return results.sort((a, b) => a.ts - b.ts)
}

// ─── Checklists ───────────────────────────────────────────────────────────────

export async function listChecklists(): Promise<Checklist[]> {
  const db = await getDB()
  return db.getAll('checklists')
}

export async function putChecklist(checklist: Checklist): Promise<void> {
  const db = await getDB()
  await db.put('checklists', checklist)
}

export async function deleteChecklist(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('checklists', id)
}

// ─── Waypoints ────────────────────────────────────────────────────────────────

export async function listWaypoints(): Promise<Waypoint[]> {
  const db = await getDB()
  const all = await db.getAll('waypoints')
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function putWaypoint(waypoint: Waypoint): Promise<void> {
  const db = await getDB()
  await db.put('waypoints', waypoint)
}

export async function deleteWaypoint(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('waypoints', id)
}

// ─── Routes ───────────────────────────────────────────────────────────────────

export async function listRoutes(): Promise<Route[]> {
  const db = await getDB()
  const all = await db.getAll('routes')
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function putRoute(route: Route): Promise<void> {
  const db = await getDB()
  await db.put('routes', route)
}

export async function deleteRoute(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('routes', id)
}

// ─── Tilesets ────────────────────────────────────────────────────────────────

export async function listTilesets(): Promise<Tileset[]> {
  const db = await getDB()
  const all = await db.getAll('tilesets')
  return all.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt))
}

export async function getTileset(id: string): Promise<Tileset | undefined> {
  const db = await getDB()
  return db.get('tilesets', id)
}

export async function putTileset(tileset: Tileset): Promise<void> {
  const db = await getDB()
  await db.put('tilesets', tileset)
}

export async function deleteTileset(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('tilesets', id)
}

// ─── Places ──────────────────────────────────────────────────────────────────

export async function listPlaces(): Promise<Place[]> {
  const db = await getDB()
  const all = await db.getAll('places')
  return all.sort((a, b) => a.name.localeCompare(b.name))
}

export async function putPlaces(places: Place[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('places', 'readwrite')
  for (const p of places) tx.store.put(p)
  await tx.done
}

export async function deletePlaces(ids: string[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('places', 'readwrite')
  for (const id of ids) tx.store.delete(id)
  await tx.done
}

/**
 * Import a bundle of waypoints + routes.
 * Skips any record whose ID already exists in the DB (no overwrite).
 * Returns counts of how many were actually inserted.
 */
export async function importBundle(
  waypoints: Waypoint[],
  routes: Route[],
): Promise<{ waypointsAdded: number; routesAdded: number }> {
  const db = await getDB()
  let waypointsAdded = 0
  let routesAdded = 0

  const tx = db.transaction(['waypoints', 'routes'], 'readwrite')
  const wpStore = tx.objectStore('waypoints')
  const rtStore = tx.objectStore('routes')

  for (const wp of waypoints) {
    const existing = await wpStore.get(wp.id)
    if (!existing) { wpStore.put(wp); waypointsAdded++ }
  }
  for (const rt of routes) {
    const existing = await rtStore.get(rt.id)
    if (!existing) { rtStore.put(rt); routesAdded++ }
  }

  await tx.done
  return { waypointsAdded, routesAdded }
}

// ─── Wind History ────────────────────────────────────────────────────────────

export async function listGroups(): Promise<SiteGroup[]> {
  const db = await getDB()
  const all = await db.getAll('groups')
  return all.sort((a, b) => a.name.localeCompare(b.name))
}

export async function putGroup(g: SiteGroup): Promise<void> {
  const db = await getDB()
  await db.put('groups', g)
}

/** Delete a group; its launch sites stay, ungrouped. */
export async function deleteGroup(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['groups', 'places'], 'readwrite')
  await tx.objectStore('groups').delete(id)
  for (const p of await tx.objectStore('places').getAll()) {
    if (p.groupId === id) await tx.objectStore('places').put({ ...p, groupId: null })
  }
  await tx.done
}

export interface HistoryRecords {
  limits: HistoryLimits[]
  windows: TimeWindow[]
  actuals: ActualRecord[]
  forecasts: ForecastRecord[]
  months: MonthRecord[]
}

export async function loadHistoryRecords(): Promise<HistoryRecords> {
  const db = await getDB()
  const [limits, windows, actuals, forecasts, months] = await Promise.all([
    db.getAll('limits'), db.getAll('windows'), db.getAll('actuals'), db.getAll('forecasts'), db.getAll('months'),
  ])
  return { limits, windows, actuals, forecasts, months }
}

export async function putLimits(l: HistoryLimits): Promise<void> {
  const db = await getDB()
  await db.put('limits', l)
}

export async function putWindow(w: TimeWindow): Promise<void> {
  const db = await getDB()
  await db.put('windows', w)
}

export async function deleteWindow(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('windows', id)
}

export async function putActuals(records: ActualRecord[]): Promise<void> {
  if (records.length === 0) return
  const db = await getDB()
  const tx = db.transaction('actuals', 'readwrite')
  for (const r of records) tx.store.put(r)
  await tx.done
}

export async function putMonths(records: MonthRecord[]): Promise<void> {
  if (records.length === 0) return
  const db = await getDB()
  const tx = db.transaction('months', 'readwrite')
  for (const r of records) tx.store.put(r)
  await tx.done
}

/** Add saved forecasts; returns them with their new ids. Never overwrites. */
export async function addForecasts(records: ForecastRecord[]): Promise<ForecastRecord[]> {
  const db = await getDB()
  const tx = db.transaction('forecasts', 'readwrite')
  const out: ForecastRecord[] = []
  for (const r of records) {
    const { id: _omit, ...rest } = r
    void _omit
    const id = await tx.store.add(rest as ForecastRecord)
    out.push({ ...rest, id })
  }
  await tx.done
  return out
}

export async function deleteForecast(id: number): Promise<void> {
  const db = await getDB()
  await db.delete('forecasts', id)
}

/** Everything History exports: its stores, plus the launch-site places. */
export interface HistoryDump extends HistoryRecords {
  groups: SiteGroup[]
  sites: Place[]
}

/** Replace every History store with `data`, and write its launch-site places
 *  (a place already here is updated, keeping anything the file doesn't set).
 *  With an empty dump this is "delete all history data": sites are ungrouped. */
export async function replaceHistoryData(data: HistoryDump): Promise<void> {
  const db = await getDB()
  const stores = ['groups', 'limits', 'windows', 'actuals', 'forecasts', 'months'] as const
  const tx = db.transaction([...stores, 'places'], 'readwrite')
  for (const n of stores) await tx.objectStore(n).clear()
  for (const g of data.groups) tx.objectStore('groups').put(g)
  for (const l of data.limits) tx.objectStore('limits').put(l)
  for (const w of data.windows) tx.objectStore('windows').put(w)
  for (const a of data.actuals) tx.objectStore('actuals').put(a)
  for (const f of data.forecasts) tx.objectStore('forecasts').put(f)
  for (const m of data.months) tx.objectStore('months').put(m)
  const places = tx.objectStore('places')
  const groupIds = new Set(data.groups.map(g => g.id))
  for (const p of await places.getAll()) {
    if (p.groupId && !groupIds.has(p.groupId)) await places.put({ ...p, groupId: null })
  }
  for (const s of data.sites) {
    const have = await places.get(s.id)
    await places.put(have ? { ...have, groupId: s.groupId ?? null, ownWeatherPoint: s.ownWeatherPoint, modes: s.modes } : s)
  }
  await tx.done
}
