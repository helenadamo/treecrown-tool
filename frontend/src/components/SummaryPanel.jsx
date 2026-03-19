import React from 'react'
import MetricCard from './MetricCard'
import ExportButtons from './ExportButtons'
import { computeMetrics } from '../utils/metrics'

function fmt(n, decimals = 1) {
  if (n == null) return '—'
  return Number(n).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function fmtBig(n) {
  if (n == null) return '—'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + ' t'   // tonnes
  if (n >= 1_000)     return (n / 1_000).toFixed(2) + ' t'
  return fmt(n, 1)
}

/**
 * @param {{
 *   detections: Array|null,
 *   allDetections: Array|null,
 *   imageSize: {width:number, height:number}|null,
 *   runMeta: object|null,
 * }} props
 */
export default function SummaryPanel({ detections, allDetections, imageSize, runMeta }) {
  const metrics    = computeMetrics(detections, imageSize)
  const filteredOut = (allDetections?.length ?? 0) - (detections?.length ?? 0)
  const hasGSD      = !!runMeta?.gsd

  return (
    <section className="panel-section summary-panel">
      <h2 className="panel-section__title">Detection Summary</h2>

      {/* ── Run metadata chips ── */}
      {runMeta && (
        <div className="run-meta">
          {runMeta.multiScale
            ? <span className="run-meta__chip run-meta__chip--active">
                Multi-scale · {Math.max(100, runMeta.patchSize / 2).toFixed(0)}/
                {runMeta.patchSize}/
                {Math.min(1600, runMeta.patchSize * 2)} px
              </span>
            : <span className="run-meta__chip">
                Tiled · {runMeta.patchSize} px
              </span>
          }
          <span className="run-meta__chip">
            ≥{(runMeta.scoreThresh * 100).toFixed(0)}% inference
          </span>
          {hasGSD && (
            <span className="run-meta__chip run-meta__chip--active">
              GSD {runMeta.gsd} m/px
            </span>
          )}
          {runMeta.segmentationUsed ? (
            <span className="run-meta__chip run-meta__chip--active" title="SAM crown polygons used">
              SAM ✓
            </span>
          ) : runMeta.segmentationError === 'not_ready' ? (
            <span className="run-meta__chip run-meta__chip--warn" title="SAM requested but not loaded. Install segment-anything and ensure checkpoint downloads.">
              SAM not ready
            </span>
          ) : runMeta.segmentationError === 'all_failed' ? (
            <span className="run-meta__chip run-meta__chip--warn" title="SAM ran but no polygons extracted. Check backend logs.">
              SAM no polygons
            </span>
          ) : runMeta.segmentationError === 'too_many' ? (
            <span className="run-meta__chip run-meta__chip--warn" title="Too many detections for SAM. Crop image or use smaller area for polygons.">
              SAM skipped (too many)
            </span>
          ) : (
            <span className="run-meta__chip" title="Enable SAM in Inference Settings for crown polygons">
              SAM off
            </span>
          )}
          {runMeta.timingMs && (
            <span className="run-meta__chip run-meta__chip--timing" title="Processing times">
              Detection {fmt(runMeta.timingMs.detection_ms / 1000, 1)} s
              {runMeta.timingMs.segmentation_ms > 0 && (
                <> · SAM {fmt(runMeta.timingMs.segmentation_ms / 1000, 1)} s</>
              )}
              {' · '}Total {fmt(runMeta.timingMs.total_ms / 1000, 1)} s
            </span>
          )}
        </div>
      )}

      {runMeta?.debugSam && (
        <div className="debug-sam-panel" role="status">
          <strong>Debug SAM</strong>
          <ul className="debug-sam-list">
            <li>Mask non-empty: {String(runMeta.debugSam.mask_non_empty)}</li>
            <li>Polygon vertices: {runMeta.debugSam.polygon_vertices ?? 0}</li>
            <li>Ellipse fallback: {String(runMeta.debugSam.used_ellipse_fallback)}</li>
            {runMeta.debugSam.mask_path && (
              <li>Raw mask: <code>{runMeta.debugSam.mask_path}</code></li>
            )}
            {runMeta.debugSam.cleaned_mask_path && (
              <li>Cleaned mask: <code>{runMeta.debugSam.cleaned_mask_path}</code></li>
            )}
            {runMeta.debugSam.overlay_path && (
              <li>Overlay (cleaned + polygon): <code>{runMeta.debugSam.overlay_path}</code></li>
            )}
          </ul>
        </div>
      )}

      {filteredOut > 0 && (
        <p className="filter-notice">
          {filteredOut} detection{filteredOut !== 1 ? 's' : ''} hidden by display filter
        </p>
      )}

      {metrics ? (
        <>
          {/* ── Crown counts & confidence ── */}
          <div className="metrics-grid">
            <MetricCard
              label="Shown Crowns"
              value={metrics.count.toLocaleString()}
              accent
              title="Tree crowns passing the current display filter"
            />
            <MetricCard
              label="Avg Confidence"
              value={(metrics.avgConfidence * 100).toFixed(1)}
              unit="%"
              title="Mean detection confidence score"
            />
          </div>

          {/* ── Crown geometry — pixel space ── */}
          <p className="summary-section-label">Crown Geometry</p>
          <div className="metrics-grid">
            <MetricCard
              label="Avg Diameter"
              value={metrics.avgDiamPx}
              unit=" px"
              title="Average of (width + height) / 2 per crown"
            />
            <MetricCard
              label="Avg Width"
              value={metrics.avgWidthPx}
              unit=" px"
              title="Mean bounding-box width"
            />
            <MetricCard
              label="Avg Height"
              value={metrics.avgHeightPx}
              unit=" px"
              title="Mean bounding-box height"
            />
            {metrics.canopyDensityPct !== null && (
              <MetricCard
                label="Canopy Cover"
                value={metrics.canopyDensityPct.toFixed(1)}
                unit="%"
                title="Total crown bbox area ÷ image area × 100"
              />
            )}
          </div>

          {/* ── Real-world dimensions (only when GSD set) ── */}
          {hasGSD && metrics.avgDiamM != null && (
            <>
              <p className="summary-section-label">Real-World Scale</p>
              <div className="metrics-grid">
                <MetricCard
                  label="Avg Crown Ø"
                  value={fmt(metrics.avgDiamM, 2)}
                  unit=" m"
                  title="Average crown diameter in metres"
                />
                <MetricCard
                  label="Total Canopy"
                  value={fmt(metrics.totalAreaM2, 0)}
                  unit=" m²"
                  title="Sum of all crown footprint areas"
                />
              </div>
            </>
          )}

          {/* ── Biomass / carbon proxies (only when GSD set) ── */}
          {hasGSD && metrics.totalBiomass != null && (
            <>
              <p className="summary-section-label">
                Biomass Proxies
                <span className="approx-badge">approximate</span>
              </p>
              <div className="metrics-grid">
                <MetricCard
                  label="Est. Biomass"
                  value={fmtBig(metrics.totalBiomass)}
                  unit={metrics.totalBiomass >= 1000 ? '' : ' kg'}
                  title="Σ 0.25 × crown_diameter_m^2.5 — rough proxy only"
                />
                <MetricCard
                  label="Est. Carbon"
                  value={fmtBig(metrics.totalCarbon)}
                  unit={metrics.totalCarbon >= 1000 ? '' : ' kg'}
                  title="biomass × 0.47 — rough proxy only"
                />
                <MetricCard
                  label="Est. CO₂ eq."
                  value={fmtBig(metrics.totalCO2)}
                  unit={metrics.totalCO2 >= 1000 ? '' : ' kg'}
                  accent
                  title="carbon × 3.67 — rough proxy only"
                />
              </div>
              <p className="approx-notice">
                Biomass and carbon values are rough crown-based estimates derived
                from orthomosaic detections. They are not field-validated
                measurements and should be used only for exploratory analysis.
              </p>
            </>
          )}

          <ExportButtons detections={detections} canopySummary={runMeta?.canopySummary ?? null} captureMetadata={runMeta?.captureMetadata ?? null} />
        </>
      ) : (
        <p className="summary-empty">No detections to summarise.</p>
      )}
    </section>
  )
}
