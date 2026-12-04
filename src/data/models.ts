// ─── Session ─────────────────────────────────────────────────────────────────

export interface Session {
  id: string          // ISO timestamp used as primary key
  startTime: string   // ISO
  endTime: string | null
  originLat: number
  originLon: number
  originAltMSL: number
  maxAGL: number
  totalDistanceNM: number
  deviceInfo: string
  deletedAt?: string | null  // ISO; set when soft-deleted to trash
  /** Flight mode when the session started. Missing on older / imported sessions. */
  aircraft?: FlightMode
}

// ─── Track Points ─────────────────────────────────────────────────────────────

export interface TrackPoint {
  sessionId: string
  ts: number        // unix ms
  lat: number
  lon: number
  altMSL: number    // meters
  speed: number     // m/s
  heading: number   // degrees
  accuracy: number  // meters
}

// ─── Events / Stamps ─────────────────────────────────────────────────────────

export type StampEventType =
  | 'session_start'
  | 'session_end'
  | 'takeoff'
  | 'landing'
  | 'engine_start'
  | 'engine_shutdown'
  | 'checklist_complete'
  | 'wing_layout'
  | 'weather'
  | 'waypoint'
  | 'preflight'
  | 'maneuver'
  | 'custom'
  // Balloon / LTA
  | 'cold_inflation'
  | 'hot_inflation'
  | 'deflation'
  | 'pibal'
  | 'fuel_switch'

export interface StampEvent {
  id: string        // uuid
  sessionId: string
  ts: number        // unix ms
  type: StampEventType
  lat: number
  lon: number
  altMSL: number    // meters
  altAGL: number    // meters above origin
  speed: number     // m/s
  note: string | null
}

// ─── Checklists ───────────────────────────────────────────────────────────────

export type ChecklistCategory =
  | 'preflight'
  | 'before_takeoff'
  | 'in_flight'
  | 'before_landing'
  | 'post_flight'
  | 'custom'

export interface ChecklistItem {
  id: string
  text: string
  order: number
}

export interface Checklist {
  id: string
  name: string
  category: ChecklistCategory
  items: ChecklistItem[]
  /** Which flight mode this checklist belongs to. Missing = 'powered' (pre-LTA data). */
  aircraft?: FlightMode
  createdAt: string  // ISO
  updatedAt: string  // ISO
}

// ─── Waypoints ───────────────────────────────────────────────────────────────

export interface Waypoint {
  id: string
  name: string
  lat: number
  lon: number
  note: string | null
  createdAt: string  // ISO
}

// ─── Airports ─────────────────────────────────────────────────────────────────

export interface Airport {
  id: string    // "KJEF"
  name: string
  lat: number
  lon: number
  elev: number  // ft MSL
}

// ─── Instruments ─────────────────────────────────────────────────────────────

export type InstrumentId =
  | 'gs'        // Ground speed (kt)
  | 'agl'       // Altitude AGL (ft)
  | 'msl'       // GPS altitude MSL (ft)
  | 'vs'        // Vertical speed (fpm)
  | 'hdg'       // Ground track (°)
  | 'dist'      // Distance to origin (nm)
  | 'brg'       // Bearing to origin (°)
  | 'brg_arrow' // Bearing to origin — arrow display
  | 'etime'     // Elapsed flight time
  | 'sess'      // Elapsed session time
  | 'tod'       // Time of day (local clock)
  | 'maxalt'    // Max AGL this session (ft)
  | 'avgs'      // Avg ground speed this session (kt)
  | 'avgvs'     // Avg vertical speed while climbing/descending (fpm)
  | 'wdir'      // Estimated wind direction (from, °)
  | 'wspd'      // Estimated wind speed (kt)
  | 'dtk'       // Desired track to direct-to (°)
  | 'dtk_arrow' // Bearing to direct-to — arrow display
  | 'dte'       // Distance to direct-to (nm)
  | 'xtk'       // Cross-track error (nm)
  | 'ete'       // Est. time enroute to direct-to (min)
  | 'hsi'       // Horizontal situation indicator (composite SVG)

