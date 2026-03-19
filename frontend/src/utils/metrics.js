/**
 * Derive summary metrics from a list of detection objects.
 *
 * Detections may carry the backend-enriched crown_* fields. When present those
 * are used directly; otherwise values are computed from the raw bounding box.
 * This means the metrics here correctly reflect the active display-filter
 * subset, even though the backend's canopy_summary covers all detections.
 *
 * @param {Array<{xmin:number, ymin:number, xmax:number, ymax:number, score:number,
 *   crown_width_px?:number, crown_height_px?:number, crown_diameter_px?:number,
 *   crown_area_px?:number, crown_diameter_m?:number, crown_area_m2?:number,
 *   biomass_estimate_kg?:number, carbon_estimate_kg?:number, co2_estimate_kg?:number
 * }>} detections
 * @param {{width:number, height:number}|null} imageSize
 * @returns {object|null}
 */
export function computeMetrics(detections, imageSize) {
  if (!detections || detections.length === 0) return null

  const count = detections.length

  // Prefer pre-computed backend fields; fall back to raw bbox arithmetic.
  const totalWidth    = detections.reduce((s, d) => s + (d.crown_width_px    ?? (d.xmax - d.xmin)),              0)
  const totalHeight   = detections.reduce((s, d) => s + (d.crown_height_px   ?? (d.ymax - d.ymin)),              0)
  const totalDiam     = detections.reduce((s, d) => s + (d.crown_diameter_px ?? ((d.xmax - d.xmin + d.ymax - d.ymin) / 2)), 0)
  const totalArea     = detections.reduce((s, d) => s + (d.crown_area_px     ?? ((d.xmax - d.xmin) * (d.ymax - d.ymin))),   0)
  const totalScore    = detections.reduce((s, d) => s + d.score,              0)

  const avgWidthPx    = totalWidth  / count
  const avgHeightPx   = totalHeight / count
  const avgDiamPx     = totalDiam   / count
  const avgConfidence = totalScore  / count

  let canopyDensityPct = null
  if (imageSize && imageSize.width > 0 && imageSize.height > 0) {
    canopyDensityPct = (totalArea / (imageSize.width * imageSize.height)) * 100
  }

  // Real-world metrics — only when GSD-enriched fields are present
  const hasRealWorld = detections.some((d) => d.crown_diameter_m != null)
  let avgDiamM = null, totalAreaM2 = null
  if (hasRealWorld) {
    avgDiamM   = detections.reduce((s, d) => s + (d.crown_diameter_m ?? 0), 0) / count
    totalAreaM2 = detections.reduce((s, d) => s + (d.crown_area_m2   ?? 0), 0)
  }

  // Biomass proxies — only when present
  const hasBiomass = detections.some((d) => d.biomass_estimate_kg != null)
  let totalBiomass = null, totalCarbon = null, totalCO2 = null
  if (hasBiomass) {
    totalBiomass = detections.reduce((s, d) => s + (d.biomass_estimate_kg ?? 0), 0)
    totalCarbon  = detections.reduce((s, d) => s + (d.carbon_estimate_kg  ?? 0), 0)
    totalCO2     = detections.reduce((s, d) => s + (d.co2_estimate_kg     ?? 0), 0)
  }

  return {
    count,
    avgWidthPx:      Math.round(avgWidthPx),
    avgHeightPx:     Math.round(avgHeightPx),
    avgDiamPx:       Math.round(avgDiamPx),
    totalAreaPx:     Math.round(totalArea),
    avgConfidence,
    canopyDensityPct,
    // Real-world
    avgDiamM,
    totalAreaM2,
    // Biomass
    totalBiomass,
    totalCarbon,
    totalCO2,
  }
}
