import React from 'react'
import { LAYER_META } from '../utils/vizLayers'

const LAYERS = ['boxes', 'crowns', 'biomass', 'density']

const ICONS = {
  boxes: (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="12" height="12" rx="1.5"/>
      <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/>
    </svg>
  ),
  crowns: (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
      <ellipse cx="8" cy="8" rx="5.5" ry="4.5"/>
      <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/>
    </svg>
  ),
  biomass: (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <defs>
        <linearGradient id="agb" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%"   stopColor="#6B21A8"/>
          <stop offset="50%"  stopColor="#EA580C"/>
          <stop offset="100%" stopColor="#FACC15"/>
        </linearGradient>
      </defs>
      <ellipse cx="8" cy="8" rx="5.5" ry="4.5" fill="url(#agb)" opacity="0.9"/>
    </svg>
  ),
  density: (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="2" y="2" width="5" height="5" fill="rgba(170,255,69,0.3)"/>
      <rect x="9" y="2" width="5" height="5" fill="rgba(170,255,69,0.65)"/>
      <rect x="2" y="9" width="5" height="5" fill="rgba(170,255,69,0.55)"/>
      <rect x="9" y="9" width="5" height="5" fill="rgba(170,255,69,0.9)"/>
    </svg>
  ),
}

/**
 * Floating layer-selector toolbar overlaid on the ImageViewer.
 *
 * @param {{
 *   vizLayer: string,
 *   onChangeLayer: (layer: string) => void,
 *   hasDetections: boolean,
 *   hasBiomass: boolean,
 * }} props
 */
export default function VizLayerSelector({ vizLayer, onChangeLayer, hasDetections, hasBiomass, segmentationUsed }) {
  if (!hasDetections) return null

  return (
    <div className="viz-layer-selector" role="group" aria-label="Visualization layer">
      {LAYERS.map((id) => {
        const meta    = LAYER_META[id]
        const isActive = vizLayer === id
        const sublabel = typeof meta.sublabel === 'function'
          ? meta.sublabel(hasBiomass, segmentationUsed)
          : meta.sublabel

        return (
          <button
            key={id}
            className={`viz-layer-btn ${isActive ? 'viz-layer-btn--active' : ''}`}
            onClick={() => onChangeLayer(id)}
            title={sublabel}
            aria-pressed={isActive}
          >
            <span className="viz-layer-btn__icon" aria-hidden="true">{ICONS[id]}</span>
            <span className="viz-layer-btn__label">{meta.label}</span>
          </button>
        )
      })}
    </div>
  )
}
