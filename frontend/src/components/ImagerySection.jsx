import React, { useRef, useState, useCallback } from 'react'
import { MapCaptureControls } from './MapCapture'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/tiff', 'image/geotiff']
const ACCEPTED_DISPLAY = 'JPEG · PNG · GeoTIFF'
const TIFF_EXTENSIONS = ['.tif', '.tiff']
const isTiff = (file) =>
  file.type.includes('tiff') ||
  TIFF_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))

/**
 * ImagerySection — Upload Image or Map Capture, shared preview + Run Detection.
 */
export default function ImagerySection({
  imageFile,
  imageUrl,
  status,
  onFileSelect,
  onRun,
  onReset,
  error,
  inputMode,
  setInputMode,
  mapError,
  setMapError,
  mapCapture,
}) {
  const inputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [fileError, setFileError] = useState(null)

  const hasImage = !!imageUrl
  const isLoading = status === 'loading'
  const hasRun = status === 'success' || status === 'empty' || status === 'error'

  const handleFile = useCallback(
    (file) => {
      setFileError(null)
      const accepted = ACCEPTED_TYPES.includes(file.type) || isTiff(file)
      if (!accepted) {
        setFileError(`Unsupported format. Please upload ${ACCEPTED_DISPLAY}.`)
        return
      }
      onFileSelect(file)
    },
    [onFileSelect]
  )

  const handleInputChange = (e) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
    e.target.value = ''
  }

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault()
      setIsDragging(false)
      const file = e.dataTransfer.files?.[0]
      if (file) handleFile(file)
    },
    [handleFile]
  )

  const displayError = error || fileError || mapError

  return (
    <section className="panel-section upload-panel">
      <h2 className="panel-section__title">Imagery</h2>

      <div className="imagery-mode-toggle">
        <div className="segmented-control segmented-control--imagery">
          <button
            type="button"
            className={`segmented-control__btn ${inputMode === 'upload' ? 'segmented-control__btn--active' : ''}`}
            onClick={() => { setInputMode('upload'); setMapError?.(null) }}
          >
            Upload Image
          </button>
          <button
            type="button"
            className={`segmented-control__btn ${inputMode === 'map' ? 'segmented-control__btn--active' : ''}`}
            onClick={() => setInputMode('map')}
          >
            Map Capture
          </button>
        </div>
      </div>

      {!hasImage ? (
        inputMode === 'upload' ? (
          <div
            className={`upload-zone ${isDragging ? 'upload-zone--dragging' : ''}`}
            onClick={() => inputRef.current?.click()}
            onDrop={handleDrop}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={() => setIsDragging(false)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
            aria-label="Upload orthomosaic image"
          >
            <div className="upload-zone__icon" aria-hidden="true">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            </div>
            <p className="upload-zone__primary">Drop image here</p>
            <p className="upload-zone__secondary">or click to browse</p>
            <p className="upload-zone__formats">{ACCEPTED_DISPLAY} · up to 50 MB</p>
          </div>
        ) : (
          <MapCaptureControls
            bounds={mapCapture?.bounds}
            isDrawing={mapCapture?.isDrawing}
            isCapturing={mapCapture?.isCapturing}
            onDrawToggle={mapCapture?.toggleDrawing}
            onCapture={mapCapture?.handleCapture}
            onClear={mapCapture?.handleClear}
          />
        )
      ) : (
        <div className="image-preview">
          <img src={imageUrl} alt="Orthomosaic preview" className="image-preview__thumb" />
          <div className="image-preview__meta">
            <span className="image-preview__name" title={imageFile?.name}>
              {imageFile?.name}
            </span>
            <span className="image-preview__size">
              {imageFile ? `${(imageFile.size / 1024 / 1024).toFixed(1)} MB` : ''}
            </span>
          </div>
          <button
            className="image-preview__change"
            onClick={() => { onReset(); if (inputMode === 'upload') setTimeout(() => inputRef.current?.click(), 0) }}
            aria-label="Change image"
          >
            Change
          </button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/tiff,image/geotiff,.tif,.tiff"
        className="sr-only"
        onChange={handleInputChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      {displayError && (
        <p className="upload-error" role="alert">{displayError}</p>
      )}

      <div className="upload-actions">
        <button
          className="btn btn--primary btn--full"
          onClick={onRun}
          disabled={!hasImage || isLoading}
          aria-busy={isLoading}
        >
          {isLoading ? (
            <>
              <span className="spinner" aria-hidden="true" />
              Detecting crowns…
            </>
          ) : (
            'Run Detection'
          )}
        </button>

        {hasRun && (
          <button
            className="btn btn--ghost btn--full"
            onClick={onReset}
            disabled={isLoading}
          >
            New Image
          </button>
        )}
      </div>
    </section>
  )
}
