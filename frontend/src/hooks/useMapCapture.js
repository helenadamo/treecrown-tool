import { useState, useCallback } from 'react'
import { stitchTiles, blobToFile } from '../utils/tileStitch'

/** Porto Alegre, RS, Brazil */
const DEFAULT_CENTER = [-30.0346, -51.2177]
const DEFAULT_ZOOM = 14

/**
 * Hook for map capture state and logic.
 * @param {{ onCapture: (file: File) => void, onError: (msg: string) => void }} opts
 */
export function useMapCapture({ onCapture, onError }) {
  const [bounds, setBounds] = useState(null)
  const [isCapturing, setIsCapturing] = useState(false)
  const [isDrawing, setIsDrawing] = useState(false)
  const [mapRef, setMapRef] = useState(null)

  const handleRectangleDrawn = useCallback((b) => {
    setBounds(b)
  }, [])

  const handleCapture = useCallback(async () => {
    if (!bounds) return

    const zoom = mapRef ? mapRef.getZoom() : DEFAULT_ZOOM
    const center = mapRef ? mapRef.getCenter() : { lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1] }

    setIsCapturing(true)
    onError(null)

    try {
      const { blob, width, height } = await stitchTiles(bounds, zoom)
      const metadata = {
        map_bounds: bounds,
        zoom_level: zoom,
        center: { lat: center.lat, lng: center.lng },
        capture_size_px: { width, height },
      }
      const file = blobToFile(blob, metadata)
      onCapture(file)
      setBounds(null)
    } catch (err) {
      onError(err.message || 'Capture failed')
    } finally {
      setIsCapturing(false)
    }
  }, [bounds, mapRef, onCapture, onError])

  const handleClear = useCallback(() => {
    setBounds(null)
  }, [])

  const toggleDrawing = useCallback(() => {
    setIsDrawing((d) => !d)
  }, [])

  const setDrawing = useCallback((value) => {
    setIsDrawing(value)
  }, [])

  return {
    bounds,
    isDrawing,
    isCapturing,
    mapRef: setMapRef,
    handleRectangleDrawn,
    handleCapture,
    handleClear,
    toggleDrawing,
    setDrawing,
  }
}
