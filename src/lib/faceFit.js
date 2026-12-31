/**
 * On-device Portrait / Face-Safe focal point detector + smart orientation matcher.
 * 1. Tries native browser FaceDetector API when available.
 * 2. Falls back to an ultra-fast 80×80 YCbCr skin-tone + upper-third weighted focal estimator
 *    so portrait heads are never cropped off even completely offline.
 */

export function getOrientation(width, height) {
  const ratio = width / Math.max(1, height)
  if (ratio > 1.08) return 'landscape'
  if (ratio < 0.92) return 'portrait'
  return 'square'
}

export async function analyzeImageFocalPoint(img) {
  const w = img.naturalWidth || img.width || 100
  const h = img.naturalHeight || img.height || 100
  const orientation = getOrientation(w, h)

  // Step 1: Hardware-accelerated native FaceDetector if supported in browser
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 4 })
      const faces = await detector.detect(img)
      if (faces && faces.length > 0) {
        let sumX = 0
        let sumY = 0
        let totalWeight = 0
        for (const face of faces) {
          const box = face.boundingBox
          const area = Math.max(1, box.width * box.height)
          // Slightly favor top of face box for comfortable headroom
          const cx = (box.x + box.width * 0.5) / w
          const cy = (box.y + box.height * 0.42) / h
          sumX += cx * area
          sumY += cy * area
          totalWeight += area
        }
        if (totalWeight > 0) {
          return {
            focalX: Math.max(0.15, Math.min(0.85, sumX / totalWeight)),
            focalY: Math.max(0.14, Math.min(0.75, sumY / totalWeight)),
            method: 'face-api',
            orientation,
          }
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Step 2: Fast offline skin-tone + upper-half saliency estimator on tiny canvas
  try {
    const sampleSize = 80
    const scale = Math.min(sampleSize / w, sampleSize / h)
    const sw = Math.max(16, Math.round(w * scale))
    const sh = Math.max(16, Math.round(h * scale))

    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, sw, sh)
    const { data } = ctx.getImageData(0, 0, sw, sh)

    let skinSumX = 0
    let skinSumY = 0
    let skinWeight = 0

    // Scan upper 72% of image where portraits/faces naturally sit
    const maxY = Math.floor(sh * 0.72)
    for (let y = 0; y < maxY; y++) {
      // Stronger prior in upper 12%..48% band
      const ny = y / sh
      const verticalPrior = ny >= 0.08 && ny <= 0.52 ? 1.65 : 0.75

      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4
        const r = data[idx]
        const g = data[idx + 1]
        const b = data[idx + 2]

        // YCbCr skin-tone chrominance range (works across light, warm, tan & deep skin tones)
        const yLum = 0.299 * r + 0.587 * g + 0.114 * b
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b

        if (yLum > 45 && yLum < 245 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 175) {
          const nx = x / sw
          // Mild horizontal center prior
          const centerPrior = 1 - Math.abs(nx - 0.5) * 0.55
          const weight = verticalPrior * centerPrior
          skinSumX += nx * weight
          skinSumY += ny * weight
          skinWeight += weight
        }
      }
    }

    const skinRatio = skinWeight / (sw * sh)
    if (skinRatio > 0.015 && skinRatio < 0.55) {
      return {
        focalX: Math.max(0.22, Math.min(0.78, skinSumX / skinWeight)),
        focalY: Math.max(0.18, Math.min(0.55, skinSumY / skinWeight)),
        method: 'smart-portrait',
        orientation,
      }
    }
  } catch {
    // Ignore CORS / canvas read issues
  }

  // Step 3: Safe photography headroom default (upper-third for portraits, balanced upper-center for others)
  return {
    focalX: 0.5,
    focalY: orientation === 'portrait' ? 0.3 : 0.38,
    method: 'headroom-default',
    orientation,
  }
}

/**
 * Smart Orientation Matcher: assigns photos to slots minimizing aspect-ratio mismatch
 * so vertical portraits land in vertical frames and wide landscapes land in wide frames.
 */
export function matchPhotosToSlots(photos, computedSlots) {
  if (!photos.length || !computedSlots.length) return {}

  const available = [...photos]
  const assignment = {}

  // Sort slots from most extreme aspect ratio to most square so tight slots pick first
  const orderedSlots = [...computedSlots].sort((a, b) => {
    const extA = Math.abs(Math.log(a.px.w / Math.max(1, a.px.h)))
    const extB = Math.abs(Math.log(b.px.w / Math.max(1, b.px.h)))
    return extB - extA
  })

  for (const slot of orderedSlots) {
    if (!available.length) break
    const slotRatio = slot.px.w / Math.max(1, slot.px.h)

    let bestIdx = 0
    let bestCost = Infinity

    for (let i = 0; i < available.length; i++) {
      const p = available[i]
      const photoRatio = p.width / Math.max(1, p.height)
      // Logarithmic aspect ratio distance treats 2:3 vs 3:2 symmetrically
      const cost = Math.abs(Math.log(photoRatio / slotRatio))
      if (cost < bestCost) {
        bestCost = cost
        bestIdx = i
      }
    }

    assignment[slot.id] = available[bestIdx]
    available.splice(bestIdx, 1)
  }

  return assignment
}
