import { computeImageTransform, computeLayout, isDarkHex } from './geometry'
import { loadFullResolutionImage } from './photoLoader'

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  if (radius <= 0.1) {
    ctx.rect(x, y, w, h)
  } else {
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
    ctx.closePath()
  }
}

/**
 * Draw a softly feathered photo onto an offscreen canvas for Seamless Soft Blend mode.
 * Only internal shared edges feather; outer collage boundaries remain razor crisp.
 */
function drawFeatheredSlot(ctx, { x, y, w, h, edges, photo, state, featherPx }) {
  const ovL = edges.touchesLeft ? 0 : Math.round(featherPx * 0.5)
  const ovR = edges.touchesRight ? 0 : Math.round(featherPx * 0.5)
  const ovT = edges.touchesTop ? 0 : Math.round(featherPx * 0.5)
  const ovB = edges.touchesBottom ? 0 : Math.round(featherPx * 0.5)

  const bw = w + ovL + ovR
  const bh = h + ovT + ovB

  const tmp = document.createElement('canvas')
  tmp.width = bw
  tmp.height = bh
  const tctx = tmp.getContext('2d')
  tctx.imageSmoothingEnabled = true
  tctx.imageSmoothingQuality = 'high'

  // Draw photo covering the expanded slot rect
  const t = computeImageTransform({
    slotW: bw,
    slotH: bh,
    imgW: photo.width,
    imgH: photo.height,
    transform: state,
  })

  tctx.save()
  tctx.translate(bw / 2, bh / 2)
  tctx.rotate(t.rad)
  tctx.translate(t.shiftX, t.shiftY)
  tctx.scale(t.scale * t.flipX, t.scale * t.flipY)
  tctx.drawImage(photo.img, -photo.width / 2, -photo.height / 2, photo.width, photo.height)
  tctx.restore()

  // Apply alpha feather mask along internal edges only
  tctx.globalCompositeOperation = 'destination-in'

  if (!edges.touchesLeft || !edges.touchesRight) {
    const gX = tctx.createLinearGradient(0, 0, bw, 0)
    const fL = !edges.touchesLeft ? Math.min(0.45, featherPx / bw) : 0
    const fR = !edges.touchesRight ? Math.min(0.45, featherPx / bw) : 0
    if (fL > 0) {
      gX.addColorStop(0, 'rgba(0,0,0,0)')
      gX.addColorStop(fL, 'rgba(0,0,0,1)')
    } else {
      gX.addColorStop(0, 'rgba(0,0,0,1)')
    }
    if (fR > 0) {
      gX.addColorStop(1 - fR, 'rgba(0,0,0,1)')
      gX.addColorStop(1, 'rgba(0,0,0,0)')
    } else {
      gX.addColorStop(1, 'rgba(0,0,0,1)')
    }
    tctx.fillStyle = gX
    tctx.fillRect(0, 0, bw, bh)
  }

  if (!edges.touchesTop || !edges.touchesBottom) {
    const gY = tctx.createLinearGradient(0, 0, 0, bh)
    const fT = !edges.touchesTop ? Math.min(0.45, featherPx / bh) : 0
    const fB = !edges.touchesBottom ? Math.min(0.45, featherPx / bh) : 0
    if (fT > 0) {
      gY.addColorStop(0, 'rgba(0,0,0,0)')
      gY.addColorStop(fT, 'rgba(0,0,0,1)')
    } else {
      gY.addColorStop(0, 'rgba(0,0,0,1)')
    }
    if (fB > 0) {
      gY.addColorStop(1 - fB, 'rgba(0,0,0,1)')
      gY.addColorStop(1, 'rgba(0,0,0,0)')
    } else {
      gY.addColorStop(1, 'rgba(0,0,0,1)')
    }
    tctx.fillStyle = gY
    tctx.fillRect(0, 0, bw, bh)
  }

  ctx.drawImage(tmp, x - ovL, y - ovT)
}

/**
 * Render the exact collage onto an offscreen high-resolution canvas.
 * Matches CollageStage pixel-for-pixel using shared geometry.js math.
 */
