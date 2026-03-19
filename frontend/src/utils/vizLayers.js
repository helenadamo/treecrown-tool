/**
 * vizLayers.js — Pure canvas drawing functions for the canopy analysis overlay modes.
 */

import { getContainedImageRect } from './imageScaling'

// Coordinate helpers

function scaleParams(ctx, naturalW, naturalH) {
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height
  const { renderWidth, renderHeight, offsetX, offsetY } =
    getContainedImageRect(cw, ch, naturalW, naturalH)
  return {
    scaleX:  renderWidth  / naturalW,
    scaleY:  renderHeight / naturalH,
    offsetX,
    offsetY,
    renderWidth,
    renderHeight,
  }
}

/**
 * Return canvas-space ellipse parameters for one detection.
 * scaleFactor scales the rx/ry relative to the bbox — use 0.6 to
 * reduce overlap while keeping crowns visually distinct.
 */
function crownEllipse(det, scaleX, scaleY, offsetX, offsetY, scaleFactor = 1.0) {
  const cx = ((det.xmin + det.xmax) / 2) * scaleX + offsetX
  const cy = ((det.ymin + det.ymax) / 2) * scaleY + offsetY
  const rx = ((det.xmax - det.xmin) / 2) * scaleX * scaleFactor
  const ry = ((det.ymax - det.ymin) / 2) * scaleY * scaleFactor
  return { cx, cy, rx, ry }
}

/**
 * Trace a SAM polygon onto the canvas context.
 * ``polygon`` is an array of [x, y] pairs in natural image pixel coordinates.
 * Returns false and no-ops when polygon is absent or too short.
 */
function tracePolygon(ctx, polygon, scaleX, scaleY, offsetX, offsetY) {
  if (!polygon || polygon.length < 3) return false
  ctx.beginPath()
  polygon.forEach(([px, py], idx) => {
    const cx = px * scaleX + offsetX
    const cy = py * scaleY + offsetY
    if (idx === 0) ctx.moveTo(cx, cy)
    else ctx.lineTo(cx, cy)
  })
  ctx.closePath()
  return true
}

/**
 * Derive the canvas-space centroid of a polygon (average of vertices).
 */
function polygonCentroid(polygon, scaleX, scaleY, offsetX, offsetY) {
  const n  = polygon.length
  const sx = polygon.reduce((s, [x]) => s + x, 0) / n
  const sy = polygon.reduce((s, [, y]) => s + y, 0) / n
  return { cx: sx * scaleX + offsetX, cy: sy * scaleY + offsetY }
}

// Darkening overlay
// Applied before each analysis layer so overlays stand out against the
// orthomosaic base.  Approximates CSS brightness(0.78) saturate(0.85).

function darkenImage(ctx, naturalW, naturalH) {
  const { renderWidth, renderHeight, offsetX, offsetY } =
    scaleParams(ctx, naturalW, naturalH)
  ctx.save()
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'
  ctx.fillRect(offsetX, offsetY, renderWidth, renderHeight)
  ctx.restore()
}

// Color ramps

/**
 * Inferno-inspired colormap (used for AGB biomass maps in remote sensing).
 * Matches the Matplotlib "inferno" palette closely:
 *   0.0 → near-black dark purple  (#0D0221)
 *   0.3 → deep purple             (#57106E)
 *   0.6 → red-magenta             (#BC3754)
 *   0.8 → orange                  (#F8870E)
 *   1.0 → bright yellow-white     (#FCFFA4)
 *
 * t ∈ [0, 1].
 */
function infernoColor(t, alpha = 0.72) {
  const stops = [
    [13,  2,   33],   // 0.0
    [87,  16, 110],   // 0.25
    [188, 55,  84],   // 0.5
    [248, 135,  37],  // 0.75
    [252, 255, 164],  // 1.0
  ]
  const n  = stops.length - 1
  const i  = Math.min(Math.floor(t * n), n - 1)
  const u  = t * n - i
  const [r1, g1, b1] = stops[i]
  const [r2, g2, b2] = stops[i + 1]
  const r  = Math.round(r1 + (r2 - r1) * u)
  const g  = Math.round(g1 + (g2 - g1) * u)
  const b  = Math.round(b1 + (b2 - b1) * u)
  return `rgba(${r},${g},${b},${alpha})`
}

