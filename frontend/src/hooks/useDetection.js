import { useState, useCallback, useEffect, useRef } from 'react'

const API_BASE = '/api'

/**
 * @typedef {'idle'|'loading'|'success'|'empty'|'error'} DetectionStatus
 *
 * @typedef {{
 *   scoreThresh: number,
 *   patchSize: number,
 *   patchOverlap: number,
 *   iouThreshold: number,
 *   multiScale: boolean,
 *   gsd: string,
 *   useSegmentation: boolean,
 * }} DetectionSettings
 */

export const DEFAULT_SETTINGS = {
  scoreThresh: 0.08,
  patchSize: 400,
  patchOverlap: 0.5,
  iouThreshold: 0.10,
  multiScale: true,
  gsd: '',
  useSegmentation: false,
  debugSam: false,
  debugDetectionIndex: 0,
}

/** Preset for drone orthomosaics (50–150 m altitude, RGB). */
export const DRONE_PRESET = {
  scoreThresh: 0.08,
  patchSize: 400,
  patchOverlap: 0.55,
  iouThreshold: 0.10,
  multiScale: true,
  useSegmentation: true,
}

export function useDetection() {
  const [imageFile, setImageFile] = useState(null)
  const [imageUrl, setImageUrl] = useState(null)
  const [imageSize, setImageSize] = useState(null)
  const [detections, setDetections] = useState(null)
  /** @type {[DetectionStatus, Function]} */
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [displayThresh, setDisplayThresh] = useState(0.1)
  const [runMeta, setRunMeta] = useState(null)
  const [captureMetadata, setCaptureMetadata] = useState(null)

  const prevUrlRef = useRef(null)

  useEffect(() => {
    const urlToRevoke = prevUrlRef.current
    prevUrlRef.current = imageUrl
    return () => {
      if (urlToRevoke && urlToRevoke !== imageUrl) {
        URL.revokeObjectURL(urlToRevoke)
      }
    }
  }, [imageUrl])

  const loadImage = useCallback((file) => {
    const url = URL.createObjectURL(file)
    setImageFile(file)
    setImageUrl(url)
    setDetections(null)
    setStatus('idle')
    setError(null)
    setImageSize(null)
    setRunMeta(null)
    setCaptureMetadata(file._captureMetadata ?? null)

    // TIFF files cannot be decoded by most browsers. Attempt to load as Image;
    // if it fails we still have the URL for upload but show a placeholder preview.
    const img = new Image()
    img.onload = () => setImageSize({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => {
      // TIFF — dimensions not known until backend responds.
      setImageSize(null)
    }
    img.src = url
  }, [])

  const runDetection = useCallback(async () => {
    if (!imageFile) return

    setStatus('loading')
    setError(null)
    setDetections(null)
    setRunMeta(null)

    const formData = new FormData()
    formData.append('file', imageFile)
    formData.append('score_thresh', settings.scoreThresh.toString())
    formData.append('patch_size', settings.patchSize.toString())
    formData.append('patch_overlap', settings.patchOverlap.toString())
    formData.append('iou_threshold', settings.iouThreshold.toString())
    formData.append('multi_scale', settings.multiScale ? 'true' : 'false')
    const gsdNum = parseFloat(settings.gsd)
    if (settings.gsd !== '' && !isNaN(gsdNum) && gsdNum > 0) {
      formData.append('gsd_m_per_px', gsdNum.toString())
    }
    formData.append('use_segmentation', settings.useSegmentation ? 'true' : 'false')
    if (settings.debugSam) {
      formData.append('debug_sam', 'true')
      formData.append('debug_detection_index', String(settings.debugDetectionIndex))
      console.log('[DEBUG SAM] Enviando: index=', settings.debugDetectionIndex)
    }

    try {
      const response = await fetch(`${API_BASE}/predict`, {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        let detail = `Server error (${response.status})`
        try {
          const body = await response.json()
          if (body.detail) detail = body.detail
        } catch (_) { /* ignore */ }
        throw new Error(detail)
      }

      const data = await response.json()

      if (data.image_width && data.image_height) {
        setImageSize({ width: data.image_width, height: data.image_height })
      }

      setDetections(data.detections ?? [])
      setRunMeta({
        patchSize: data.patch_size,
        scoreThresh: data.score_thresh,
        model: data.model,
        multiScale: settings.multiScale,
        gsd: data.gsd_m_per_px ?? null,
        canopySummary: data.canopy_summary ?? null,
        segmentationUsed: data.segmentation_used ?? false,
        segmentationError: data.segmentation_error ?? null,
        debugSam: data.debug_sam ?? null,
        timingMs: data.timing_ms ?? null,
        captureMetadata: captureMetadata ?? null,
      })
      if (data.debug_sam) {
        console.log('[DEBUG SAM]', data.debug_sam)
      }
      setDisplayThresh(data.score_thresh)
      setStatus(data.detections?.length > 0 ? 'success' : 'empty')
    } catch (err) {
      const message =
        err instanceof TypeError
          ? 'Cannot reach the backend. Is the server running on port 8000?'
          : err.message || 'An unexpected error occurred.'
      setError(message)
      setStatus('error')
    }
  }, [imageFile, settings, captureMetadata])

  const updateSetting = useCallback((key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
  }, [])

  const reset = useCallback(() => {
    setImageFile(null)
    setImageUrl(null)
    setImageSize(null)
    setDetections(null)
    setStatus('idle')
    setError(null)
    setRunMeta(null)
    setCaptureMetadata(null)
  }, [])

  const filteredDetections = detections
    ? detections.filter((d) => d.score >= displayThresh)
    : null

  return {
    imageFile,
    imageUrl,
    imageSize,
    detections: filteredDetections,
    allDetections: detections,
    status,
    error,
    settings,
    displayThresh,
    runMeta,
    captureMetadata,
    loadImage,
    runDetection,
    updateSetting,
    setDisplayThresh,
    reset,
  }
}