export async function renderCollageToCanvas({
  format,
  template,
  slotData,
  photosById,
  background,
  padding,
  gap,
  radius,
  innerBorder,
  edgeBlend = 0,
  branding,
  beforeAfterLabels,
  scale = 2,
}) {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready
  }

  const canvasW = Math.round(format.width * scale)
  const canvasH = Math.round(format.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = canvasW
  canvas.height = canvasH
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // 1. Paper / Canvas background
  ctx.fillStyle = background || '#FAF8F3'
  ctx.fillRect(0, 0, canvasW, canvasH)

  // 2. Compute layout in export pixel coordinates
  const layout = computeLayout({
    canvasW,
    canvasH,
    template,
    paddingPct: padding,
    gapPct: gap,
    branding,
  })

  const scaledRadius = radius * scale
  const scaledBorder = innerBorder * scale
  const darkPaper = isDarkHex(background)
  const useFeather = edgeBlend > 0 && gap === 0 && radius === 0

  const orderedSlots = [...layout.slots].sort((a, b) => (a.elevated ? 1 : 0) - (b.elevated ? 1 : 0))

  // Load original full-resolution images ONLY for slots present on this exported page
  const loadedEntries = []
  const resolvedImgs = {}
  for (const slot of orderedSlots) {
    const pid = slotData[slot.id]?.photoId
    if (pid && photosById[pid] && !resolvedImgs[pid]) {
      const entry = await loadFullResolutionImage(photosById[pid])
      resolvedImgs[pid] = entry.img
      loadedEntries.push(entry)
    }
  }

  try {
    for (let i = 0; i < orderedSlots.length; i++) {
      const slot = orderedSlots[i]
      const { x, y, w, h } = slot.px
      const state = slotData[slot.id]
      const basePhoto = state?.photoId ? photosById[state.photoId] : null
      const loadedImg = state?.photoId ? resolvedImgs[state.photoId] : null
      const photo =
        basePhoto && loadedImg
          ? {
              ...basePhoto,
              img: loadedImg,
              width: loadedImg.naturalWidth || basePhoto.width,
              height: loadedImg.naturalHeight || basePhoto.height,
            }
          : null

      if (useFeather && photo && photo.img) {
        const featherPx = Math.round((edgeBlend / 100) * Math.min(w, h) * 0.9)
        drawFeatheredSlot(ctx, {
          x,
          y,
          w,
          h,
          edges: slot.edges,
          photo,
          state,
          featherPx,
        })
      } else {
        ctx.save()
        roundedRectPath(ctx, x, y, w, h, scaledRadius)
        ctx.clip()

        if (photo && photo.img) {
          const t = computeImageTransform({
            slotW: w,
            slotH: h,
            imgW: photo.width,
            imgH: photo.height,
            transform: state,
          })

          ctx.save()
          ctx.translate(x + w / 2, y + h / 2)
          ctx.rotate(t.rad)
          ctx.translate(t.shiftX, t.shiftY)
          ctx.scale(t.scale * t.flipX, t.scale * t.flipY)
          ctx.drawImage(photo.img, -photo.width / 2, -photo.height / 2, photo.width, photo.height)
          ctx.restore()
        } else {
          ctx.fillStyle = darkPaper ? 'rgba(255,255,255,0.06)' : 'rgba(40,38,32,0.05)'
          ctx.fillRect(x, y, w, h)
        }
        ctx.restore()
      }

      // Before / After label pill
      const showBadge = beforeAfterLabels?.enabled && (slot.defaultBadge || i < 2)
      if (showBadge) {
        const badgeText =
          slot.defaultBadge === 'BEFORE' || i === 0
            ? beforeAfterLabels.beforeText || 'BEFORE'
            : beforeAfterLabels.afterText || 'AFTER'

        if (badgeText.trim()) {
          const fontSize = Math.round(Math.min(canvasW, canvasH) * 0.022)
          ctx.font = `600 ${fontSize}px "Inter", "Noto Sans Myanmar", sans-serif`
          const textW = ctx.measureText(badgeText).width
          const padX = fontSize * 0.85
          const pillW = textW + padX * 2
          const pillH = fontSize * 1.95
          const margin = Math.round(Math.min(w, h) * 0.055)
          const px = x + margin
          const py = y + h - pillH - margin

          ctx.save()
          roundedRectPath(ctx, px, py, pillW, pillH, pillH / 2)
          ctx.fillStyle = 'rgba(20, 19, 17, 0.72)'
          ctx.fill()
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
          ctx.lineWidth = Math.max(1, scale)
          ctx.stroke()

          ctx.fillStyle = '#FAF8F3'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(badgeText, px + pillW / 2, py + pillH / 2 + scale * 0.5)
          ctx.restore()
        }
      }

      if (scaledBorder > 0 && !useFeather) {
        ctx.save()
        roundedRectPath(ctx, x, y, w, h, scaledRadius)
        ctx.strokeStyle = darkPaper ? 'rgba(250, 248, 243, 0.22)' : 'rgba(40, 38, 32, 0.14)'
        ctx.lineWidth = scaledBorder
        ctx.stroke()
        ctx.restore()
      }
    }
  } finally {
    for (const entry of loadedEntries) {
      try { entry.cleanup() } catch {}
    }
  }

  // 4. Studio Branding / Signature
  if (branding && branding.placement !== 'off') {
    const title = branding.title?.trim() || ''
    const subtitle = branding.subtitle?.trim() || ''
    const baseUnit = Math.min(canvasW, canvasH)

    const resolvedColor =
      branding.textColor && branding.textColor !== 'auto'
        ? branding.textColor
        : darkPaper
          ? '#FAF8F3'
          : '#282620'

    const titleFont =
      branding.fontStyle === 'editorial'
        ? `500 ${Math.round(baseUnit * 0.03)}px "Cormorant Garamond", "Noto Serif Myanmar", Georgia, serif`
        : `600 ${Math.round(baseUnit * 0.021)}px "Inter", "Noto Sans Myanmar", sans-serif`

    const subFont = `400 ${Math.round(baseUnit * 0.017)}px "Inter", "Noto Sans Myanmar", sans-serif`

    if (layout.brandingRect && (branding.placement === 'bottom' || branding.placement === 'top')) {
      const { x, y, w, h } = layout.brandingRect
      ctx.save()
      ctx.fillStyle = resolvedColor
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const centerX = x + w / 2
      if (title && subtitle) {
        ctx.font = titleFont
        ctx.fillText(title, centerX, y + h * 0.38)
        ctx.globalAlpha = 0.7
        ctx.font = subFont
        ctx.fillText(subtitle, centerX, y + h * 0.74)
      } else if (title || subtitle) {
        ctx.font = title ? titleFont : subFont
        ctx.fillText(title || subtitle, centerX, y + h * 0.52)
      }
      ctx.restore()
    } else if (branding.placement === 'corner' && title) {
      ctx.save()
      const fontSize = Math.round(baseUnit * 0.022)
      ctx.font =
        branding.fontStyle === 'editorial'
          ? `600 ${Math.round(fontSize * 1.15)}px "Cormorant Garamond", "Noto Serif Myanmar", Georgia, serif`
          : `600 ${fontSize}px "Inter", "Noto Sans Myanmar", sans-serif`
      const textW = ctx.measureText(title).width
      const padX = fontSize * 0.85
      const pillW = textW + padX * 2
      const pillH = fontSize * 1.85
      const inset = Math.round(baseUnit * 0.035)
      const px = canvasW - pillW - inset
      const py = canvasH - pillH - inset

      roundedRectPath(ctx, px, py, pillW, pillH, pillH / 2)
      ctx.fillStyle = 'rgba(20, 19, 17, 0.58)'
      ctx.fill()
      ctx.fillStyle = '#FAF8F3'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(title, px + pillW / 2, py + pillH / 2 + scale * 0.5)
      ctx.restore()
    }
  }

  return canvas
}

export async function exportCollageBlob(options, fileFormat = 'jpeg', quality = 0.95) {
  const canvas = await renderCollageToCanvas(options)
  const mime = fileFormat === 'png' ? 'image/png' : 'image/jpeg'
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to render export image'))
        else resolve({ blob, width: canvas.width, height: canvas.height })
      },
      mime,
      fileFormat === 'png' ? undefined : quality
    )
  })
}
