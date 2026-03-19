import React, { useState } from 'react'
import { DEFAULT_SETTINGS, DRONE_PRESET } from '../hooks/useDetection'

/**
 * @param {{
 *   settings: import('../hooks/useDetection').DetectionSettings,
 *   displayThresh: number,
 *   imageSize: {width:number, height:number}|null,
 *   hasResults: boolean,
 *   onChangeSetting: (key: string, value: any) => void,
 *   onChangeDisplayThresh: (v: number) => void,
 * }} props
 */
export default function DetectionSettings({
  settings,
  displayThresh,
  imageSize,
  hasResults,
  onChangeSetting,
  onChangeDisplayThresh,
}) {
  const [expanded, setExpanded] = useState(false)

  const isDirty =
    settings.scoreThresh !== DEFAULT_SETTINGS.scoreThresh ||
    settings.patchSize !== DEFAULT_SETTINGS.patchSize ||
    settings.patchOverlap !== DEFAULT_SETTINGS.patchOverlap ||
    settings.iouThreshold !== DEFAULT_SETTINGS.iouThreshold ||
    settings.multiScale !== DEFAULT_SETTINGS.multiScale ||
    settings.useSegmentation !== DEFAULT_SETTINGS.useSegmentation ||
    settings.debugSam !== DEFAULT_SETTINGS.debugSam

  const patchHint = imageSize
    ? Math.min(imageSize.width, imageSize.height) > 1200
      ? 'Large image — 400 px is the NEON training anchor; 200+400+800 multi-scale covers all crown sizes.'
      : Math.min(imageSize.width, imageSize.height) < 300
      ? 'Small image — try 100–200 px patches.'
      : null
    : null

  return (
    <section className="panel-section settings-panel">
      <button
        className="settings-toggle"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className="settings-toggle__label">
          Inference Settings
          {isDirty && <span className="settings-badge">custom</span>}
        </span>
        <span className={`settings-toggle__arrow ${expanded ? 'settings-toggle__arrow--open' : ''}`} aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </span>
      </button>

      {expanded && (
        <div className="settings-body">

          {/* ── SAM crown segmentation — prominent, must be ON before Run ── */}
          <div className="setting-row setting-row--toggle setting-row--highlight">
            <div className="setting-row__header setting-row__header--full">
              <label className="setting-label" htmlFor="use-segmentation">
                SAM crown segmentation
                <span className="settings-badge settings-badge--accent">polygons</span>
              </label>
              <button
                id="use-segmentation"
                role="switch"
                aria-checked={settings.useSegmentation}
                className={`toggle-switch ${settings.useSegmentation ? 'toggle-switch--on' : ''}`}
                onClick={() => onChangeSetting('useSegmentation', !settings.useSegmentation)}
              >
                <span className="toggle-switch__thumb" />
              </button>
            </div>
            <p className="setting-hint">
              Crown polygons via Meta Segment Anything (SAM ViT-B). First run downloads ~375 MB. Adds 5–20 s per image.
              Turn off for faster ellipses-only output.
            </p>
          </div>

          {/* ── Multi-scale toggle ── */}
          <div className="setting-row setting-row--toggle">
            <div className="setting-row__header setting-row__header--full">
              <label className="setting-label" htmlFor="multi-scale">
                Multi-scale inference
                <span className="settings-badge settings-badge--green">recommended</span>
              </label>
              <button
                id="multi-scale"
                role="switch"
                aria-checked={settings.multiScale}
                className={`toggle-switch ${settings.multiScale ? 'toggle-switch--on' : ''}`}
                onClick={() => onChangeSetting('multiScale', !settings.multiScale)}
              >
                <span className="toggle-switch__thumb" />
              </button>
            </div>
            <p className="setting-hint">
              When <strong>on</strong>, inference runs at <em>patch/2</em>, <em>patch</em>, and{' '}
              <em>patch×2</em> simultaneously. Results are merged with global NMS.
              This catches crowns at every scale — especially important when your imagery
              doesn't match the NEON training scale (~10 cm/px at 400 m altitude).
              <br />
              <strong>Off</strong> is faster but may miss many crowns.
            </p>
          </div>

          {/* ── Score threshold ── */}
          <div className="setting-row">
            <div className="setting-row__header">
              <label className="setting-label" htmlFor="score-thresh">
                Confidence threshold
              </label>
              <span className="setting-value">{(settings.scoreThresh * 100).toFixed(0)}%</span>
            </div>
            <input
              id="score-thresh"
              type="range" min="0.01" max="0.60" step="0.01"
              value={settings.scoreThresh}
              onChange={(e) => onChangeSetting('scoreThresh', parseFloat(e.target.value))}
              className="slider"
            />
            <p className="setting-hint">
              <em>10%</em> works well for drone imagery. Raise to 0.25–0.40 to reduce
              false positives on very-high-quality nadir imagery.
              Requires re-running inference.
            </p>
          </div>

          {/* ── Patch size ── */}
          <div className="setting-row">
            <div className="setting-row__header">
              <label className="setting-label" htmlFor="patch-size">
                Base patch size
              </label>
              <span className="setting-value">{settings.patchSize} px</span>
            </div>
            <input
              id="patch-size"
              type="range" min="150" max="1200" step="50"
              value={settings.patchSize}
              onChange={(e) => onChangeSetting('patchSize', parseInt(e.target.value, 10))}
              className="slider"
            />
            {patchHint && <p className="setting-hint setting-hint--accent">{patchHint}</p>}
            <p className="setting-hint">
              The anchor scale. With multi-scale on, the actual scales used are
              [{Math.max(100, settings.patchSize / 2).toFixed(0)},{' '}
              {settings.patchSize},{' '}
              {Math.min(1600, settings.patchSize * 2)} px].
              Increase if crowns look large (&gt;80 px); decrease if crowns are tiny (&lt;15 px).
            </p>
          </div>

          {/* ── Patch overlap ── */}
          <div className="setting-row">
            <div className="setting-row__header">
              <label className="setting-label" htmlFor="patch-overlap">
                Tile overlap
              </label>
              <span className="setting-value">{(settings.patchOverlap * 100).toFixed(0)}%</span>
            </div>
            <input
              id="patch-overlap"
              type="range" min="0.05" max="0.75" step="0.05"
              value={settings.patchOverlap}
              onChange={(e) => onChangeSetting('patchOverlap', parseFloat(e.target.value))}
              className="slider"
            />
            <p className="setting-hint">
              <em>50%</em> means every point in the image is covered by 4 tiles.
              Higher overlap = better coverage at boundary regions, at the cost of
              longer inference time.
            </p>
          </div>

          {/* ── NMS IoU ── */}
          <div className="setting-row">
            <div className="setting-row__header">
              <label className="setting-label" htmlFor="iou-thresh">
                Cross-tile NMS IoU
              </label>
              <span className="setting-value">{settings.iouThreshold.toFixed(2)}</span>
            </div>
            <input
              id="iou-thresh"
              type="range" min="0.05" max="0.50" step="0.05"
              value={settings.iouThreshold}
              onChange={(e) => onChangeSetting('iouThreshold', parseFloat(e.target.value))}
              className="slider"
            />
            <p className="setting-hint">
              Suppresses duplicate boxes when merging tile and scale outputs.
              Lower = more aggressive merging. 0.15 is recommended for dense canopy.
            </p>
          </div>

          {/* ── GSD / real-world scale ── */}
          <div className="setting-row">
            <div className="setting-row__header">
              <label className="setting-label" htmlFor="gsd-input">
                Pixel size (GSD)
                <span className="settings-badge settings-badge--green">optional</span>
              </label>
              {settings.gsd !== '' && !isNaN(parseFloat(settings.gsd)) && parseFloat(settings.gsd) > 0 && (
                <span className="setting-value">{parseFloat(settings.gsd).toFixed(4)} m/px</span>
              )}
            </div>
            <input
              id="gsd-input"
              type="number"
              min="0.001"
              max="10"
              step="0.001"
              placeholder="e.g. 0.05"
              value={settings.gsd}
              onChange={(e) => onChangeSetting('gsd', e.target.value)}
              className="gsd-input"
            />
            <p className="setting-hint">
              Ground sampling distance in <em>metres per pixel</em>. When set, real-world crown
              dimensions and rough biomass / carbon / CO₂ proxy estimates appear in the summary.
              Leave blank for pixel-only results.
            </p>
          </div>

          {/* ── Debug SAM (single detection) ── */}
          <div className="setting-row setting-row--toggle">
            <div className="setting-row__header setting-row__header--full">
              <label className="setting-label" htmlFor="debug-sam">
                Debug SAM
                <span className="settings-badge">single detection</span>
              </label>
              <button
                id="debug-sam"
                role="switch"
                aria-checked={settings.debugSam}
                className={`toggle-switch ${settings.debugSam ? 'toggle-switch--on' : ''}`}
                onClick={() => onChangeSetting('debugSam', !settings.debugSam)}
              >
                <span className="toggle-switch__thumb" />
              </button>
            </div>
            {settings.debugSam && (
              <div className="setting-row" style={{ marginTop: 8 }}>
                <label className="setting-label" htmlFor="debug-index">Detection index</label>
                <input
                  id="debug-index"
                  type="number"
                  min="0"
                  value={settings.debugDetectionIndex}
                  onChange={(e) => onChangeSetting('debugDetectionIndex', Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="gsd-input"
                  style={{ width: 80 }}
                />
              </div>
            )}
            <p className="setting-hint">
              Runs SAM on one detection only. Saves mask + overlay to <code>backend/debug_output/</code>. Check backend logs and Summary for debug info.
            </p>
          </div>

          <div className="preset-buttons">
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => {
                Object.entries(DRONE_PRESET).forEach(([k, v]) => onChangeSetting(k, v))
              }}
              title="Optimized for drone RGB orthomosaics"
            >
              Drone preset
            </button>
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => {
                Object.entries(DEFAULT_SETTINGS).forEach(([k, v]) => onChangeSetting(k, v))
              }}
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* ── Live display filter — always visible after results ── */}
      {hasResults && (
        <div className="display-thresh-row">
          <div className="setting-row__header">
            <label className="setting-label" htmlFor="display-thresh">
              Display filter
            </label>
            <span className="setting-value">{(displayThresh * 100).toFixed(0)}%</span>
          </div>
          <input
            id="display-thresh"
            type="range" min="0.01" max="0.60" step="0.01"
            value={displayThresh}
            onChange={(e) => onChangeDisplayThresh(parseFloat(e.target.value))}
            className="slider slider--accent"
          />
          <p className="setting-hint">
            Instantly hides detections below this score — no re-inference needed.
          </p>
        </div>
      )}
    </section>
  )
}