export const INSTRUMENT_LABELS: Record<InstrumentId, string> = {
  gs: 'GND SPD',
  agl: 'AGL',
  msl: 'MSL',
  vs: 'V/S',
  hdg: 'TRACK',
  dist: 'DIST',
  brg: 'BRG',
  brg_arrow: '→ ORIG',
  etime: 'FLT',
  sess: 'SESS',
  tod: 'TIME',
  maxalt: 'MAX AGL',
  avgs: 'AVG SPD',
  avgvs: 'AVG V/S',
  wdir: 'WIND',
  wspd: 'WIND SPD',
  dtk: 'DTK',
  dtk_arrow: '→ D→',
  dte: 'DTE',
  xtk: 'XTK',
  ete: 'ETE',
  hsi: 'HSI',
}

export const INSTRUMENT_DESCRIPTIONS: Record<InstrumentId, string> = {
  gs: 'Ground speed',
  agl: 'Height above origin',
  msl: 'GPS altitude',
  vs: 'Climb/descent rate',
  hdg: 'Direction of travel',
  dist: 'Range from origin',
  brg: 'Heading to origin',
  brg_arrow: 'Arrow to origin',
  etime: 'Flight duration',
  sess: 'Session duration',
  tod: 'Local clock time',
  maxalt: 'Peak AGL this session',
  avgs: 'Avg ground speed',
  avgvs: 'Avg climb/descent',
  wdir: 'Est. wind from',
  wspd: 'Est. wind speed',
  dtk: 'Course to direct-to',
  dtk_arrow: 'Arrow to direct-to',
  dte: 'Range to direct-to',
  xtk: 'Off-course error',
  ete: 'Time to direct-to',
  hsi: 'Course + deviation',
}

export interface InstrumentGroup {
  name: string
  ids: InstrumentId[]
}

export const INSTRUMENT_GROUPS: InstrumentGroup[] = [
  { name: 'Speed',     ids: ['gs', 'avgs'] },
  { name: 'Altitude',  ids: ['agl', 'msl', 'maxalt', 'vs', 'avgvs'] },
  { name: 'Track',     ids: ['hdg'] },
  { name: 'Wind',      ids: ['wdir', 'wspd'] },
  { name: 'Origin',    ids: ['dist', 'brg', 'brg_arrow'] },
  { name: 'Direct-to', ids: ['dtk', 'dtk_arrow', 'dte', 'xtk', 'ete', 'hsi'] },
  { name: 'Time',      ids: ['etime', 'sess', 'tod'] },
]

export const DEFAULT_INSTRUMENT_STRIP: InstrumentId[] = ['agl', 'msl', 'gs', 'hdg', 'dist', 'etime']

// ─── Routes ───────────────────────────────────────────────────────────────────

export interface Route {
  id: string
  name: string
  waypointIds: string[]  // ordered
  createdAt: string
  updatedAt: string
}

// ─── GPS Position ─────────────────────────────────────────────────────────────

export interface GPSPosition {
  lat: number
  lon: number
  altMSL: number    // meters
  speed: number     // m/s
  heading: number   // degrees
  accuracy: number  // meters
  ts: number        // unix ms
}

// ─── Offline Tilesets ────────────────────────────────────────────────────────

export type Bbox = [minLon: number, minLat: number, maxLon: number, maxLat: number]

/** A tileset offered to the user for download. Catalog is hardcoded in
 *  src/data/logic/tilesets-catalog.ts; not persisted. */
export interface TilesetCatalogEntry {
  id: string
  name: string
  description: string
  bbox: Bbox
  url: string
  estimatedSizeBytes: number
  maxZoom: number
}

/** A downloaded PMTiles archive persisted in IndexedDB. */
export interface Tileset {
  id: string
  name: string
  bbox: Bbox
  blob: Blob
  sizeBytes: number
  downloadedAt: string   // ISO
  sourceUrl: string
}

// ─── Flight Mode ─────────────────────────────────────────────────────────────

