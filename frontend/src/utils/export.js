/**
 * export.js — Download helpers for detection results.
 *
 * Two export formats:
 *   1. GeoJSON  — bounding-box polygons with canopy/biomass properties
 *   2. Crown GeoJSON — SAM crown polygons when available; ellipse fallback
 */

export const DISCLAIMER =
  'Biomass and carbon values are rough crown-based estimates derived from ' +
  'orthomosaic detections. They are not field-validated measurements and ' +
  'should be used only for exploratory analysis.'

function triggerDownload(content, filename, mimeType) {
  const blob   = new Blob([content], { type: mimeType })
  const url    = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href     = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Shared property builder

function detectionProps(det, index) {
  return {
    id:            index,
    label:         det.label ?? 'Tree',
    score:         parseFloat((det.score ?? 0).toFixed(4)),
    // Segmentation source flag
    polygon_source: det.polygon ? 'sam' : 'ellipse_approx',
    // Crown geometry — pixel space
    crown_width_px:    det.crown_width_px    ?? Math.round(det.xmax - det.xmin),
    crown_height_px:   det.crown_height_px   ?? Math.round(det.ymax - det.ymin),
    crown_diameter_px: det.crown_diameter_px ?? null,
    crown_area_px:     det.crown_area_px     ?? null,
    centroid_x: (det.xmin + det.xmax) / 2,
    centroid_y: (det.ymin + det.ymax) / 2,
    // Crown geometry — real-world (when GSD was provided)
    crown_width_m:               det.crown_width_m               ?? null,
    crown_height_m:              det.crown_height_m              ?? null,
    crown_diameter_m:            det.crown_diameter_m            ?? null,
    crown_area_m2:               det.crown_area_m2               ?? null,
    equivalent_crown_diameter_m: det.equivalent_crown_diameter_m ?? null,
    // Biomass proxies
    biomass_estimate_kg: det.biomass_estimate_kg ?? null,
    carbon_estimate_kg:  det.carbon_estimate_kg  ?? null,
    co2_estimate_kg:     det.co2_estimate_kg      ?? null,
  }
}

/**
 * Build a closed GeoJSON polygon ring from a detection.
 * Uses the SAM polygon when available; falls back to a 24-vertex ellipse.
 */
function crownRing(det) {
  if (det.polygon && det.polygon.length >= 3) {
    const ring = det.polygon.map(([x, y]) => [x, y])
    // Ensure ring is closed
    const first = ring[0]
    const last  = ring[ring.length - 1]
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]])
    return ring
  }

  // Ellipse fallback — 24-vertex approximation
  const SEGMENTS = 24
  const cx = (det.xmin + det.xmax) / 2
  const cy = (det.ymin + det.ymax) / 2
  const rx = (det.xmax - det.xmin) / 2
  const ry = (det.ymax - det.ymin) / 2
  const ring = Array.from({ length: SEGMENTS }, (_, i) => {
    const angle = (2 * Math.PI * i) / SEGMENTS
    return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]
  })
  ring.push(ring[0])
  return ring
}

// 1. GeoJSON bounding-box export

/**
 * Download detections as a GeoJSON FeatureCollection (bounding-box polygons).
 *
 * @param {Array}       detections
 * @param {object|null} canopySummary
 * @param {object|null} captureMetadata — map bounds, zoom, center (for map capture source)
 * @param {string}      [filename]
 */
export function downloadGeoJSON(
  detections,
  canopySummary = null,
  captureMetadata = null,
  filename = 'treecrown_detections.geojson'
) {
  const hasBiomass = detections.some((d) => d.biomass_estimate_kg != null)

  const geojson = {
    type: 'FeatureCollection',
    crs: {
      type:       'name',
      properties: { name: 'image-pixel-coordinates' },
    },
    metadata: {
      generated:        new Date().toISOString(),
      coordinate_system: 'image_pixels',
      note:             'Upgrade to georeferenced CRS by applying affine transform from image metadata.',
      ...(hasBiomass && { disclaimer: DISCLAIMER }),
      ...(canopySummary && { canopy_summary: canopySummary }),
      ...(captureMetadata && { capture_metadata: captureMetadata }),
    },
    features: detections.map((det, index) => ({
      type: 'Feature',
      id:   index,
      properties: detectionProps(det, index),
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [det.xmin, det.ymin],
          [det.xmax, det.ymin],
          [det.xmax, det.ymax],
          [det.xmin, det.ymax],
          [det.xmin, det.ymin],
        ]],
      },
    })),
  }

  triggerDownload(JSON.stringify(geojson, null, 2), filename, 'application/geo+json')
}

// 2. Crown GeoJSON — SAM polygons or ellipse fallback

/**
 * Export individual tree crown polygons as GeoJSON.
 *
 * When detections contain a ``polygon`` field from SAM, that polygon is used
 * directly as the GeoJSON geometry.  Otherwise falls back to a smooth 24-vertex
 * ellipse derived from the bounding box.
 *
 * The resulting file can be loaded into QGIS, ArcGIS, or any GIS tool.
 *
 * @param {Array}       detections
 * @param {object|null} canopySummary
 * @param {object|null} captureMetadata — map bounds, zoom, center (for map capture source)
 * @param {string}      [filename]
 */
export function downloadCrownGeoJSON(
  detections,
  canopySummary = null,
  captureMetadata = null,
  filename = 'treecrown_crowns.geojson'
) {
  const hasBiomass  = detections.some((d) => d.biomass_estimate_kg != null)
  const hasSAM      = detections.some((d) => d.polygon != null)

  const features = detections.map((det, index) => ({
    type: 'Feature',
    id:   index,
    properties: detectionProps(det, index),
    geometry: {
      type:        'Polygon',
      coordinates: [crownRing(det)],
    },
  }))

  const geojson = {
    type: 'FeatureCollection',
    crs: {
      type:       'name',
      properties: { name: 'image-pixel-coordinates' },
    },
    metadata: {
      generated:         new Date().toISOString(),
      coordinate_system: 'image_pixels',
      geometry_type:     hasSAM
        ? 'sam_crown_polygon'
        : 'approximate_crown_ellipse_24_vertices',
      note: hasSAM
        ? 'Crown polygons are SAM-segmented boundaries. Trees without a SAM result fall back to ellipse approximation.'
        : 'Crown polygons are ellipse approximations from bounding boxes. Enable SAM segmentation for precise boundaries.',
      ...(hasBiomass && { disclaimer: DISCLAIMER }),
      ...(canopySummary && { canopy_summary: canopySummary }),
      ...(captureMetadata && { capture_metadata: captureMetadata }),
    },
    features,
  }

  triggerDownload(JSON.stringify(geojson, null, 2), filename, 'application/geo+json')
}