/**
 * Dark → forest-green → lime → yellow ramp for density grid.
 * t ∈ [0, 1].
 */
function densityColor(t, alpha) {
  const stops = [
    [10,  35,  15],   // 0.0  dark
    [30, 100,  40],   // 0.33 forest green
    [100, 210,  60],  // 0.66 lime
    [240, 250,  80],  // 1.0  yellow
  ]
  const n  = stops.length - 1
  const i  = Math.min(Math.floor(t * n), n - 1)
  const u  = t * n - i
  const [r1, g1, b1] = stops[i]
  const [r2, g2, b2] = stops[i + 1]
  const r  = Math.round(r1 + (r2 - r1) * u)
  const g  = Math.round(g1 + (g2 - g1) * u)
  const b  = Math.round(b1 + (b2 - b1) * u)
  return `rgba(${r},${g},${b},${alpha})`
}

// Layer A: Individual Crown Map

/**
 * Draw translucent ellipses approximating individual tree crown footprints.
 *
 * Style per spec:
 *   fill   rgba(170,255,120,0.14)
 *   stroke rgba(190,255,120,0.95)
 *   strokeWidth 1
 *
 * Crown footprints are scaled to ~60% of the bbox to limit overlap and give
 * a cleaner delineation appearance.
 */
export function drawCrownCircles(ctx, naturalW, naturalH, detections) {
  darkenImage(ctx, naturalW, naturalH)

  const { scaleX, scaleY, offsetX, offsetY } = scaleParams(ctx, naturalW, naturalH)

  ctx.save()
  detections.forEach((det) => {
    const hasPolygon = tracePolygon(ctx, det.polygon, scaleX, scaleY, offsetX, offsetY)

    if (!hasPolygon) {
      // Fallback: bbox-derived ellipse (no SAM polygon available)
      const { cx, cy, rx, ry } = crownEllipse(det, scaleX, scaleY, offsetX, offsetY, 0.6)
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    }

    ctx.fillStyle   = 'rgba(170,255,120,0.14)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(190,255,120,0.95)'
    ctx.lineWidth   = 1
    ctx.stroke()

    // Centroid dot
    const { cx: dotX, cy: dotY } = det.polygon
      ? polygonCentroid(det.polygon, scaleX, scaleY, offsetX, offsetY)
      : (() => {
          const e = crownEllipse(det, scaleX, scaleY, offsetX, offsetY, 0.6)
          return { cx: e.cx, cy: e.cy }
        })()
    ctx.beginPath()
    ctx.arc(dotX, dotY, 2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(190,255,120,0.9)'
    ctx.fill()
  })
  ctx.restore()
}

// Layer B: Biomass Distribution Map

/**
 * Draw crown ellipses coloured by estimated biomass using the inferno colormap.
 * Colors are normalised between the minimum and maximum biomass values across
 * all shown detections.
 *
 * Falls back to crown_area_px as the normalisation value when GSD / biomass
 * data is not available (no pixel-size entered by the user).
 */
export function drawBiomassMap(ctx, naturalW, naturalH, detections) {
  darkenImage(ctx, naturalW, naturalH)

  const { scaleX, scaleY, offsetX, offsetY } = scaleParams(ctx, naturalW, naturalH)

  const hasBiomass = detections.some((d) => d.biomass_estimate_kg != null)
  const values = detections.map(
    (d) => hasBiomass
      ? (d.biomass_estimate_kg ?? 0)
      : (d.crown_area_px ?? (d.xmax - d.xmin) * (d.ymax - d.ymin))
  )
  const minVal = Math.min(...values)
  const maxVal = Math.max(...values)
  const range  = maxVal - minVal || 1

  ctx.save()
  // Sort low → high so higher-biomass crowns render on top.
  const sorted = detections
    .map((det, i) => ({ det, i, t: (values[i] - minVal) / range }))
    .sort((a, b) => a.t - b.t)

  sorted.forEach(({ det, t }) => {
    const hasPolygon = tracePolygon(ctx, det.polygon, scaleX, scaleY, offsetX, offsetY)

    if (!hasPolygon) {
      const { cx, cy, rx, ry } = crownEllipse(det, scaleX, scaleY, offsetX, offsetY, 0.6)
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    }

    ctx.fillStyle   = infernoColor(t, 0.72)
    ctx.fill()
    ctx.strokeStyle = infernoColor(t, 0.90)
    ctx.lineWidth   = 0.8
    ctx.stroke()
  })
  ctx.restore()
}

// Layer C: Canopy Density Grid

/**
 * Divide the image into a cols×rows grid and colour each cell by its
 * canopy-cover percentage (sum of crown-bbox area / cell area).
 * Colour ramp: dark → forest green → lime → yellow.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} naturalW
 * @param {number} naturalH
 * @param {Array}  detections
 * @param {number} [cols=20]
 * @param {number} [rows=20]
 */
export function drawDensityGrid(
  ctx, naturalW, naturalH, detections,
  cols = 20, rows = 20
) {
  darkenImage(ctx, naturalW, naturalH)

  const { offsetX, offsetY, renderWidth, renderHeight } =
    scaleParams(ctx, naturalW, naturalH)

  const cellWpx  = naturalW / cols
  const cellHpx  = naturalH / rows
  const cellArea = cellWpx * cellHpx

  const grid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ count: 0, area: 0 }))
  )

  detections.forEach((det) => {
    const cx   = (det.xmin + det.xmax) / 2
    const cy   = (det.ymin + det.ymax) / 2
    const col  = Math.min(Math.floor(cx / cellWpx), cols - 1)
    const row  = Math.min(Math.floor(cy / cellHpx), rows - 1)
    const area = det.crown_area_px ?? (det.xmax - det.xmin) * (det.ymax - det.ymin)
    grid[row][col].count += 1
    grid[row][col].area  += area
  })

  const cellWc = renderWidth  / cols
  const cellHc = renderHeight / rows

  ctx.save()
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = grid[row][col]
      if (cell.count === 0) continue

      const coverFrac = Math.min(cell.area / cellArea, 1.0)
      const x = offsetX + col * cellWc
      const y = offsetY + row * cellHc

      ctx.fillStyle = densityColor(coverFrac, 0.15 + coverFrac * 0.60)
      ctx.fillRect(x, y, cellWc, cellHc)

      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth   = 0.5
      ctx.strokeRect(x, y, cellWc, cellHc)
    }
  }
  ctx.restore()
}

// Legend data and color samplers

/** Sample the inferno colormap at t ∈ [0,1] — used by BiomassLegend. */
export function sampleInferno(t) {
  return infernoColor(t, 1)
}

/** Sample the density colormap at t ∈ [0,1]. */
export function sampleDensity(t) {
  return densityColor(t, 1)
}

export const LAYER_META = {
  boxes: {
    label:    'Detection Boxes',
    sublabel: 'Bounding boxes with confidence score',
  },
  crowns: {
    label:    'Crown Map',
    sublabel: (_, segUsed) => segUsed
      ? 'SAM crown polygons'
      : 'Ellipse footprint (enable SAM for polygons)',
  },
  biomass: {
    label:    'Biomass Map',
    sublabel: (hasBiomass) => hasBiomass
      ? 'Inferno colormap · normalised AGB proxy'
      : 'Crown area proxy (enter GSD for real biomass)',
  },
  density: {
    label:    'Density Grid',
    sublabel: 'Canopy cover % per 20×20 cell',
  },
}
