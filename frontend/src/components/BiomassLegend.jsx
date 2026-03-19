import React, { useMemo } from 'react'
import { sampleInferno } from '../utils/vizLayers'

const DISCLAIMER =
  'Biomass and carbon values are rough crown-based estimates derived from ' +
  'orthomosaic detections. They are not field-validated measurements and ' +
  'should be used only for exploratory analysis.'

/**
 * Floating biomass legend shown when the Biomass Map layer is active.
 *
 * Renders an inferno gradient bar with min / mid / max value ticks.
 * When GSD is not set, shows crown area (px²) as the proxy value.
 *
 * @param {{
 *   detections: Array,
 *   hasBiomass: boolean,
 * }} props
 */
export default function BiomassLegend({ detections, hasBiomass }) {
  const { minVal, midVal, maxVal, unit } = useMemo(() => {
    if (!detections?.length) return { minVal: 0, midVal: 0, maxVal: 0, unit: 'px²' }

    const values = hasBiomass
      ? detections.map((d) => d.biomass_estimate_kg ?? 0)
      : detections.map((d) => d.crown_area_px ?? 0)

    const lo  = Math.min(...values)
    const hi  = Math.max(...values)
    const mid = (lo + hi) / 2

    // Format: if values are ≥ 1 000 use "t" (tonnes), else "kg"
    const u = (hasBiomass && hi >= 1000) ? 't' : hasBiomass ? 'kg' : 'px²'
    const scale = (hasBiomass && hi >= 1000) ? 0.001 : 1

    return {
      minVal: lo  * scale,
      midVal: mid * scale,
      maxVal: hi  * scale,
      unit:   u,
    }
  }, [detections, hasBiomass])

  // Build the CSS gradient string from 9 sampled inferno stops.
  const gradientCSS = useMemo(() => {
    const stops = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8
      return `${sampleInferno(t)} ${(t * 100).toFixed(0)}%`
    }).join(', ')
    return `linear-gradient(to right, ${stops})`
  }, [])

  function fmtNum(n) {
    if (n == null || isNaN(n)) return '—'
    if (Math.abs(n) >= 100) return Math.round(n).toLocaleString()
    if (Math.abs(n) >= 10)  return n.toFixed(1)
    return n.toFixed(2)
  }

  return (
    <div className="biomass-legend" role="img" aria-label="Biomass color legend">
      <p className="biomass-legend__title">
        {hasBiomass ? 'Est. AGB (kg/tree)' : 'Crown area (px²)'}
      </p>

      {/* Gradient bar */}
      <div
        className="biomass-legend__bar"
        style={{ background: gradientCSS }}
        aria-hidden="true"
      />

      {/* Tick labels */}
      <div className="biomass-legend__ticks">
        <span>{fmtNum(minVal)}</span>
        <span>{fmtNum(midVal)}</span>
        <span>{fmtNum(maxVal)} {unit}</span>
      </div>

      {/* Low / high labels */}
      <div className="biomass-legend__scale">
        <span>Low</span>
        <span>High</span>
      </div>

      {hasBiomass && (
        <p className="biomass-legend__disclaimer">{DISCLAIMER}</p>
      )}
    </div>
  )
}