/** 'powered' = PPC / ultralight (default). 'lta' = balloon / lighter-than-air. */
export type FlightMode = 'powered' | 'lta'

// ─── Windreader (LTA) ────────────────────────────────────────────────────────

/** One measured drift vector. In a balloon, ground track/speed IS the wind at
 *  that altitude, so each sample is a direct wind reading. */
export interface WindreaderSample {
  ts: number         // unix ms (end of the measurement interval)
  altMSLft: number   // mean altitude over the interval
  trackDeg: number   // direction of travel (wind blowing TOWARD), true
  speedKts: number
}

// ─── Display units ───────────────────────────────────────────────────────────
// Everything is stored in ft / kt / nm / fpm (positions in m, m/s);
// these only change what's shown.

export type AltitudeUnit = 'ft' | 'm'
export type SpeedUnit = 'kt' | 'mph' | 'kmh' | 'ms'
export type DistanceUnit = 'nm' | 'sm' | 'km'
export type VerticalSpeedUnit = 'fpm' | 'ms'

export interface UnitPrefs {
  altitude: AltitudeUnit
  speed: SpeedUnit
  distance: DistanceUnit
  vertical: VerticalSpeedUnit
}
/** 'none' = no reference altitude (e.g. a whole-flight wind profile). */
export type WindBandRelation = 'above' | 'current' | 'below' | 'none'

/** Averaged reading for one altitude band. */
export interface WindBand {
  altMSLft: number   // band center
  trackDeg: number   // vector-averaged direction of travel
  speedKts: number   // vector-averaged speed
  count: number      // samples in the average (≤ max per band)
  lastTs: number     // newest sample in this band
  relation: WindBandRelation
}

// ─── Flight Planning ─────────────────────────────────────────────────────────

/** A launch-site place, as the flight plan sees it: one point (an area's first
 *  corner). Derived from Place — see place-logic.launchSitesFrom. */
export interface LaunchSite {
  id: string
  name: string
  lat: number
  lon: number
  /** Field elevation, ft MSL. null = use the forecast model's terrain height. */
  elevFt: number | null
  createdAt: string  // ISO
  /** Wind History grouping (see Place). null = not in a group, not in History. */
  groupId: string | null
  ownWeatherPoint: boolean
  modes: HistoryMode[]
}

/** One forecast level for one hour: wind at an MSL height. */
export interface ForecastLevel {
  mslFt: number
  speedKt: number
  dirFrom: number   // degrees true, meteorological "from"
}

/** The whole sounding for one hour at one site, sorted low → high. */
export interface ForecastHour {
  ts: number                  // epoch ms, top of the hour
  levels: ForecastLevel[]
  surfaceSpeedKt: number | null   // 10 m
  surfaceDirFrom: number | null
  gustKt: number | null
  precipProb: number | null
}

/** Hourly forecast for one launch site from one model. */
export interface SiteForecast {
  siteId: string
  model: string
  /** Terrain height the model reported for the grid cell, ft MSL. */
  modelElevFt: number
  hours: ForecastHour[]
  fetchedAt: number
}

/** Planning altitudes: fixed AGL above each site, or one shared MSL set. */
export type PlanAltitudeMode = 'agl' | 'msl'

// ─── Zones ───────────────────────────────────────────────────────────────────

/** good = green landing zone, caution = yellow, nogo = red / do not land. */
export type ZoneRating = 'good' | 'caution' | 'nogo'

/** A rated area (good / caution / no land), as zone checks see it. Derived
 *  from Place — see place-logic.zonesFrom. Coordinates are [lon, lat]. */
export interface Zone {
  id: string
  name: string
  rating: ZoneRating
  /** MultiPolygon: polygons → rings (first = outer, rest = holes) → points. */
  polygons: [number, number][][][]
  /** File it came from, for grouping and bulk delete. */
  source: string
  note: string | null
  createdAt: string  // ISO
}

// ─── Places ──────────────────────────────────────────────────────────────────

