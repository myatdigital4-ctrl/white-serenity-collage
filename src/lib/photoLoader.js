/**
 * High-speed Studio Photo Preview & On-Demand Full-Res Loader.
 *
 * Strategy (Capture One / Lightroom style):
 * 1. Folder browsing uses lightweight ~280-320px preview thumbnails (instant, <15KB each).
 * 2. Face-Safe focal point analysis runs directly on the tiny preview canvas (<1ms).
 * 3. Full-resolution original photos are loaded lazily ONLY when placed on canvas or exported.
 */
import { getOrientation } from './faceFit'
import { resolveAndroidFullImage } from './nativeBridge'

function analyzeFocalFromCanvas(canvas, origW, origH) {
  const sw = canvas.width
  const sh = canvas.height
  const orientation = getOrientation(origW, origH)

  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const { data } = ctx.getImageData(0, 0, sw, sh)
    let skinSumX = 0
    let skinSumY = 0
    let skinWeight = 0
    const maxY = Math.floor(sh * 0.72)

    for (let y = 0; y < maxY; y++) {
      const ny = y / sh
      const verticalPrior = ny >= 0.08 && ny <= 0.52 ? 1.65 : 0.75
      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4
        const r = data[idx]
        const g = data[idx + 1]
        const b = data[idx + 2]
        const yLum = 0.299 * r + 0.587 * g + 0.114 * b
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
        if (yLum > 45 && yLum < 245 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 175) {
          const nx = x / sw
          const centerPrior = 1 - Math.abs(nx - 0.5) * 0.55
          const weight = verticalPrior * centerPrior
          skinSumX += nx * weight
          skinSumY += ny * weight
          skinWeight += weight
        }
      }
    }

    const skinRatio = skinWeight / Math.max(1, sw * sh)
    if (skinRatio > 0.015 && skinRatio < 0.55) {
      return {
        focalX: Math.max(0.22, Math.min(0.78, skinSumX / skinWeight)),
        focalY: Math.max(0.18, Math.min(0.55, skinSumY / skinWeight)),
        orientation,
      }
    }
  } catch {
    // Ignore read errors
  }

  return {
    focalX: 0.5,
    focalY: orientation === 'portrait' ? 0.3 : 0.38,
    orientation,
  }
}

function canvasToBlobUrl(canvas, quality = 0.74) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Thumbnail encode failed'))
        else resolve(URL.createObjectURL(blob))
      },
      'image/jpeg',
      quality
    )
  })
}

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })
}

/**
 * Fast preview builder for a browser/iPhone File object.
 * Decodes quickly to a tiny 280px thumbnail for instant folder browsing and keeps `file`
 * for on-demand full-resolution canvas/export rendering.
 */
export async function createFastPhotoFromFile(file, folderId) {
  let origW = 1000
  let origH = 1000
  let thumbUrl = ''
  let focal = { focalX: 0.5, focalY: 0.34, orientation: 'square' }

  const maxThumb = 280

  if (typeof createImageBitmap === 'function') {
    let bitmap = null
    try {
      bitmap = await createImageBitmap(file)
      origW = bitmap.width
      origH = bitmap.height
      const scale = Math.min(1, maxThumb / Math.max(origW, origH))
      const tw = Math.max(24, Math.round(origW * scale))
      const th = Math.max(24, Math.round(origH * scale))
      const c = document.createElement('canvas')
      c.width = tw
      c.height = th
      const ctx = c.getContext('2d')
      ctx.drawImage(bitmap, 0, 0, tw, th)
      bitmap.close()
      bitmap = null

      // Tiny 64px focal check directly from thumbnail
      const fc = document.createElement('canvas')
      fc.width = Math.max(16, Math.round(tw * 0.35))
      fc.height = Math.max(16, Math.round(th * 0.35))
      fc.getContext('2d').drawImage(c, 0, 0, fc.width, fc.height)
      focal = analyzeFocalFromCanvas(fc, origW, origH)

      thumbUrl = await canvasToBlobUrl(c, 0.72)
    } catch {
      if (bitmap) try { bitmap.close() } catch {}
    }
  }

  // Fallback if createImageBitmap wasn't available
  if (!thumbUrl) {
    const tempUrl = URL.createObjectURL(file)
    try {
      const img = await loadImg(tempUrl)
      origW = img.naturalWidth
      origH = img.naturalHeight
      const scale = Math.min(1, maxThumb / Math.max(origW, origH))
      const tw = Math.max(24, Math.round(origW * scale))
      const th = Math.max(24, Math.round(origH * scale))
      const c = document.createElement('canvas')
      c.width = tw
      c.height = th
      c.getContext('2d').drawImage(img, 0, 0, tw, th)
      focal = analyzeFocalFromCanvas(c, origW, origH)
      thumbUrl = await canvasToBlobUrl(c, 0.72)
    } finally {
      URL.revokeObjectURL(tempUrl)
    }
  }

  return {
    id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    folderId,
    thumbUrl,
    url: thumbUrl, // Upgraded lazily to medium/full preview when placed on canvas
    fullUrl: null,
    file,
    width: origW,
    height: origH,
    orientation: focal.orientation,
    focalX: focal.focalX,
    focalY: focal.focalY,
    isThumbObjectUrl: true,
    isPreviewObjectUrl: false,
  }
}

