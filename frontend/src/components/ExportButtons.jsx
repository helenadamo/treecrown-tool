import React from 'react'
import { downloadGeoJSON, downloadCrownGeoJSON } from '../utils/export'

const DL_ICON = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/>
    <line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
)

/**
 * @param {{ detections: Array, canopySummary: object|null, captureMetadata: object|null }} props
 */
export default function ExportButtons({ detections, canopySummary, captureMetadata }) {
  if (!detections || detections.length === 0) return null

  return (
    <div className="export-buttons">
      <p className="export-buttons__label">Export Results</p>
      <div className="export-buttons__row">
        <button
          className="btn btn--secondary btn--sm"
          onClick={() => downloadGeoJSON(detections, canopySummary, captureMetadata)}
          title="Download bounding-box polygons as GeoJSON"
        >
          {DL_ICON} GeoJSON
        </button>

        <button
          className="btn btn--secondary btn--sm"
          onClick={() => downloadCrownGeoJSON(detections, canopySummary, captureMetadata)}
          title="Download crown footprint polygons (ellipse approximation) as GeoJSON"
        >
          {DL_ICON} Crown Map
        </button>
      </div>
    </div>
  )
}
