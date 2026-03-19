/**
 * Compute the pixel rect that a contained image occupies inside a box.
 *
 * Equivalent to CSS `object-fit: contain` behaviour: the image is scaled to
 * fit entirely inside the container while preserving its aspect ratio, and
 * centred along both axes.
 *
 * @param {number} containerW  Container width in pixels.
 * @param {number} containerH  Container height in pixels.
 * @param {number} naturalW    Image natural width in pixels.
 * @param {number} naturalH    Image natural height in pixels.
 * @returns {{ renderWidth: number, renderHeight: number, offsetX: number, offsetY: number }}
 */
export function getContainedImageRect(containerW, containerH, naturalW, naturalH) {
  const containerAspect = containerW / containerH
  const imageAspect = naturalW / naturalH

  let renderWidth, renderHeight

  if (imageAspect > containerAspect) {
    // Image is wider relative to container → constrained by width.
    renderWidth = containerW
    renderHeight = containerW / imageAspect
  } else {
    // Image is taller relative to container → constrained by height.
    renderHeight = containerH
    renderWidth = containerH * imageAspect
  }

  const offsetX = (containerW - renderWidth) / 2
  const offsetY = (containerH - renderHeight) / 2

  return { renderWidth, renderHeight, offsetX, offsetY }
}

/**
 * Scale a bounding-box detection from natural image coordinates to canvas
 * display coordinates, accounting for the rendered image offset.
 *
 * @param {{ xmin:number, ymin:number, xmax:number, ymax:number, score:number }} det
 * @param {number} naturalW
 * @param {number} naturalH
 * @param {number} renderWidth
 * @param {number} renderHeight
 * @param {number} offsetX
 * @param {number} offsetY
 * @returns {{ x:number, y:number, w:number, h:number, cx:number, cy:number, score:number }}
 */
export function scaleDetection(det, naturalW, naturalH, renderWidth, renderHeight, offsetX, offsetY) {
  const scaleX = renderWidth / naturalW
  const scaleY = renderHeight / naturalH

  const x = det.xmin * scaleX + offsetX
  const y = det.ymin * scaleY + offsetY
  const w = (det.xmax - det.xmin) * scaleX
  const h = (det.ymax - det.ymin) * scaleY

  return {
    x,
    y,
    w,
    h,
    cx: x + w / 2,
    cy: y + h / 2,
    score: det.score,
    label: det.label ?? 'Tree',
  }
}
