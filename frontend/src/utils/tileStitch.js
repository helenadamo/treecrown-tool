/**
 * tileStitch.js — Stitch satellite map tiles into a single raster image.
 *
 * Fetches tiles from a tile server (ESRI World Imagery) for a given bounds
 * and zoom level, stitches them onto a canvas, and returns a PNG blob.
 */

const TILE_SIZE = 256
const MAX_CANVAS_SIZE = 3500

/** ESRI World Imagery — free satellite basemap, no API key. */
const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

/**
 * Convert lat/lng to tile coordinates.
 * @param {number} lat
 * @param {number} lng
 * @param {number} zoom
 * @returns {{ x: number, y: number }}
 */
function latLngToTile(lat, lng, zoom) {
  const n = Math.pow(2, zoom)
  const x = Math.floor(((lng + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  )
  return { x, y }
}

/**
 * Convert lat/lng to pixel coordinates (Web Mercator, origin top-left).
 * @param {number} lat
 * @param {number} lng
 * @param {number} zoom
 * @returns {{ x: number, y: number }}
 */
function latLngToPixel(lat, lng, zoom) {
  const n = Math.pow(2, zoom)
  const x = ((lng + 180) / 360) * n * TILE_SIZE
  const latRad = (lat * Math.PI) / 180
  const y =
    (1 -
      Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 *
    n *
    TILE_SIZE
  return { x, y }
}

/**
 * Fetch a tile image as blob.
 * @param {string} url
 * @returns {Promise<HTMLImageElement>}
 */
function fetchTile(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load tile: ${url}`))
    img.src = url
  })
}

/**
 * Stitch tiles for the given bounds and zoom into a single PNG blob.
 *
 * @param {object} bounds
 * @param {number} bounds.north
 * @param {number} bounds.south
 * @param {number} bounds.east
 * @param {number} bounds.west
 * @param {number} zoom
 * @returns {Promise<{ blob: Blob, width: number, height: number }>}
 */
export async function stitchTiles(bounds, zoom) {
  const { north, south, east, west } = bounds

  const topLeft = latLngToTile(north, west, zoom)
  const bottomRight = latLngToTile(south, east, zoom)

  const minTileX = Math.min(topLeft.x, bottomRight.x)
  const maxTileX = Math.max(topLeft.x, bottomRight.x)
  const minTileY = Math.min(topLeft.y, bottomRight.y)
  const maxTileY = Math.max(topLeft.y, bottomRight.y)

  const pixelTopLeft = latLngToPixel(north, west, zoom)
  const pixelBottomRight = latLngToPixel(south, east, zoom)

  const pixelWidth = Math.round(pixelBottomRight.x - pixelTopLeft.x)
  const pixelHeight = Math.round(pixelBottomRight.y - pixelTopLeft.y)

  if (pixelWidth > MAX_CANVAS_SIZE || pixelHeight > MAX_CANVAS_SIZE) {
    throw new Error(
      `Capture area too large (${pixelWidth}×${pixelHeight} px). ` +
        `Maximum size is ${MAX_CANVAS_SIZE} px per side. Zoom in or select a smaller area.`
    )
  }

  if (pixelWidth < 1 || pixelHeight < 1) {
    throw new Error('Capture area too small. Zoom out or select a larger area.')
  }

  const canvas = document.createElement('canvas')
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const ctx = canvas.getContext('2d')

  const offsetX = pixelTopLeft.x - minTileX * TILE_SIZE
  const offsetY = pixelTopLeft.y - minTileY * TILE_SIZE

  const tiles = []
  for (let ty = minTileY; ty <= maxTileY; ty++) {
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      const url = TILE_URL.replace('{z}', zoom).replace('{y}', ty).replace('{x}', tx)
      tiles.push({ url, tx, ty })
    }
  }

  const tileImages = await Promise.all(
    tiles.map(async ({ url, tx, ty }) => {
      const img = await fetchTile(url)
      return { img, tx, ty }
    })
  )

  for (const { img, tx, ty } of tileImages) {
    const dx = tx * TILE_SIZE - pixelTopLeft.x
    const dy = ty * TILE_SIZE - pixelTopLeft.y
    ctx.drawImage(img, dx, dy, TILE_SIZE, TILE_SIZE)
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve({ blob, width: pixelWidth, height: pixelHeight })
        } else {
          reject(new Error('Failed to create image blob'))
        }
      },
      'image/png',
      1.0
    )
  })
}

/**
 * Convert a blob to a File for use with the detection pipeline.
 * @param {Blob} blob
 * @param {object} metadata
 * @returns {File}
 */
export function blobToFile(blob, metadata = {}) {
  const file = new File([blob], 'map_capture.png', { type: 'image/png' })
  file._captureMetadata = metadata
  return file
}
