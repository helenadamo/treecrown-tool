import React from 'react'

/**
 * Placeholder rendered in the viewer area before an image is loaded.
 */
export default function EmptyState() {
  return (
    <div className="empty-state">
      <div className="empty-state__graphic" aria-hidden="true">
        <svg width="96" height="96" viewBox="0 0 96 96" fill="none">
          {/* Outer dashed ring */}
          <circle cx="48" cy="48" r="44" stroke="var(--border)" strokeWidth="1.5" strokeDasharray="5 4" />
          {/* Tree crown blobs */}
          <circle cx="48" cy="32" r="13" fill="var(--surface-elevated)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="32" cy="56" r="11" fill="var(--surface-elevated)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="64" cy="56" r="11" fill="var(--surface-elevated)" stroke="var(--border)" strokeWidth="1.5" />
          {/* Crown centroid dots */}
          <circle cx="48" cy="32" r="2.5" fill="var(--accent)" opacity="0.6"/>
          <circle cx="32" cy="56" r="2.5" fill="var(--accent)" opacity="0.6"/>
          <circle cx="64" cy="56" r="2.5" fill="var(--accent)" opacity="0.6"/>
          {/* Bounding-box hints */}
          <rect x="36" y="20" width="24" height="24" rx="3" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 2" opacity="0.35"/>
          <rect x="22" y="46" width="20" height="20" rx="3" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 2" opacity="0.35"/>
          <rect x="54" y="46" width="20" height="20" rx="3" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 2" opacity="0.35"/>
        </svg>
      </div>
      <h3 className="empty-state__heading">Drop your orthomosaic here.</h3>
      <p className="empty-state__body">
        Upload an aerial photograph or orthomosaic to detect individual
        tree crowns using deep learning. Supports JPEG, PNG, and GeoTIFF.
      </p>
      <p className="empty-state__hint">
        Best on nadir RGB imagery · 10–40 cm / px GSD
      </p>
    </div>
  )
}
