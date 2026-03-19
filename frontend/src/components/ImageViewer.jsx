import React, { useRef, useEffect, useState, useCallback } from 'react'
import EmptyState from './EmptyState'
import { getContainedImageRect, scaleDetection } from '../utils/imageScaling'
import { drawCrownCircles, drawBiomassMap, drawDensityGrid } from '../utils/vizLayers'

// Drawing constants
const CROWN_COLOR = '74, 222, 128'
const BOX_LINE_WIDTH = 1.5
const CENTROID_RADIUS = 3

function drawDetection(ctx, det) {
  const { x, y, w, h, cx, cy, score } = det
  const alpha = 0.4 + score * 0.5

  ctx.strokeStyle = `rgba(${CROWN_COLOR}, ${Math.min(alpha + 0.15, 1)})`
  ctx.fillStyle = `rgba(${CROWN_COLOR}, ${score * 0.12})`
  ctx.lineWidth = BOX_LINE_WIDTH

  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = `rgba(${CROWN_COLOR}, ${Math.min(alpha + 0.2, 1)})`
  ctx.beginPath()
  ctx.arc(cx, cy, CENTROID_RADIUS, 0, Math.PI * 2)
  ctx.fill()
}

function redraw(canvas, imageEl, detections) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, width, height)

  const { renderWidth, renderHeight, offsetX, offsetY } = getContainedImageRect(
    width, height, imageEl.naturalWidth, imageEl.naturalHeight
  )

  ctx.drawImage(imageEl, offsetX, offsetY, renderWidth, renderHeight)

  if (!detections?.length) return

  detections.forEach((det) => {
    const scaled = scaleDetection(
      det, imageEl.naturalWidth, imageEl.naturalHeight,
      renderWidth, renderHeight, offsetX, offsetY
    )
    drawDetection(ctx, scaled)
  })
}

