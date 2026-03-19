import React, { useEffect, useRef } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ESRI_SATELLITE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

/** Porto Alegre, RS, Brazil */
const DEFAULT_CENTER = [-30.0346, -51.2177]
const DEFAULT_ZOOM = 14

const RECT_STYLE = {
  color: '#BDF741',
  weight: 2,
  fillOpacity: 0.2,
}

function MapRef({ onMapReady }) {
  const map = useMap()
  useEffect(() => {
    onMapReady(map)
    return () => onMapReady(null)
  }, [map, onMapReady])
  return null
}

/** Custom rectangle drawing — click-drag (avoids leaflet-draw bugs). */
function RectangleDraw({ onRectangleDrawn, isDrawing, onDrawingChange }) {
  const map = useMap()
  const startRef = useRef(null)
  const rectRef = useRef(null)

  useEffect(() => {
    if (!map || !isDrawing) return

    const wasDragging = map.dragging.enabled()
    map.dragging.disable()
    map.getContainer().style.cursor = 'crosshair'

    const onMouseDown = (e) => {
      L.DomEvent.stopPropagation(e)
      L.DomEvent.preventDefault(e)
      startRef.current = e.latlng
      rectRef.current = null
    }

    const onMouseMove = (e) => {
      if (!startRef.current) return
      const start = startRef.current
      const end = e.latlng
      const bounds = L.latLngBounds(start, end)
      if (rectRef.current) {
        rectRef.current.setBounds(bounds)
      } else {
        const rect = L.rectangle(bounds, RECT_STYLE)
        rect.addTo(map)
        rectRef.current = rect
      }
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (rectRef.current) {
          map.removeLayer(rectRef.current)
          rectRef.current = null
        }
        startRef.current = null
        onDrawingChange(false)
        map.getContainer().style.cursor = ''
        if (wasDragging) map.dragging.enable()
      }
    }

    const onDocMouseUp = (e) => {
      if (!startRef.current) return
      const start = startRef.current
      const point = map.mouseEventToLayerPoint(e)
      const end = map.layerPointToLatLng(point)
      const bounds = L.latLngBounds(start, end)
      if (rectRef.current) {
        map.removeLayer(rectRef.current)
        rectRef.current = null
      }
      startRef.current = null
      onDrawingChange(false)
      map.getContainer().style.cursor = ''
      if (wasDragging) map.dragging.enable()
      const area = Math.abs((bounds.getNorth() - bounds.getSouth()) * (bounds.getEast() - bounds.getWest()))
      if (area < 1e-6) return
      onRectangleDrawn({
        north: bounds.getNorth(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        west: bounds.getWest(),
      })
    }

    map.on('mousedown', onMouseDown)
    map.on('mousemove', onMouseMove)
    L.DomEvent.on(document, 'mouseup', onDocMouseUp)
    L.DomEvent.on(document, 'keydown', onKeyDown)

    return () => {
      map.off('mousedown', onMouseDown)
      map.off('mousemove', onMouseMove)
      L.DomEvent.off(document, 'mouseup', onDocMouseUp)
      L.DomEvent.off(document, 'keydown', onKeyDown)
      map.getContainer().style.cursor = ''
      if (wasDragging) map.dragging.enable()
      if (rectRef.current) {
        map.removeLayer(rectRef.current)
        rectRef.current = null
      }
      startRef.current = null
    }
  }, [map, isDrawing, onRectangleDrawn, onDrawingChange])

  return null
}

/** Show the drawn rectangle on the map. */
function RectangleOverlay({ bounds }) {
  const map = useMap()
  const rectRef = useRef(null)

  useEffect(() => {
    if (!map || !bounds) return
    const b = L.latLngBounds(
      [bounds.south, bounds.west],
      [bounds.north, bounds.east]
    )
    const rect = L.rectangle(b, RECT_STYLE)
    rect.addTo(map)
    rectRef.current = rect
    return () => {
      map.removeLayer(rect)
      rectRef.current = null
    }
  }, [map, bounds])

  return null
}

/**
 * Full-size map viewer for the main area. Renders the Leaflet map to fill its container.
 */
export function MapViewer({
  bounds,
  isDrawing,
  onRectangleDrawn,
  onDrawingChange,
  onMapReady,
}) {
  return (
    <div className="map-viewer">
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        className="map-viewer__map"
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer url={ESRI_SATELLITE} attribution="&copy; Esri" />
        <MapRef onMapReady={onMapReady} />
        <RectangleDraw
          onRectangleDrawn={onRectangleDrawn}
          isDrawing={isDrawing}
          onDrawingChange={onDrawingChange}
        />
        {bounds && <RectangleOverlay bounds={bounds} />}
      </MapContainer>
    </div>
  )
}

/**
 * Controls for map capture: hint, draw button, capture/clear actions.
 * Renders in the left panel; the map is shown in the main viewer area.
 */
export function MapCaptureControls({
  bounds,
  isDrawing,
  isCapturing,
  onDrawToggle,
  onCapture,
  onClear,
}) {
  return (
    <div className="map-capture">
      <p className="map-capture__hint">
        Click &quot;Draw rectangle&quot;, then click and drag on the map to select an area.
      </p>

      <div className="map-capture__draw-row">
        <button
          type="button"
          className={`btn btn--sm ${isDrawing ? 'btn--primary' : 'btn--secondary'}`}
          onClick={onDrawToggle}
          disabled={!!bounds}
          title={isDrawing ? 'Click and drag on map, or press Esc to cancel' : 'Draw a rectangle on the map'}
        >
          {isDrawing ? 'Drawing… (drag on map)' : 'Draw rectangle'}
        </button>
      </div>

      {bounds && (
        <div className="map-capture__actions">
          <button
            className="btn btn--primary btn--full"
            onClick={onCapture}
            disabled={isCapturing}
            aria-busy={isCapturing}
          >
            {isCapturing ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Capturing tiles…
              </>
            ) : (
              'Capture Area'
            )}
          </button>
          <button
            className="btn btn--ghost btn--full"
            onClick={onClear}
            disabled={isCapturing}
          >
            Clear selection
          </button>
        </div>
      )}
    </div>
  )
}
