import { useEffect, useMemo, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '../map/pmtiles-protocol'
import { theme } from '../../theme'
import { usePlacesStore } from '../../../state/places-store'
import type { DayModel } from '../../../data/logic/history/day'
import { PROTOMAPS_STYLE_LIGHT } from '../map/map-style'
import { ensurePlaceLayers, setPlaceData } from '../map/place-layers'
import { ensureHistoryLayers, fitHistory, historyFeatures, setHistoryData, type HistoryMapOptions } from '../map/history-layers'
import { useSatelliteLayer } from '../map/useSatelliteLayer'
import { BasemapToggle } from '../map/BasemapToggle'

/** The Day view's own map: tracks from every site in the group, with the
 *  places (landing / caution / do-not-land areas) underneath. */
export function DayMap({ day, options }: { day: DayModel; options: HistoryMapOptions }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const loadedRef = useRef(false)
  const places = usePlacesStore(s => s.places)
  const data = useMemo(() => historyFeatures(day, options), [day, options])
  const dataRef = useRef(data)
  dataRef.current = data

  useEffect(() => {
    if (!containerRef.current) return
    const first = day.sites[0]?.site
    const map = new maplibregl.Map({
      container: containerRef.current, style: PROTOMAPS_STYLE_LIGHT, center: first ? [first.lon, first.lat] : [-111.8, 41.7], zoom: 10,
      attributionControl: false, pitchWithRotate: false, dragRotate: false,
    })
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left')
    map.on('load', () => {
      loadedRef.current = true
      ensureHistoryLayers(map)
      ensurePlaceLayers(map, 'history-casing')
      setPlaceData(map, usePlacesStore.getState().places, { hideLaunchPoints: true })
      setHistoryData(map, dataRef.current)
      fitHistory(map, dataRef.current, false)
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
    if (map && loadedRef.current) { setHistoryData(map, data); fitHistory(map, data, true) }
  }, [data])

  useSatelliteLayer(mapRef, 'plan', () => loadedRef.current, ['places-fill', 'history-casing'])

  return (
    <div style={{ position: 'relative', marginBottom: '10px' }}>
      <div ref={containerRef} style={{ width: '100%', height: '320px', borderRadius: '8px', overflow: 'hidden', border: `1px solid ${theme.colors.darkBorder}` }} />
      <BasemapToggle view="plan" style={{ position: 'absolute', top: '8px', right: '8px', zIndex: 5 }} />
    </div>
  )
}