// Zoom helpers
const MIN_SCALE = 0.5
const MAX_SCALE = 12
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// Component
export default function ImageViewer({ imageUrl, detections, imageSize, status, hasImage, vizLayer = 'boxes', useSegmentation = false }) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const [loadedImageEl, setLoadedImageEl] = useState(null)
  const [isTiffPreview, setIsTiffPreview] = useState(false)

  // Viewport: scale + translate for pan/zoom.
  const [viewport, setViewport] = useState({ scale: 1, x: 0, y: 0 })
  const viewportRef = useRef(viewport)
  viewportRef.current = viewport

  const isPanning = useRef(false)
  const panStart = useRef({ mx: 0, my: 0, vx: 0, vy: 0 })

  // Reset viewport when a new image is loaded.
  useEffect(() => {
    setViewport({ scale: 1, x: 0, y: 0 })
  }, [imageUrl])

  // Decode the image whenever the URL changes.
  useEffect(() => {
    if (!imageUrl) { setLoadedImageEl(null); setIsTiffPreview(false); return }
    const img = new Image()
    img.onload = () => { setLoadedImageEl(img); setIsTiffPreview(false) }
    img.onerror = () => {
      // Browser cannot decode (likely TIFF). Show placeholder canvas.
      setLoadedImageEl(null)
      setIsTiffPreview(true)
    }
    img.src = imageUrl
  }, [imageUrl])

  // Redraw canvas on any relevant change.
  const performRedraw = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return
    const { width, height } = container.getBoundingClientRect()
    if (!width || !height) return
    canvas.width = Math.round(width)
    canvas.height = Math.round(height)
    if (!loadedImageEl) return

    // Always draw the image; bounding boxes only for 'boxes' layer.
    redraw(canvas, loadedImageEl, vizLayer === 'boxes' ? detections : null)

    // Additional analysis overlay layers drawn on top of the image.
    if (detections?.length && vizLayer !== 'boxes') {
      const ctx = canvas.getContext('2d')
      const nw  = loadedImageEl.naturalWidth
      const nh  = loadedImageEl.naturalHeight
      if      (vizLayer === 'crowns')  drawCrownCircles(ctx, nw, nh, detections)
      else if (vizLayer === 'biomass') drawBiomassMap(ctx, nw, nh, detections)
      else if (vizLayer === 'density') drawDensityGrid(ctx, nw, nh, detections)
    }
  }, [loadedImageEl, detections, vizLayer])

  useEffect(() => {
    performRedraw()
    const container = containerRef.current
    if (!container) return
    const ro = new ResizeObserver(performRedraw)
    ro.observe(container)
    return () => ro.disconnect()
  }, [performRedraw])

  // Wheel zoom
  const handleWheel = useCallback((e) => {
    e.preventDefault()
    const container = containerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const cx = e.clientX - rect.left
    const cy = e.clientY - rect.top
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18
    const { scale, x, y } = viewportRef.current
    const newScale = clamp(scale * factor, MIN_SCALE, MAX_SCALE)
    const ratio = newScale / scale
    setViewport({
      scale: newScale,
      x: cx - ratio * (cx - x),
      y: cy - ratio * (cy - y),
    })
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [handleWheel])

  // Mouse pan
  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0) return
    isPanning.current = true
    panStart.current = {
      mx: e.clientX, my: e.clientY,
      vx: viewportRef.current.x, vy: viewportRef.current.y,
    }
    e.currentTarget.style.cursor = 'grabbing'
  }, [])

  const handleMouseMove = useCallback((e) => {
    if (!isPanning.current) return
    const { mx, my, vx, vy } = panStart.current
    setViewport((prev) => ({
      ...prev,
      x: vx + (e.clientX - mx),
      y: vy + (e.clientY - my),
    }))
  }, [])

  const stopPan = useCallback((e) => {
    isPanning.current = false
    if (e?.currentTarget) e.currentTarget.style.cursor = ''
  }, [])

  // Double-click reset
  const handleDblClick = useCallback(() => {
    setViewport({ scale: 1, x: 0, y: 0 })
  }, [])

  const zoomIn = () => {
    setViewport((v) => {
      const newScale = clamp(v.scale * 1.35, MIN_SCALE, MAX_SCALE)
      const container = containerRef.current
      const cx = container ? container.clientWidth / 2 : 0
      const cy = container ? container.clientHeight / 2 : 0
      const ratio = newScale / v.scale
      return { scale: newScale, x: cx - ratio * (cx - v.x), y: cy - ratio * (cy - v.y) }
    })
  }

  const zoomOut = () => {
    setViewport((v) => {
      const newScale = clamp(v.scale / 1.35, MIN_SCALE, MAX_SCALE)
      const container = containerRef.current
      const cx = container ? container.clientWidth / 2 : 0
      const cy = container ? container.clientHeight / 2 : 0
      const ratio = newScale / v.scale
      return { scale: newScale, x: cx - ratio * (cx - v.x), y: cy - ratio * (cy - v.y) }
    })
  }

  const zoomReset = () => setViewport({ scale: 1, x: 0, y: 0 })

  // TIFF placeholder canvas
  // Draw a stylised "no preview" state when the browser can't decode the file.
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!isTiffPreview || !canvas || !container) return
    const { width, height } = container.getBoundingClientRect()
    canvas.width = Math.round(width)
    canvas.height = Math.round(height)
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, width, height)

    // Draw detected bounding boxes on a neutral background if we have results.
    if (detections?.length && imageSize) {
      const { renderWidth, renderHeight, offsetX, offsetY } = getContainedImageRect(
        width, height, imageSize.width, imageSize.height
      )
      // Hatched background in image area.
      ctx.fillStyle = 'rgba(255,255,255,0.03)'
      ctx.fillRect(offsetX, offsetY, renderWidth, renderHeight)
      ctx.strokeStyle = 'rgba(255,255,255,0.06)'
      ctx.lineWidth = 0.5
      for (let i = 0; i < renderWidth + renderHeight; i += 20) {
        ctx.beginPath()
        ctx.moveTo(offsetX + i, offsetY)
        ctx.lineTo(offsetX, offsetY + i)
        ctx.stroke()
      }
      if (vizLayer === 'boxes') {
        detections.forEach((det) => {
          const scaled = scaleDetection(
            det, imageSize.width, imageSize.height,
            renderWidth, renderHeight, offsetX, offsetY
          )
          drawDetection(ctx, scaled)
        })
      } else if (vizLayer === 'crowns') {
        drawCrownCircles(ctx, imageSize.width, imageSize.height, detections)
      } else if (vizLayer === 'biomass') {
        drawBiomassMap(ctx, imageSize.width, imageSize.height, detections)
      } else if (vizLayer === 'density') {
        drawDensityGrid(ctx, imageSize.width, imageSize.height, detections)
      }
    }
  }, [isTiffPreview, detections, imageSize, vizLayer])

  const showCanvas = hasImage
  const isZoomed = viewport.scale !== 1 || viewport.x !== 0 || viewport.y !== 0

  return (
    <div
      className="image-viewer"
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={stopPan}
      onMouseLeave={stopPan}
      onDoubleClick={handleDblClick}
      style={{ cursor: hasImage ? 'grab' : 'default' }}
    >
      {!hasImage && <EmptyState />}

      {/* Pan/zoom wrapper — the CSS transform is applied here */}
      <div
        className="image-viewer__canvas-wrapper"
        style={{
          display: showCanvas ? 'block' : 'none',
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
          transformOrigin: '0 0',
        }}
      >
        <canvas
          ref={canvasRef}
          className="image-viewer__canvas"
          aria-label="Tree crown detection visualization"
        />
      </div>

      {/* TIFF warning badge */}
      {isTiffPreview && hasImage && (
        <div className="image-viewer__tiff-notice" aria-live="polite">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          GeoTIFF — browser preview unavailable · detections shown on coordinate grid
        </div>
      )}

      {/* Inference state overlays */}
      {status === 'loading' && (
        <div className="image-viewer__overlay" aria-live="polite">
          <div className="inference-badge">
            <span className="spinner spinner--lg" aria-hidden="true" />
            {useSegmentation
              ? 'Running tiled inference + SAM… (may take 5–20 s)'
              : 'Running tiled inference…'}
          </div>
        </div>
      )}

      {status === 'empty' && hasImage && (
        <div className="image-viewer__overlay image-viewer__overlay--subtle" aria-live="polite">
          <div className="inference-badge inference-badge--warn">
            No crowns detected. Try lowering the threshold or adjusting patch size.
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="image-viewer__overlay image-viewer__overlay--subtle" aria-live="polite">
          <div className="inference-badge inference-badge--error">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            Inference error — check the left panel.
          </div>
        </div>
      )}

      {/* Zoom controls */}
      {hasImage && (
        <div className="zoom-controls" aria-label="Zoom controls">
          <button className="zoom-btn" onClick={zoomIn} title="Zoom in (scroll up)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
          <button
            className="zoom-btn zoom-btn--label"
            onClick={zoomReset}
            title="Reset zoom (double-click image)"
          >
            {Math.round(viewport.scale * 100)}%
          </button>
          <button className="zoom-btn" onClick={zoomOut} title="Zoom out (scroll down)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
          {isZoomed && (
            <button className="zoom-btn zoom-btn--reset" onClick={zoomReset} title="Fit to screen">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>
              </svg>
            </button>
          )}
        </div>
      )}

      {/* Detection legend */}
      {status === 'success' && detections?.length > 0 && (
        <div className="image-viewer__legend" aria-hidden="true">
          {vizLayer === 'biomass' ? (
            <>
              <span className="legend-gradient" aria-hidden="true" />
              <span>Low → High biomass</span>
            </>
          ) : vizLayer === 'density' ? (
            <>
              <span className="legend-dot legend-dot--dim" />
              <span className="legend-dot" style={{ marginLeft: 3 }} />
              <span>Low → High canopy density</span>
            </>
          ) : (
            <>
              <span className="legend-dot" />
              <span>{vizLayer === 'crowns' ? 'Crown footprint' : 'Tree crown'}</span>
            </>
          )}
        </div>
      )}
    </div>
  )
}
