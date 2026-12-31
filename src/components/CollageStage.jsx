import React, { useEffect, useMemo, useRef, useState } from 'react'
import { applyDragDelta, computeImageTransform, computeLayout, isDarkHex } from '../lib/geometry'
import {
  FaceFrameIcon,
  GuideIcon,
  PlusIcon,
  RotateCwIcon,
  SunIcon,
  SwapIcon,
  TrashIcon,
} from './Icons'

export default function CollageStage({
  format,
  template,
  slotData,
  photosById,
  selectedSlotId,
  swapSourceSlotId,
  background,
  padding,
  gap,
  radius,
  innerBorder,
  edgeBlend = 0,
  branding,
  beforeAfterLabels,
  showSafeGuides,
  lightTable,
  onToggleSafeGuides,
  onToggleLightTable,
  onSelectSlot,
  onStartSwap,
  onSwapSlots,
  onUpdateSlotTransform,
  onCommitHistory,
  onDropPhotoToSlot,
  onDropFilesToSlot,
  onRequestFileForSlot,
  onFaceFitSlot,
  onRotateSlot90,
  onClearSlot,
}) {
  const stageRef = useRef(null)
  const [stageBox, setStageBox] = useState({ width: 720, height: 640 })
  const [panState, setPanState] = useState(null) // { slotId, lastX, lastY }
  const [dragOverSlotId, setDragOverSlotId] = useState(null)
  const pointersRef = useRef(new Map()) // pointerId -> { x, y }
  const pinchRef = useRef(null) // { slotId, startDist, startZoom }

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        if (width > 60 && height > 60) {
          setStageBox({ width, height })
        }
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fit collage artboard cleanly within stage with comfortable margin
  const displayScale = useMemo(() => {
    const isNarrow = stageBox.width < 520
    const availW = Math.max(180, stageBox.width - (isNarrow ? 24 : 72))
    const availH = Math.max(180, stageBox.height - (isNarrow ? 68 : 96))
    return Math.min(availW / format.width, availH / format.height, 1)
  }, [stageBox, format.width, format.height])

  const boardW = Math.round(format.width * displayScale)
  const boardH = Math.round(format.height * displayScale)

  const layout = useMemo(
    () =>
      computeLayout({
        canvasW: format.width,
        canvasH: format.height,
        template,
        paddingPct: padding,
        gapPct: gap,
        branding,
      }),
    [format.width, format.height, template, padding, gap, branding]
  )

  const darkPaper = isDarkHex(background)
  const resolvedBrandColor =
    branding.textColor && branding.textColor !== 'auto'
      ? branding.textColor
      : darkPaper
        ? '#FAF8F3'
        : '#282620'

  const baseUnit = Math.min(format.width, format.height)

  // Pointer panning & 2-finger pinch-to-zoom (Android Phone & Mi Pad friendly!)
  const handleSlotPointerDown = (e, slot, photo) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.target.closest('[data-slot-control="true"]')) return

    if (swapSourceSlotId) {
      e.preventDefault()
      e.stopPropagation()
      if (swapSourceSlotId !== slot.id) {
        onSwapSlots(swapSourceSlotId, slot.id)
      } else {
        onStartSwap(null)
      }
      return
    }

    onSelectSlot(slot.id)
    if (!photo) return

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore capture errors on touch edge cases
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const curZoom = slotData[slot.id]?.zoom ?? 1
      pinchRef.current = {
        slotId: slot.id,
        startDist: Math.max(10, dist),
        startZoom: curZoom,
      }
      setPanState(null)
      return
    }

    setPanState({
      slotId: slot.id,
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    })
  }

  const handleSlotPointerMove = (e, slot, photo) => {
    if (!photo) return
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    // Two-finger pinch zoom
    if (pinchRef.current && pinchRef.current.slotId === slot.id && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const ratio = dist / pinchRef.current.startDist
      const nextZoom = Math.max(1, Math.min(3.5, Math.round(pinchRef.current.startZoom * ratio * 100) / 100))
      onUpdateSlotTransform(slot.id, { zoom: nextZoom }, false)
      return
    }

    if (!panState || panState.slotId !== slot.id || panState.pointerId !== e.pointerId) {
      return
    }
    const dxCanvas = (e.clientX - panState.lastX) / displayScale
    const dyCanvas = (e.clientY - panState.lastY) / displayScale
    if (Math.abs(dxCanvas) < 0.05 && Math.abs(dyCanvas) < 0.05) return

    const current = slotData[slot.id] || {}
    const nextOffsets = applyDragDelta({
      dx: dxCanvas,
      dy: dyCanvas,
      slotW: slot.px.w,
      slotH: slot.px.h,
      imgW: photo.width,
      imgH: photo.height,
      transform: current,
    })

    onUpdateSlotTransform(slot.id, nextOffsets, false)
    setPanState((prev) =>
      prev ? { ...prev, lastX: e.clientX, lastY: e.clientY, moved: true } : null
    )
  }

  const handleSlotPointerUp = (e, slot) => {
    pointersRef.current.delete(e.pointerId)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore
    }

    if (pinchRef.current && pinchRef.current.slotId === slot.id && pointersRef.current.size < 2) {
      pinchRef.current = null
      onCommitHistory()
    }

    if (panState && panState.slotId === slot.id && panState.pointerId === e.pointerId) {
      if (panState.moved) {
        onCommitHistory()
      }
      setPanState(null)
    }
  }

  const handleSlotWheel = (e, slot, photo) => {
    if (!photo) return
    e.preventDefault()
    onSelectSlot(slot.id)
    const current = slotData[slot.id] || {}
    const curZoom = current.zoom ?? 1
    const step = e.deltaY < 0 ? 0.08 : -0.08
    const nextZoom = Math.max(1, Math.min(3.5, Math.round((curZoom + step) * 100) / 100))
    if (nextZoom !== curZoom) {
      onUpdateSlotTransform(slot.id, { zoom: nextZoom }, true)
    }
  }

  // Native drag & drop: tray photos, slot-to-slot swap, or OS image files
  const handleSlotDragOver = (e, slotId) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (dragOverSlotId !== slotId) setDragOverSlotId(slotId)
  }

  const handleSlotDrop = (e, slotId) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOverSlotId(null)

    const sourceSlotId = e.dataTransfer.getData('application/x-ws-slot')
    if (sourceSlotId) {
      if (sourceSlotId !== slotId) {
        onSwapSlots(sourceSlotId, slotId)
      }
      return
    }

    const photoId = e.dataTransfer.getData('application/x-ws-photo')
    if (photoId) {
      onDropPhotoToSlot(photoId, slotId)
      return
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesToSlot(Array.from(e.dataTransfer.files), slotId)
    }
  }

  const selectedSlot = layout.slots.find((s) => s.id === selectedSlotId)
  const selectedPhoto =
    selectedSlot && slotData[selectedSlot.id]?.photoId
      ? photosById[slotData[selectedSlot.id].photoId]
      : null

  return (
    <main
      ref={stageRef}
      className={`stage ${lightTable ? 'stage-light' : ''}`}
      onClick={(e) => {
        if (e.target === stageRef.current) {
          onSelectSlot(null)
          onStartSwap(null)
        }
      }}
    >
      {swapSourceSlotId && (
        <div className="swap-banner" role="status">
          <SwapIcon size={14} />
          <span>Click any other frame to swap photos</span>
          <button type="button" className="swap-cancel" onClick={() => onStartSwap(null)}>
            Cancel
          </button>
        </div>
      )}

      {/* Selected slot quick floating actions above canvas */}
      {selectedSlot && selectedPhoto && !swapSourceSlotId && (
        <div className="slot-quickbar" role="toolbar" aria-label="Selected frame controls">
          <button
            type="button"
            className="qb-btn"
            onClick={() => onFaceFitSlot(selectedSlot.id)}
            title="Auto Face-Safe Fit"
          >
            <FaceFrameIcon size={14} />
            <span>Face-Safe</span>
          </button>
          <button
            type="button"
            className="qb-btn"
            onClick={() => onStartSwap(selectedSlot.id)}
            title="Swap with another frame"
          >
            <SwapIcon size={14} />
            <span>Swap</span>
          </button>
          <button
            type="button"
            className="qb-btn"
            onClick={() => onRotateSlot90(selectedSlot.id, 90)}
            title="Rotate 90° clockwise"
          >
            <RotateCwIcon size={14} />
            <span>90°</span>
          </button>
          <button
            type="button"
            className="qb-btn"
            onClick={() => onRequestFileForSlot(selectedSlot.id)}
            title="Replace photo"
          >
            <PlusIcon size={14} />
            <span>Replace</span>
          </button>
          <button
            type="button"
            className="qb-btn danger"
            onClick={() => onClearSlot(selectedSlot.id)}
            title="Remove photo from frame"
          >
            <TrashIcon size={14} />
          </button>
        </div>
      )}

      {/* WYSIWYG Collage Artboard */}
      <div
        className="artboard-frame"
        style={{
          width: boardW,
          height: boardH,
          backgroundColor: background,
        }}
      >
        {layout.slots.map((slot, index) => {
          const state = slotData[slot.id] || {}
          const photo = state.photoId ? photosById[state.photoId] : null
          const isSelected = selectedSlotId === slot.id
          const isPanning = panState?.slotId === slot.id
          const isDragOver = dragOverSlotId === slot.id
          const isSwapSource = swapSourceSlotId === slot.id

          const dispX1 = Math.round(slot.px.x * displayScale)
          const dispY1 = Math.round(slot.px.y * displayScale)
          const dispX2 = Math.round((slot.px.x + slot.px.w) * displayScale)
          const dispY2 = Math.round((slot.px.y + slot.px.h) * displayScale)
          const baseDispW = Math.max(8, dispX2 - dispX1)
          const baseDispH = Math.max(8, dispY2 - dispY1)

          const useFeather = edgeBlend > 0 && gap === 0 && radius === 0 && !!photo
          const featherPx = useFeather
            ? Math.round((edgeBlend / 100) * Math.min(baseDispW, baseDispH) * 0.9)
            : 0
          const ovL = useFeather && !slot.edges?.touchesLeft ? Math.round(featherPx * 0.5) : 0
          const ovR = useFeather && !slot.edges?.touchesRight ? Math.round(featherPx * 0.5) : 0
          const ovT = useFeather && !slot.edges?.touchesTop ? Math.round(featherPx * 0.5) : 0
          const ovB = useFeather && !slot.edges?.touchesBottom ? Math.round(featherPx * 0.5) : 0

          const dispX = dispX1 - ovL
          const dispY = dispY1 - ovT
          const dispW = baseDispW + ovL + ovR
          const dispH = baseDispH + ovT + ovB
          const dispRadius = radius * displayScale

          // Build soft-feather CSS mask for internal edges only
          let featherMaskStyle = undefined
          if (useFeather && featherPx > 1) {
            const masks = []
            if (!slot.edges.touchesLeft || !slot.edges.touchesRight) {
              const pL = !slot.edges.touchesLeft ? Math.min(45, (featherPx / dispW) * 100) : 0
              const pR = !slot.edges.touchesRight ? Math.min(45, (featherPx / dispW) * 100) : 0
              const stops = []
              if (pL > 0) stops.push(`transparent 0%`, `black ${pL.toFixed(1)}%`)
              else stops.push(`black 0%`)
              if (pR > 0) stops.push(`black ${(100 - pR).toFixed(1)}%`, `transparent 100%`)
              else stops.push(`black 100%`)
              masks.push(`linear-gradient(to right, ${stops.join(', ')})`)
            }
            if (!slot.edges.touchesTop || !slot.edges.touchesBottom) {
              const pT = !slot.edges.touchesTop ? Math.min(45, (featherPx / dispH) * 100) : 0
              const pB = !slot.edges.touchesBottom ? Math.min(45, (featherPx / dispH) * 100) : 0
              const stops = []
              if (pT > 0) stops.push(`transparent 0%`, `black ${pT.toFixed(1)}%`)
              else stops.push(`black 0%`)
              if (pB > 0) stops.push(`black ${(100 - pB).toFixed(1)}%`, `transparent 100%`)
              else stops.push(`black 100%`)
              masks.push(`linear-gradient(to bottom, ${stops.join(', ')})`)
            }
            if (masks.length > 0) {
              const joined = masks.join(', ')
              featherMaskStyle = {
                WebkitMaskImage: joined,
                maskImage: joined,
                WebkitMaskComposite: masks.length > 1 ? 'source-in' : undefined,
                maskComposite: masks.length > 1 ? 'intersect' : undefined,
              }
            }
          }

          const imgTransform = photo
            ? computeImageTransform({
                slotW: useFeather ? dispW / displayScale : slot.px.w,
                slotH: useFeather ? dispH / displayScale : slot.px.h,
                imgW: photo.width,
                imgH: photo.height,
                transform: state,
              })
            : null

          const imgDispW = photo ? photo.width * displayScale : 0
          const imgDispH = photo ? photo.height * displayScale : 0

          const showBadge = beforeAfterLabels?.enabled && (slot.defaultBadge || index < 2)
          const badgeText =
            slot.defaultBadge === 'BEFORE' || index === 0
              ? beforeAfterLabels.beforeText || 'BEFORE'
              : beforeAfterLabels.afterText || 'AFTER'

          return (
            <div
              key={slot.id}
              className={[
                'collage-slot',
                photo ? 'filled' : 'empty',
                isSelected ? 'selected' : '',
                isPanning ? 'panning' : '',
                isDragOver ? 'drag-over' : '',
                isSwapSource ? 'swap-source' : '',
                swapSourceSlotId && !isSwapSource ? 'swap-target' : '',
                slot.elevated ? 'elevated' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                left: dispX,
                top: dispY,
                width: dispW,
                height: dispH,
                borderRadius: dispRadius,
                zIndex: slot.elevated ? 4 : isSelected ? 3 : 2,
                boxShadow: slot.elevated
                  ? darkPaper
                    ? '0 10px 24px rgba(0,0,0,0.45)'
                    : '0 10px 24px rgba(40,36,28,0.18)'
                  : undefined,
                border:
                  innerBorder > 0 && !useFeather
                    ? `${Math.max(1, innerBorder * displayScale)}px solid ${
                        darkPaper ? 'rgba(250,248,243,0.22)' : 'rgba(40,38,32,0.14)'
                      }`
                    : undefined,
                ...featherMaskStyle,
              }}
              onPointerDown={(e) => handleSlotPointerDown(e, slot, photo)}
              onPointerMove={(e) => handleSlotPointerMove(e, slot, photo)}
              onPointerUp={(e) => handleSlotPointerUp(e, slot)}
              onPointerCancel={(e) => handleSlotPointerUp(e, slot)}
              onWheel={(e) => handleSlotWheel(e, slot, photo)}
              onDragOver={(e) => handleSlotDragOver(e, slot.id)}
              onDragLeave={() => setDragOverSlotId((prev) => (prev === slot.id ? null : prev))}
              onDrop={(e) => handleSlotDrop(e, slot.id)}
            >
              {photo && imgTransform ? (
                <>
                  <img
                    src={photo.url}
                    alt={photo.name}
                    draggable={false}
                    className="slot-photo"
                    style={{
                      width: imgDispW,
                      height: imgDispH,
                      marginLeft: -imgDispW / 2,
                      marginTop: -imgDispH / 2,
                      transform: `rotate(${imgTransform.rotationDeg}deg) translate(${
                        imgTransform.shiftX * displayScale
                      }px, ${imgTransform.shiftY * displayScale}px) scale(${
                        imgTransform.scale * imgTransform.flipX
                      }, ${imgTransform.scale * imgTransform.flipY})`,
                    }}
                  />

                  {/* Subtle rule-of-thirds overlay while panning */}
                  {isPanning && (
                    <div className="thirds-grid" aria-hidden="true">
                      <span className="thirds-v t1" />
                      <span className="thirds-v t2" />
                      <span className="thirds-h t1" />
                      <span className="thirds-h t2" />
                    </div>
                  )}

                  {/* Drag-to-swap handle */}
                  <div
                    className="slot-swap-handle"
                    data-slot-control="true"
                    draggable
                    title="Drag onto another frame to swap"
                    onDragStart={(e) => {
                      e.stopPropagation()
                      e.dataTransfer.setData('application/x-ws-slot', slot.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      onStartSwap(isSwapSource ? null : slot.id)
                    }}
                  >
                    <SwapIcon size={12} />
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  data-slot-control="true"
                  className={`slot-empty-trigger ${darkPaper ? 'on-dark' : 'on-light'}`}
                  onClick={() => onRequestFileForSlot(slot.id)}
                  title="Add photo"
                >
                  <PlusIcon size={dispW < 78 || dispH < 78 ? 15 : 18} />
                  {dispW >= 78 && dispH >= 64 && <span>Add photo</span>}
                </button>
              )}

              {/* Before / After pill */}
              {showBadge && badgeText.trim() && (
                <span
                  className="ba-pill"
                  style={{
                    fontSize: Math.max(9, Math.round(baseUnit * 0.022 * displayScale)),
                    left: Math.round(Math.min(dispW, dispH) * 0.055),
                    bottom: Math.round(Math.min(dispW, dispH) * 0.055),
                  }}
                >
                  {badgeText}
                </span>
              )}
            </div>
          )
        })}

        {/* Studio Branding Signature Bar (Top or Bottom) */}
        {layout.brandingRect &&
          (branding.placement === 'bottom' || branding.placement === 'top') && (
            <div
              className={`canvas-branding-bar ${branding.fontStyle}`}
              style={{
                left: layout.brandingRect.x * displayScale,
                top: layout.brandingRect.y * displayScale,
                width: layout.brandingRect.w * displayScale,
                height: layout.brandingRect.h * displayScale,
                color: resolvedBrandColor,
              }}
            >
              {branding.title?.trim() && (
                <div
                  className="cb-title"
                  style={{
                    fontSize: Math.max(
                      9,
                      Math.round(
                        baseUnit *
                          (branding.fontStyle === 'editorial' ? 0.03 : 0.021) *
                          displayScale
                      )
                    ),
                  }}
                >
                  {branding.title}
                </div>
              )}
              {branding.subtitle?.trim() && (
                <div
                  className="cb-sub"
                  style={{
                    fontSize: Math.max(8, Math.round(baseUnit * 0.017 * displayScale)),
                  }}
                >
                  {branding.subtitle}
                </div>
              )}
            </div>
          )}

        {/* Corner Watermark Pill */}
        {branding.placement === 'corner' && branding.title?.trim() && (
          <div
            className={`canvas-corner-mark ${branding.fontStyle}`}
            style={{
              right: Math.round(baseUnit * 0.035 * displayScale),
              bottom: Math.round(baseUnit * 0.035 * displayScale),
              fontSize: Math.max(
                9,
                Math.round(
                  baseUnit *
                    (branding.fontStyle === 'editorial' ? 0.025 : 0.022) *
                    displayScale
                )
              ),
            }}
          >
            {branding.title}
          </div>
        )}

        {/* Safe Zone Guides (IG Story HUD / FB Cover Crop) */}
        {showSafeGuides && format.safeGuide?.type === 'story' && (
          <div className="safe-guides" aria-hidden="true">
            <div
              className="safe-zone-bar top"
              style={{ height: `${format.safeGuide.topRatio * 100}%` }}
            >
              <span>Story header UI</span>
            </div>
            <div
              className="safe-zone-bar bottom"
              style={{ height: `${format.safeGuide.bottomRatio * 100}%` }}
            >
              <span>Reply / CTA bar</span>
            </div>
          </div>
        )}

        {showSafeGuides && format.safeGuide?.type === 'cover' && (
          <div className="safe-guides" aria-hidden="true">
            <div
              className="safe-zone-side left"
              style={{ width: `${format.safeGuide.sideRatio * 100}%` }}
            />
            <div
              className="safe-zone-side right"
              style={{ width: `${format.safeGuide.sideRatio * 100}%` }}
            />
          </div>
        )}
      </div>

      {/* Bottom Floating Stage Status Pill */}
      <div className="stage-footer-pill">
        <span className="pill-dim">
          {format.width} × {format.height} px{format.tileLabel ? ` · ${format.tileLabel}` : ''}
        </span>
        <span className="pill-sep" />
        <span className="pill-hint">Drag to pan · Scroll to zoom · Drag ⇄ to swap</span>
        <span className="pill-sep" />
        {format.safeGuide && (
          <button
            type="button"
            className={`pill-toggle ${showSafeGuides ? 'active' : ''}`}
            onClick={onToggleSafeGuides}
            title={format.safeGuide.label}
          >
            <GuideIcon size={13} />
            <span>Guides</span>
          </button>
        )}
        <button
          type="button"
          className={`pill-toggle ${lightTable ? 'active' : ''}`}
          onClick={onToggleLightTable}
          title="Toggle light-table / darkroom backdrop"
        >
          <SunIcon size={13} />
          <span>{lightTable ? 'Light' : 'Dark'}</span>
        </button>
      </div>
    </main>
  )
}