/**
 * Fast preview entry for native Desktop (ws-thumb:// + ws-preview:// + ws-media://)
 * or Android (cached 320px thumb + lazy docUri).
 */
export async function createFastPhotoFromNative({
  name,
  folderId,
  thumbUrl,
  previewUrl,
  fullUrl,
  docUri,
  width,
  height,
}) {
  let w = width || 0
  let h = height || 0
  let focal = { focalX: 0.5, focalY: 0.34, orientation: 'square' }

  try {
    const img = await loadImg(thumbUrl)
    if (!w || !h) {
      w = img.naturalWidth
      h = img.naturalHeight
    }
    const c = document.createElement('canvas')
    const sw = Math.max(16, Math.min(72, img.naturalWidth))
    const sh = Math.max(16, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * sw))
    c.width = sw
    c.height = sh
    c.getContext('2d').drawImage(img, 0, 0, sw, sh)
    focal = analyzeFocalFromCanvas(c, w, h)
  } catch {
    w = w || 1000
    h = h || 1000
    focal.orientation = getOrientation(w, h)
    focal.focalY = focal.orientation === 'portrait' ? 0.3 : 0.38
  }

  return {
    id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    folderId,
    thumbUrl,
    url: previewUrl || thumbUrl,
    fullUrl: fullUrl || null,
    docUri: docUri || null,
    width: w,
    height: h,
    orientation: focal.orientation,
    focalX: focal.focalX,
    focalY: focal.focalY,
    isThumbObjectUrl: false,
    isPreviewObjectUrl: false,
  }
}

/**
 * Run async mapper with concurrency pool so 50+ photos process rapidly in parallel batches
 * without freezing the UI thread.
 */
export async function mapWithConcurrency(items, concurrency, fn, onBatch) {
  const results = []
  let idx = 0
  async function worker() {
    while (idx < items.length) {
      const current = idx++
      try {
        const res = await fn(items[current], current)
        if (res) {
          results.push(res)
          if (onBatch) onBatch(res)
        }
      } catch {
        // Skip unreadable files
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  await Promise.all(workers)
  return results
}

const previewCache = new Map() // photoId -> medium preview URL (1200px)

/**
 * Lazily upgrade a photo's canvas display URL to a crisp ~1200px preview when placed on canvas.
 */
export async function ensureCanvasPreviewUrl(photo) {
  if (!photo) return null
  if (photo.isSample) return photo.url
  if (previewCache.has(photo.id)) return previewCache.get(photo.id)

  // Electron already has fast ws-preview:// URL ready
  if (photo.url && photo.url !== photo.thumbUrl && !photo.docUri) {
    previewCache.set(photo.id, photo.url)
    return photo.url
  }

  // Android lazy full-image resolution from SAF docUri
  if (photo.docUri && !photo.fullUrl) {
    const resolvedUrl = await resolveAndroidFullImage(photo.docUri, photo.name)
    if (resolvedUrl) {
      photo.fullUrl = resolvedUrl
      previewCache.set(photo.id, resolvedUrl)
      return resolvedUrl
    }
  }

  // Web / iPhone: build crisp 1200px preview from original File once
  if (photo.file) {
    try {
      const maxEdge = 1200
      if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(photo.file)
        const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
        const pw = Math.max(64, Math.round(bitmap.width * scale))
        const ph = Math.max(64, Math.round(bitmap.height * scale))
        const c = document.createElement('canvas')
        c.width = pw
        c.height = ph
        c.getContext('2d').drawImage(bitmap, 0, 0, pw, ph)
        bitmap.close()
        const url = await canvasToBlobUrl(c, 0.88)
        previewCache.set(photo.id, url)
        return url
      }
      const url = URL.createObjectURL(photo.file)
      previewCache.set(photo.id, url)
      return url
    } catch {
      return photo.thumbUrl
    }
  }

  return photo.fullUrl || photo.url || photo.thumbUrl
}

/**
 * Load 100% original full-resolution HTMLImageElement for crisp 2× Retina HD export.
 * Returns { img, cleanup } so temporary object URLs are revoked immediately after drawing.
 */
export async function loadFullResolutionImage(photo) {
  if (!photo) return { img: null, cleanup: () => {} }
  if (photo.img && photo.isSample) {
    return { img: photo.img, cleanup: () => {} }
  }

  if (photo.file) {
    const objUrl = URL.createObjectURL(photo.file)
    try {
      const img = await loadImg(objUrl)
      return { img, cleanup: () => URL.revokeObjectURL(objUrl) }
    } catch {
      URL.revokeObjectURL(objUrl)
    }
  }

  if (photo.docUri && !photo.fullUrl) {
    const resolved = await resolveAndroidFullImage(photo.docUri, photo.name)
    if (resolved) photo.fullUrl = resolved
  }

  const src = photo.fullUrl || photo.url || photo.thumbUrl
  if (!src) return { img: null, cleanup: () => {} }
  const img = await loadImg(src)
  return { img, cleanup: () => {} }
}

export function revokePhotoUrls(photo) {
  if (!photo) return
  if (photo.isThumbObjectUrl && photo.thumbUrl) {
    try { URL.revokeObjectURL(photo.thumbUrl) } catch {}
  }
  const cached = previewCache.get(photo.id)
  if (cached && cached.startsWith('blob:')) {
    try { URL.revokeObjectURL(cached) } catch {}
  }
  previewCache.delete(photo.id)
}
