import React, { useRef, useState, useCallback } from 'react'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/tiff', 'image/geotiff']
const ACCEPTED_DISPLAY = 'JPEG · PNG · GeoTIFF'
// Some OS/browsers report TIFF with a generic type.
const TIFF_EXTENSIONS = ['.tif', '.tiff']
const isTiff = (file) =>
  file.type.includes('tiff') ||
  TIFF_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))

/**
 * @param {{
 *   imageFile: File|null,
 *   imageUrl: string|null,
 *   status: string,
 *   onFileSelect: (file: File) => void,
 *   onRun: () => void,
 *   onReset: () => void,
 *   error: string|null
 * }} props
 */
export default function UploadPanel({
  imageFile,
  imageUrl,
  status,
  onFileSelect,
  onRun,
  onReset,
  error,
}) {
  const inputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [fileError, setFileError] = useState(null)

  const handleFile = useCallback(
    (file) => {
      setFileError(null)
      const accepted =
        ACCEPTED_TYPES.includes(file.type) || isTiff(file)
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
    // Reset input so the same file can be re-selected after a reset.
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

  const handleDragOver = (e) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => setIsDragging(false)

  const isLoading = status === 'loading'
  const hasImage = !!imageUrl
  const hasRun = status === 'success' || status === 'empty' || status === 'error'

  return (
    <section className="panel-section upload-panel">
      <h2 className="panel-section__title">Imagery</h2>

      {!hasImage ? (
        <div
          className={`upload-zone ${isDragging ? 'upload-zone--dragging' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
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
        <div className="image-preview">
          <img
            src={imageUrl}
            alt="Uploaded orthomosaic preview"
            className="image-preview__thumb"
          />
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
            onClick={() => { onReset(); inputRef.current?.click() }}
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

      {fileError && (
        <p className="upload-error" role="alert">{fileError}</p>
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
