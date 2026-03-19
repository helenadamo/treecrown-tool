import React from 'react'

const STATUS_CONFIG = {
  idle: { label: 'Ready', dot: 'dot--neutral' },
  loading: { label: 'Running inference…', dot: 'dot--amber' },
  loading_sam: { label: 'Running inference + SAM… (may take 5–20 s)', dot: 'dot--amber' },
  success: { label: null, dot: 'dot--green' },
  empty: { label: 'No crowns detected', dot: 'dot--amber' },
  error: { label: 'Detection failed', dot: 'dot--red' },
}

/**
 * @param {{ status: string, detectionCount: number, runMeta: object|null, error: string|null, useSegmentation?: boolean }} props
 */
export default function StatusBar({ status, detectionCount, runMeta, error, useSegmentation }) {
  const loadingKey = status === 'loading' && useSegmentation ? 'loading_sam' : status
  const config = STATUS_CONFIG[loadingKey] ?? STATUS_CONFIG[status] ?? STATUS_CONFIG.idle

  let statusLabel = config.label
  if (status === 'success') {
    statusLabel = `${detectionCount} crown${detectionCount !== 1 ? 's' : ''} detected`
    if (runMeta?.usedTiling) {
      statusLabel += ` · tiled ${runMeta.patchSize}px`
    }
  }
  if (status === 'error' && error) {
    statusLabel = error
  }

  return (
    <header className="statusbar">
      <div className="statusbar__brand">
        <span className="statusbar__icon" aria-hidden="true">
          {/* Leaf/tree icon as inline SVG */}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 8C8 10 5.9 16.17 3.82 19.5c1.86.96 3.77 1.29 5.64.83C13 19.5 16.5 14 20 12c-2 0-3-1-3-4z"/>
            <path d="M9.5 14.5 3 20"/>
          </svg>
        </span>
        <span className="statusbar__title">TreeCrown<span>.</span></span>
        <span className="statusbar__divider" aria-hidden="true">·</span>
        <span className="statusbar__subtitle">Individual Crown Detection</span>
      </div>

      <div className="statusbar__status">
        <span className={`status-dot ${config.dot}`} aria-hidden="true" />
        <span className="statusbar__status-label">{statusLabel}</span>
      </div>
    </header>
  )
}
