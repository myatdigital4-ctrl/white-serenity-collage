import React, { useState } from 'react'
import { PAPER_SWATCHES } from '../data/formats'
import {
  FaceFrameIcon,
  FlipHIcon,
  FlipVIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  SwapIcon,
  TrashIcon,
} from './Icons'

export default function RightInspector({
  selectedSlotId,
  selectedSlotState,
  selectedPhoto,
  background,
  padding,
  gap,
  radius,
  innerBorder,
  edgeBlend,
  branding,
  beforeAfterLabels,
  stylePresets,
  onUpdateSlotTransform,
  onFaceFitSlot,
  onFaceFitAll,
  onRotateSlot90,
  onToggleFlip,
  onResetSlot,
  onStartSwap,
  onClearSlot,
  onChangeBackground,
  onChangePadding,
  onChangeGap,
  onChangeRadius,
  onChangeInnerBorder,
  onChangeEdgeBlend,
  onApplyJoinMode,
  onChangeBranding,
  onChangeBeforeAfter,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  isOpenMobile,
}) {
  const [presetName, setPresetName] = useState('')
  const [savingPreset, setSavingPreset] = useState(false)

  const zoom = selectedSlotState?.zoom ?? 1
  const rotation = selectedSlotState?.rotation ?? 0

  const handleCreatePreset = (e) => {
    e.preventDefault()
    if (!presetName.trim()) return
    onSavePreset(presetName.trim())
    setPresetName('')
    setSavingPreset(false)
  }

  return (
    <aside className={`right-inspector ${isOpenMobile ? 'mobile-open' : ''}`}>
      {/* SECTION 1: SELECTED FRAME */}
      <section className="insp-section">
        <div className="insp-head">
          <h2>Selected Frame</h2>
          {selectedPhoto && (
            <button
              type="button"
              className="link-action"
              onClick={() => onResetSlot(selectedSlotId)}
            >
              Reset
            </button>
          )}
        </div>

        {selectedSlotId && selectedPhoto ? (
          <div className="insp-stack">
            <div className="selected-file-row">
              <img src={selectedPhoto.thumbUrl || selectedPhoto.url} alt="" className="mini-thumb" />
              <div className="file-meta">
                <div className="file-name">{selectedPhoto.name}</div>
                <div className="file-dims">
                  {selectedPhoto.width} × {selectedPhoto.height} px
                </div>
              </div>
            </div>

            <div className="action-row-2">
              <button
                type="button"
                className="btn-accent-soft"
                onClick={() => onFaceFitSlot(selectedSlotId)}
              >
                <FaceFrameIcon size={14} />
                <span>Face-Safe Fit</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onStartSwap(selectedSlotId)}
              >
                <SwapIcon size={14} />
                <span>Swap Slot</span>
              </button>
            </div>

            <label className="slider-field">
              <div className="slider-label">
                <span>Zoom</span>
                <span className="num">{Math.round(zoom * 100)}%</span>
              </div>
              <input
                type="range"
                min="1"
                max="3.5"
                step="0.02"
                value={zoom}
                onChange={(e) =>
                  onUpdateSlotTransform(selectedSlotId, { zoom: parseFloat(e.target.value) }, false)
                }
                onPointerUp={() =>
                  onUpdateSlotTransform(selectedSlotId, { zoom }, true)
                }
              />
            </label>

            <label className="slider-field">
              <div className="slider-label">
                <span>Rotate</span>
                <span className="num">{Math.round(rotation)}°</span>
              </div>
              <input
                type="range"
                min="-180"
                max="180"
                step="1"
                value={rotation}
                onChange={(e) =>
                  onUpdateSlotTransform(
                    selectedSlotId,
                    { rotation: parseFloat(e.target.value) },
                    false
                  )
                }
                onPointerUp={() =>
                  onUpdateSlotTransform(selectedSlotId, { rotation }, true)
                }
              />
            </label>

            <div className="icon-btn-group">
              <button
                type="button"
                className="icon-tool"
                onClick={() => onRotateSlot90(selectedSlotId, -90)}
                title="Rotate 90° left"
              >
                <RotateCcwIcon size={15} />
              </button>
              <button
                type="button"
                className="icon-tool"
                onClick={() => onRotateSlot90(selectedSlotId, 90)}
                title="Rotate 90° right"
              >
                <RotateCwIcon size={15} />
              </button>
              <button
                type="button"
                className={`icon-tool ${selectedSlotState?.flipX ? 'active' : ''}`}
                onClick={() => onToggleFlip(selectedSlotId, 'flipX')}
                title="Flip horizontal"
              >
                <FlipHIcon size={15} />
              </button>
              <button
                type="button"
                className={`icon-tool ${selectedSlotState?.flipY ? 'active' : ''}`}
                onClick={() => onToggleFlip(selectedSlotId, 'flipY')}
                title="Flip vertical"
              >
                <FlipVIcon size={15} />
              </button>
              <button
                type="button"
                className="icon-tool danger"
                onClick={() => onClearSlot(selectedSlotId)}
                title="Remove photo"
              >
                <TrashIcon size={15} />
              </button>
            </div>
          </div>
        ) : (
          <div className="insp-empty">
            <p>Click any filled frame on the canvas to pan, zoom, rotate, or face-fit.</p>
            <button type="button" className="btn-secondary full" onClick={onFaceFitAll}>
              <FaceFrameIcon size={14} />
              <span>Face-Safe Fit All Frames</span>
            </button>
          </div>
        )}
      </section>

      {/* SECTION 2: LAYOUT & PAPER */}
      <section className="insp-section">
        <div className="insp-head">
          <h2>Seamless & Layout</h2>
        </div>

        <div className="insp-stack">
          <div className="seg-control">
            <button
              type="button"
              className={gap === 0 && padding === 0 && edgeBlend === 0 ? 'active' : ''}
              onClick={() => onApplyJoinMode('seamless')}
            >
              Seamless
            </button>
            <button
              type="button"
              className={gap === 0 && padding === 0 && edgeBlend > 0 ? 'active' : ''}
              onClick={() => onApplyJoinMode('soft-blend')}
            >
              Soft Blend
            </button>
            <button
              type="button"
              className={gap > 0 || padding > 0 ? 'active' : ''}
              onClick={() => onApplyJoinMode('framed')}
            >
              Framed
            </button>
          </div>

          <label className="slider-field">
            <div className="slider-label">
              <span>Soft Edge Blend</span>
              <span className="num">{edgeBlend}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="25"
              step="1"
              value={edgeBlend}
              onChange={(e) => onChangeEdgeBlend(parseInt(e.target.value, 10))}
            />
          </label>

          <div className="swatch-row">
            {PAPER_SWATCHES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`swatch-btn ${
                  background.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''
                }`}
                style={{ backgroundColor: s.hex }}
                title={s.name}
                aria-label={s.name}
                onClick={() => onChangeBackground(s.hex)}
              />
            ))}
            <label className="swatch-custom" title="Custom background color">
              <input
                type="color"
                value={background}
                onChange={(e) => onChangeBackground(e.target.value)}
              />
            </label>
          </div>

          <label className="slider-field">
            <div className="slider-label">
              <span>Spacing (Gap)</span>
              <span className="num">{gap.toFixed(1)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="6"
              step="0.2"
              value={gap}
              onChange={(e) => onChangeGap(parseFloat(e.target.value))}
            />
          </label>

          <label className="slider-field">
            <div className="slider-label">
              <span>Outer Margin</span>
              <span className="num">{padding.toFixed(1)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="10"
              step="0.5"
              value={padding}
              onChange={(e) => onChangePadding(parseFloat(e.target.value))}
            />
          </label>

          <label className="slider-field">
            <div className="slider-label">
              <span>Corner Radius</span>
              <span className="num">{radius} px</span>
            </div>
            <input
              type="range"
              min="0"
              max="48"
              step="2"
              value={radius}
              onChange={(e) => onChangeRadius(parseInt(e.target.value, 10))}
            />
          </label>

          <label className="slider-field">
            <div className="slider-label">
              <span>Frame Hairline</span>
              <span className="num">{innerBorder} px</span>
            </div>
            <input
              type="range"
              min="0"
              max="6"
              step="1"
              value={innerBorder}
              onChange={(e) => onChangeInnerBorder(parseInt(e.target.value, 10))}
            />
          </label>
        </div>
      </section>

      {/* SECTION 3: STUDIO SIGNATURE & LABELS */}
      <section className="insp-section">
        <div className="insp-head">
          <h2>Studio Signature & Labels</h2>
        </div>

        <div className="insp-stack">
          <div className="seg-control">
            {[
              { id: 'off', label: 'Off' },
              { id: 'bottom', label: 'Footer' },
              { id: 'top', label: 'Header' },
              { id: 'corner', label: 'Corner' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={branding.placement === opt.id ? 'active' : ''}
                onClick={() => onChangeBranding({ ...branding, placement: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {branding.placement !== 'off' && (
            <>
              <input
                type="text"
                className="text-input"
                value={branding.title}
                placeholder="Studio name or title (EN / မြန်မာ)"
                onChange={(e) => onChangeBranding({ ...branding, title: e.target.value })}
              />
              {branding.placement !== 'corner' && (
                <input
                  type="text"
                  className="text-input"
                  value={branding.subtitle}
                  placeholder="Subtitle · phone · collection"
                  onChange={(e) => onChangeBranding({ ...branding, subtitle: e.target.value })}
                />
              )}
              <div className="seg-control compact">
                <button
                  type="button"
                  className={branding.fontStyle === 'editorial' ? 'active' : ''}
                  onClick={() => onChangeBranding({ ...branding, fontStyle: 'editorial' })}
                >
                  Editorial Serif
                </button>
                <button
                  type="button"
                  className={branding.fontStyle === 'clean' ? 'active' : ''}
                  onClick={() => onChangeBranding({ ...branding, fontStyle: 'clean' })}
                >
                  Clean Sans
                </button>
              </div>
            </>
          )}

          {/* Before / After pills toggle */}
          <div className="toggle-row">
            <span>Before / After Labels</span>
            <button
              type="button"
              role="switch"
              aria-checked={beforeAfterLabels.enabled}
              className={`switch ${beforeAfterLabels.enabled ? 'on' : ''}`}
              onClick={() =>
                onChangeBeforeAfter({ ...beforeAfterLabels, enabled: !beforeAfterLabels.enabled })
              }
            />
          </div>

          {beforeAfterLabels.enabled && (
            <div className="ba-inputs">
              <input
                type="text"
                className="text-input"
                value={beforeAfterLabels.beforeText}
                placeholder="BEFORE"
                onChange={(e) =>
                  onChangeBeforeAfter({ ...beforeAfterLabels, beforeText: e.target.value })
                }
              />
              <input
                type="text"
                className="text-input"
                value={beforeAfterLabels.afterText}
                placeholder="AFTER"
                onChange={(e) =>
                  onChangeBeforeAfter({ ...beforeAfterLabels, afterText: e.target.value })
                }
              />
              <div className="ba-quick-lang">
                <button
                  type="button"
                  className="chip-mini"
                  onClick={() =>
                    onChangeBeforeAfter({
                      ...beforeAfterLabels,
                      beforeText: 'BEFORE',
                      afterText: 'AFTER',
                    })
                  }
                >
                  EN
                </button>
                <button
                  type="button"
                  className="chip-mini"
                  onClick={() =>
                    onChangeBeforeAfter({
                      ...beforeAfterLabels,
                      beforeText: 'မပြင်ခင်',
                      afterText: 'ပြင်ပြီး',
                    })
                  }
                >
                  မြန်မာ
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 4: SAVED STUDIO STYLE PRESETS */}
      <section className="insp-section">
        <div className="insp-head">
          <h2>Style Presets</h2>
          <button
            type="button"
            className="link-action"
            onClick={() => setSavingPreset((v) => !v)}
          >
            <PlusIcon size={12} /> Save
          </button>
        </div>

        {savingPreset && (
          <form className="preset-form" onSubmit={handleCreatePreset}>
            <input
              type="text"
              className="text-input"
              placeholder="e.g. Pre-Wedding Cream"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              autoFocus
            />
            <button type="submit" className="btn-accent-soft">
              Save
            </button>
          </form>
        )}

        <div className="preset-list">
          {stylePresets.map((preset) => (
            <div key={preset.id} className="preset-item">
              <button
                type="button"
                className="preset-apply"
                onClick={() => onApplyPreset(preset)}
              >
                <span
                  className="preset-dot"
                  style={{ backgroundColor: preset.background }}
                />
                <span className="preset-name">{preset.name}</span>
              </button>
              {!preset.builtIn && (
                <button
                  type="button"
                  className="preset-del"
                  aria-label={`Delete ${preset.name}`}
                  onClick={() => onDeletePreset(preset.id)}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </aside>
  )
}