/** What a place is for. good / caution / nogo match ZoneRating. */
export type PlaceCategory = 'launch' | ZoneRating | 'poi'

export type PlaceGeometry =
  | { type: 'Point'; coordinates: [number, number] }
  | { type: 'MultiPolygon'; coordinates: [number, number][][][] }

/** A user point or area: launch site, landing zone rating, or point of interest. */
export interface Place {
  id: string
  name: string
  category: PlaceCategory
  geometry: PlaceGeometry
  /** Ground elevation, ft MSL — used for launch sites. null = forecast terrain. */
  elevFt: number | null
  note: string | null
  /** Where it came from: an imported file name, "Drawn on map", or "Added". */
  source: string
  createdAt: string  // ISO
  // ── Launch sites only: Wind History grouping ──
  /** Group (a town) this launch site belongs to. Missing/null = ungrouped,
   *  which keeps the site out of Wind History. */
  groupId?: string | null
  /** Fetch weather at this site instead of the group's point (a site on a
   *  different valley floor or bench). */
  ownWeatherPoint?: boolean
  /** History modes the site is scored in. Missing = both. */
  modes?: HistoryMode[]
}

// ─── Wind History ────────────────────────────────────────────────────────────
// Past mornings per launch site: was it flyable, and where would a balloon
// have gone. Actuals (Open-Meteo Historical Forecast API) and saved forecasts
// live in separate stores and are never mixed. Launch sites are places of
// category 'launch' with a groupId.

/** History scores a balloon flight (drift tracks + winds aloft) or a powered
 *  parachute / ultralight (ground weather only). */
export type HistoryMode = 'balloon' | 'ultralight'

/** A place, usually a town, holding launch sites close to each other. */
export interface SiteGroup {
  id: string
  name: string
  /** Weather point. null = the average of the group's sites. */
  lat: number | null
  lon: number | null
  color: string
}

export interface HistoryLimits {
  id: HistoryMode
  mode: HistoryMode
  name: string
  surfaceMaxKt: number
  gustMaxKt: number
  /** Wind at flight altitude. Balloon only. */
  aloftMaxKt: number | null
  capeMaxJkg: number
  launchOffsetMin: number
}

export type WindowAnchor = 'sunrise' | 'sunset' | 'clock'

export interface TimeWindow {
  id: string
  name: string
  anchor: WindowAnchor
  /** Minutes from the anchor; for 'clock', minutes after midnight. */
  startOffsetMin: number
  durationMin: number
  modes: HistoryMode[]
  enabled: boolean
}

/** One stored hour (see H in history/wind.ts for the order):
 *  [sfcKt, sfcDir, gustKt, u500, v500, u1000, v1000, tempC, precipMm, capeJkg, wxCode]
 *  u/v are knots the air moves toward east / north, rounded to integers.
 *  null = the model didn't return it. */
export type HourRow = (number | null)[]

/** Hours keyed by local hour "00"…"23" — only hours inside enabled windows. */
export type HourMap = Record<string, HourRow>

export type ActualQuality = 'provisional' | 'final'

export interface ActualRecord {
  /** Group id, or a site id when the site has its own weather point. */
  pointId: string
  date: string          // YYYY-MM-DD, local
  model: string         // Open-Meteo model id actually used
  fetchedAt: string     // ISO
  quality: ActualQuality
  /** Model ground height at the point, m — the AGL reference. */
  elevationM: number | null
  hours: HourMap
  notes?: string[]
}

export interface ForecastRecord {
  id?: number           // auto-increment
  pointId: string
  date: string
  windowId: string
  model: string
  api: string
  savedAt: string       // ISO
  /** Launch time minus savedAt, hours. */
  leadHours: number
  elevationM: number | null
  hours: HourMap
  notes?: string[]
}

export type MonthStatus = 'complete' | 'partial' | 'provisional'

export interface MonthRecord {
  pointId: string
  month: string         // YYYY-MM
  status: MonthStatus
  fetchedAt: string
  /** Window ids whose hours were fetched. */
  hoursCovered: string[]
}
