import { useEffect, useMemo, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '../map/pmtiles-protocol'
import { theme } from '../../theme'
import { usePlacesStore } from '../../../state/places-store'
import { useUnits } from '../../hooks/useUnits'
import type { DayModel } from '../../../data/logic/history/day'
import type { FlightPlanView } from '../../hooks/useFlightPlan'
import { PROTOMAPS_STYLE_LIGHT } from '../map/map-style'
import { ensurePlaceLayers, setPlaceData } from '../map/place-layers'
import { ensurePlanLayers, fitPlan, setPlanData } from '../map/plan-layers'
import { ensureHistoryLayers, forecastFeatures, setForecastData } from '../map/history-layers'
import { useSatelliteLayer } from '../map/useSatelliteLayer'
import { BasemapToggle } from '../map/BasemapToggle'

const PAD = { top: 30, bottom: 30, left: 30, right: 50 }
const noop = () => {}

/** The Day view's map: the flight plan's drawing (numbered sites, a track per
 *  altitude, 15 min dots) for the actual, saved forecasts dashed on top, and
 *  the places (landing / caution / do-not-land areas) underneath. */
export function DayMap({ day, view, shownSaves }: { day: DayModel; view: FlightPlanView; shownSaves: Set<string> }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const loadedRef = useRef(false)
  const units = useUnits()
  const places = usePlacesStore(s => s.places)
  const fc = useMemo(() => forecastFeatures(day, shownSaves, view.cruiseIndex), [day, shownSaves, view.cruiseIndex])
  const latest = useRef({ view, fc, unit: units.altitude })
  latest.current = { view, fc, unit: units.altitude }

  useEffect(() => {
    if (!containerRef.current) return
    const first = view.sites[0]
    const map = new maplibregl.Map({
      container: containerRef.current, style: PROTOMAPS_STYLE_LIGHT, center: first ? [first.lon, first.lat] : [-111.8, 41.7], zoom: 10,
      attributionControl: false, pitchWithRotate: false, dragRotate: false,
    })
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left')
    map.on('load', () => {
      loadedRef.current = true
      ensurePlanLayers(map, noop)
      ensureHistoryLayers(map)
      ensurePlaceLayers(map, 'plan-drift-casing')
      setPlaceData(map, usePlacesStore.getState().places, { hideLaunchPoints: true })
      const { view: v, fc: f, unit } = latest.current
      setPlanData(map, v.sites, v.sites.map(s => s.id), v, unit)
      setForecastData(map, f)
      fitPlan(map, v, v.sites, PAD, false)
    })
    mapRef.current = map
    const ro = new ResizeObserver(() => map.resize())
    ro.observe(containerRef.current)
    return () => { ro.disconnect(); loadedRef.current = false; map.remove(); mapRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (map && loadedRef.current) setPlaceData(map, places, { hideLaunchPoints: true })
  }, [places])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    setPlanData(map, view.sites, view.sites.map(s => s.id), view, units.altitude)
    setForecastData(map, fc)
  }, [view, fc, units.altitude])

  // Re-frame when the date, sites or drawn tracks change
  const frameKey = `${view.baseTs}|${view.sites.map(s => s.id).join()}|${view.compare}|${view.cruiseIndex}|${view.altitudesFt.join()}`
  useEffect(() => {
    const map = mapRef.current
    if (map && loadedRef.current) fitPlan(map, latest.current.view, latest.current.view.sites, PAD)
  }, [frameKey])

  useSatelliteLayer(mapRef, 'plan', () => loadedRef.current, ['places-fill', 'plan-drift-casing'])

  return (
    <div style={{ position: 'relative', marginBottom: '10px' }}>
      <div ref={containerRef} style={{ width: '100%', height: '320px', borderRadius: '8px', overflow: 'hidden', border: `1px solid ${theme.colors.darkBorder}` }} />
      <BasemapToggle view="plan" style={{ position: 'absolute', top: '8px', right: '8px', zIndex: 5 }} />
    </div>
  )
}
