import React from 'react'
import { TEMPLATES } from '../data/templates'
import { CopyIcon, PlusIcon, TrashIcon } from './Icons'

export default function PageStrip({
  pages,
  activePageId,
  photosById,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onPrevPage,
  onNextPage,
}) {
  const activeIdx = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  )

  return (
    <div className="page-strip" role="region" aria-label="Collage pages">
      <div className="page-nav-controls">
        <button
          type="button"
          className="page-nav-btn"
          disabled={activeIdx <= 0}
          onClick={onPrevPage}
          title="Previous page (Alt+Left)"
        >
          ‹ Prev
        </button>
        <span className="page-counter">
          Page {activeIdx + 1} / {pages.length}
        </span>
        <button
          type="button"
          className="page-nav-btn"
          disabled={activeIdx >= pages.length - 1}
          onClick={onNextPage}
          title="Next page (Alt+Right)"
        >
          Next ›
        </button>
      </div>

      <div className="page-thumbs-scroll">
        {pages.map((page, idx) => {
          const isActive = page.id === activePageId
          const tpl = TEMPLATES.find((t) => t.id === page.templateId) || TEMPLATES[0]
          const filledCount = tpl.slots.filter((s) => page.slotData[s.id]?.photoId).length

          return (
            <div
              key={page.id}
              className={`page-thumb-card ${isActive ? 'active' : ''}`}
              onClick={() => onSelectPage(page.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelectPage(page.id)
                }
              }}
            >
              <div
                className="page-mini-canvas"
                style={{ backgroundColor: page.background || '#111110' }}
              >
                {tpl.slots.map((slot) => {
                  const pid = page.slotData[slot.id]?.photoId
                  const photo = pid ? photosById[pid] : null
                  return (
                    <div
                      key={slot.id}
                      className="page-mini-slot"
                      style={{
                        left: `${slot.x * 100}%`,
                        top: `${slot.y * 100}%`,
                        width: `${slot.w * 100}%`,
                        height: `${slot.h * 100}%`,
                      }}
                    >
                      {photo ? (
                        <img src={photo.thumbUrl || photo.url} alt="" draggable={false} decoding="async" />
                      ) : (
                        <span className="page-mini-empty" />
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="page-thumb-footer">
                <span className="page-thumb-num">
                  {idx + 1} · {filledCount}/{tpl.count}
                </span>
                <div className="page-thumb-actions">
                  <button
                    type="button"
                    className="pt-act"
                    title="Duplicate page"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDuplicatePage(page.id)
                    }}
                  >
                    <CopyIcon size={11} />
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      className="pt-act danger"
                      title="Delete page"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeletePage(page.id)
                      }}
                    >
                      <TrashIcon size={11} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}

        <button
          type="button"
          className="add-page-card"
          onClick={onAddPage}
          title="Add new page (Canva style)"
        >
          <PlusIcon size={18} />
          <span>Add Page</span>
        </button>
      </div>
    </div>
  )
}
