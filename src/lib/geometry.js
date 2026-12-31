/**
 * Shared layout & image transform geometry for WYSIWYG preview + high-res export.
 * Uses exact shared integer pixel boundaries when gap === 0 for 100% seam-free collages.
 */

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val))
}

export function isDarkHex(hex) {
  const clean = (hex || '#FAF8F3').replace('#', '')
  if (clean.length !== 6) return false
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance < 0.48
}

/**
 * Compute pixel rectangles for every slot + optional studio branding bar.
 * Returns edge flags (touchesLeft/Right/Top/Bottom) so seamless mode snaps
 * adjacent edges to the exact same integer pixel (zero hairline seam) and
 * edgeBlend only feathers internal shared boundaries.
 */
export function computeLayout({ canvasW, canvasH, template, paddingPct, gapPct, branding }) {
  const baseUnit = Math.min(canvasW, canvasH)
  const padPx = Math.round((paddingPct / 100) * baseUnit)
  const gapPx = (gapPct / 100) * baseUnit

  const hasBar =
    branding &&
    (branding.placement === 'bottom' || branding.placement === 'top') &&
    (branding.title?.trim() || branding.subtitle?.trim())

  const barHeight = hasBar ? Math.round(baseUnit * (branding.subtitle?.trim() ? 0.088 : 0.062)) : 0
  const topOffset = padPx + (hasBar && branding.placement === 'top' ? barHeight : 0)
  const bottomReserve = padPx + (hasBar && branding.placement === 'bottom' ? barHeight : 0)

  const areaX = padPx
  const areaY = topOffset
  const areaW = Math.max(40, canvasW - padPx * 2)
  const areaH = Math.max(40, canvasH - topOffset - bottomReserve)

  const eps = 0.002

  const slots = template.slots.map((slot) => {
    const touchesLeft = slot.x <= eps
    const touchesRight = slot.x + slot.w >= 1 - eps
    const touchesTop = slot.y <= eps
    const touchesBottom = slot.y + slot.h >= 1 - eps

    const insetLeft = touchesLeft ? 0 : gapPx / 2
    const insetRight = touchesRight ? 0 : gapPx / 2
    const insetTop = touchesTop ? 0 : gapPx / 2
    const insetBottom = touchesBottom ? 0 : gapPx / 2

    const rawX = areaX + slot.x * areaW + insetLeft
    const rawY = areaY + slot.y * areaH + insetTop
    const rawRight = areaX + (slot.x + slot.w) * areaW - insetRight
    const rawBottom = areaY + (slot.y + slot.h) * areaH - insetBottom

    // Exact integer boundary snapping guarantees adjacent seamless slots touch pixel-for-pixel
    const x = Math.round(rawX)
    const y = Math.round(rawY)
    const w = Math.max(12, Math.round(rawRight) - x)
    const h = Math.max(12, Math.round(rawBottom) - y)

    return {
      ...slot,
      edges: { touchesLeft, touchesRight, touchesTop, touchesBottom },
      px: { x, y, w, h },
    }
  })

  const brandingRect = hasBar
    ? {
        x: padPx,
        y: branding.placement === 'top' ? padPx * 0.45 : canvasH - bottomReserve + padPx * 0.15,
        w: areaW,
        h: barHeight,
      }
    : null

  return {
    padPx,
    gapPx,
    slots,
    brandingRect,
  }
}

/**
 * Compute exact cover scale & max pan slack for a rotated, flipped, zoomed image inside a slot.
 */
export function computeImageTransform({ slotW, slotH, imgW, imgH, transform }) {
  const zoom = clamp(transform?.zoom ?? 1, 1, 3.5)
  const rotationDeg = transform?.rotation ?? 0
  const flipX = transform?.flipX ? -1 : 1
  const flipY = transform?.flipY ? -1 : 1
  const offsetX = clamp(transform?.offsetX ?? 0, -1, 1)
  const offsetY = clamp(transform?.offsetY ?? 0, -1, 1)

  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))

  const reqW = slotW * cos + slotH * sin
  const reqH = slotW * sin + slotH * cos

  const minCoverScale = Math.max(reqW / Math.max(1, imgW), reqH / Math.max(1, imgH))
  const scale = minCoverScale * zoom

  const renderedW = imgW * scale
  const renderedH = imgH * scale

  const slackX = Math.max(0, (renderedW - reqW) / 2)
  const slackY = Math.max(0, (renderedH - reqH) / 2)

  const shiftX = offsetX * slackX
  const shiftY = offsetY * slackY

  return {
    scale,
    minCoverScale,
    renderedW,
    renderedH,
    slackX,
    slackY,
    shiftX,
    shiftY,
    rad,
    rotationDeg,
    flipX,
    flipY,
    offsetX,
    offsetY,
    zoom,
  }
}

export function applyDragDelta({ dx, dy, slotW, slotH, imgW, imgH, transform }) {
  const metrics = computeImageTransform({ slotW, slotH, imgW, imgH, transform })
  const rad = metrics.rad
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)

  const localDx = dx * cos + dy * sin
  const localDy = -dx * sin + dy * cos

  const nextOffsetX =
    metrics.slackX > 0.5 ? clamp(metrics.offsetX + localDx / metrics.slackX, -1, 1) : 0
  const nextOffsetY =
    metrics.slackY > 0.5 ? clamp(metrics.offsetY + localDy / metrics.slackY, -1, 1) : 0

  return {
    offsetX: nextOffsetX,
    offsetY: nextOffsetY,
  }
}

export function computeFaceSafeOffsets({
  slotW,
  slotH,
  imgW,
  imgH,
  focalX = 0.5,
  focalY = 0.34,
  transform,
}) {
  const metrics = computeImageTransform({
    slotW,
    slotH,
    imgW,
    imgH,
    transform: { ...transform, offsetX: 0, offsetY: 0 },
  })

  const subjectX = (focalX - 0.5) * metrics.renderedW * metrics.flipX
  const subjectY = (focalY - 0.5) * metrics.renderedH * metrics.flipY

  const targetSlotY = -slotH * 0.11

  const desiredShiftX = -subjectX
  const desiredShiftY = targetSlotY - subjectY

  const offsetX = metrics.slackX > 0.5 ? clamp(desiredShiftX / metrics.slackX, -1, 1) : 0
  const offsetY = metrics.slackY > 0.5 ? clamp(desiredShiftY / metrics.slackY, -1, 1) : 0

  return { offsetX, offsetY }
}
