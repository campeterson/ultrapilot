// Wind History Day map: saved-forecast drift tracks (dashed grey, cruise
// altitude) drawn over the flight plan's layers, which draw the actuals.
import maplibregl from 'maplibre-gl'
import { theme } from '../../theme'
import type { DayModel } from '../../../data/logic/history/day'

const SRC = 'history-forecast'
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

export function ensureHistoryLayers(map: maplibregl.Map) {
  if (map.getSource(SRC)) return
  map.addSource(SRC, { type: 'geojson', data: EMPTY })
  map.addLayer({ id: 'history-forecast-line', type: 'line', source: SRC, filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': theme.colors.forecastTrack, 'line-width': 2.5, 'line-dasharray': [2, 1.5] } })
  map.addLayer({ id: 'history-forecast-end', type: 'circle', source: SRC, filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 4.5, 'circle-color': theme.colors.forecastTrack, 'circle-stroke-color': '#000', 'circle-stroke-width': 1.2 } })
}

/** Each shown save's cruise-altitude track, per site. */
export function forecastFeatures(day: DayModel, shownSaves: Set<string>, cruiseIndex: number): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  for (const s of day.sites) {
    for (const [key, src] of Object.entries(s.forecasts)) {
      if (!shownSaves.has(key)) continue
      const coords = src.plan.levels.find(l => l.index === cruiseIndex)?.track?.coords
      if (!coords || coords.length < 2) continue
      features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } })
      features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: coords[coords.length - 1] } })
    }
  }
  return { type: 'FeatureCollection', features }
}

export function setForecastData(map: maplibregl.Map, data: GeoJSON.FeatureCollection) {
  ;(map.getSource(SRC) as maplibregl.GeoJSONSource | undefined)?.setData(data)
}
