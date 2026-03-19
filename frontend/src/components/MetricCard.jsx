import React from 'react'

/**
 * @param {{
 *   label: string,
 *   value: string|number,
 *   unit?: string,
 *   accent?: boolean,
 *   title?: string
 * }} props
 */
export default function MetricCard({ label, value, unit, accent = false, title }) {
  return (
    <div className={`metric-card ${accent ? 'metric-card--accent' : ''}`} title={title}>
      <span className="metric-card__label">{label}</span>
      <span className="metric-card__value">
        {value}
        {unit && <span className="metric-card__unit">{unit}</span>}
      </span>
    </div>
  )
}
