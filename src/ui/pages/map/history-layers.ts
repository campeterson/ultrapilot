// Wind History Day map: every site's drift track for the actual (solid, in
// its group colour) and each shown saved forecast (dashed, grey), with marks
// at 60 and 90 min.
import maplibregl from 'maplibre-gl'
import { theme } from '../../theme'
import type { DayModel } from '../../../data/logic/history/day'
import type { HistoryAltitude } from '../../../data/logic/history/wind'

const SRC = 'history-day'
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const solidLine: maplibregl.FilterSpecification = ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['to-boolean', ['get', 'dashed']]]]
const dashedLine: maplibregl.FilterSpecification = ['all', ['==', ['geometry-type'], 'LineString'], ['to-boolean', ['get', 'dashed']]]

export function ensureHistoryLayers(map: maplibregl.Map) {
  if (map.getSource(SRC)) return
  map.addSource(SRC, { type: 'geojson', data: EMPTY })
  map.addLayer({ id: 'history-casing', type: 'line', source: SRC, filter: solidLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-width': 5.5, 'line-opacity': 0.45 } })
  map.addLayer({ id: 'history-actual', type: 'line', source: SRC, filter: solidLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3 } })
  map.addLayer({ id: 'history-forecast', type: 'line', source: SRC, filter: dashedLine,
    paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2, 1.5] } })
  map.addLayer({ id: 'history-marks', type: 'circle', source: SRC, filter: ['==', ['get', 'kind'], 'mark'],
    paint: { 'circle-radius': ['case', ['to-boolean', ['get', 'end']], 5, 3.5], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#000', 'circle-stroke-width': 1.2 } })
  map.addLayer({ id: 'history-mark-labels', type: 'symbol', source: SRC, filter: ['all', ['==', ['get', 'kind'], 'mark'], ['to-boolean', ['get', 'end']]],
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Open Sans Regular'], 'text-size': 10, 'text-anchor': 'left', 'text-offset': [0.7, 0] },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#000', 'text-halo-width': 1.3 } })
  map.addLayer({ id: 'history-sites', type: 'circle', source: SRC, filter: ['==', ['get', 'kind'], 'site'],
    paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
  map.addLayer({ id: 'history-site-labels', type: 'symbol', source: SRC, filter: ['==', ['get', 'kind'], 'site'],
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Regular'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 1] },
    paint: { 'text-color': theme.colors.cream, 'text-halo-color': '#000', 'text-halo-width': 1.3 } })
}

export interface HistoryMapOptions {
  altitude: HistoryAltitude
  duration: 60 | 90
  showActual: boolean
  /** ForecastSave keys to draw. */
  shownSaves: Set<string>
}

export function historyFeatures(day: DayModel, o: HistoryMapOptions): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  const addTrack = (coords: [number, number][], color: string, dashed: boolean, label: string) => {
    const line = coords.slice(0, o.duration + 1)
    if (line.length < 2) return
    features.push({ type: 'Feature', properties: { color, dashed }, geometry: { type: 'LineString', coordinates: line } })
    if (o.duration === 90 && coords.length > 61) {
      features.push({ type: 'Feature', properties: { kind: 'mark', color, end: false }, geometry: { type: 'Point', coordinates: coords[60] } })
    }
    features.push({ type: 'Feature', properties: { kind: 'mark', color, end: true, label }, geometry: { type: 'Point', coordinates: line[line.length - 1] } })
  }
  for (const s of day.sites) {
    features.push({ type: 'Feature', properties: { kind: 'site', color: s.group.color, name: s.site.name }, geometry: { type: 'Point', coordinates: [s.site.lon, s.site.lat] } })
    const a = s.actual?.tracks[o.altitude]
    if (o.showActual && a) addTrack(a.track.coords, s.group.color, false, '')
    for (const [key, src] of Object.entries(s.forecasts)) {
      const f = src.tracks[o.altitude]
      if (o.shownSaves.has(key) && f) addTrack(f.track.coords, theme.colors.forecastTrack, true, 'fcst')
    }
  }
  return { type: 'FeatureCollection', features }
}

export function setHistoryData(map: maplibregl.Map, data: GeoJSON.FeatureCollection) {
  ;(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined)?.setData(data)
}

export function fitHistory(map: maplibregl.Map, data: GeoJSON.FeatureCollection, animate: boolean) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  const add = ([lon, lat]: number[]) => { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat) }
  for (const f of data.features) {
    if (f.geometry.type === 'Point') add(f.geometry.coordinates)
    else if (f.geometry.type === 'LineString') f.geometry.coordinates.forEach(add)
  }
  if (!Number.isFinite(w)) return
  map.fitBounds([[w, s], [e, n]], { padding: 40, maxZoom: 12, duration: animate ? 500 : 0 })
}
