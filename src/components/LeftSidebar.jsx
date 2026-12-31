import React, { useMemo, useRef, useState } from 'react'
import { TILE_RATIOS } from '../data/formats'
import { QUICK_SEAMLESS_PICKS, TEMPLATES, TEMPLATE_FILTERS } from '../data/templates'
import { extractDroppedItems, groupDirectoryInputFiles } from '../lib/folderDrop'
import TemplateThumb from './TemplateThumb'
import {
  FolderIcon,
  FolderPlusIcon,
  GridIcon,
  ImageIcon,
  LayersIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
} from './Icons'

export default function LeftSidebar({
  activeTab,
  onChangeTab,
  folders,
  activeFolderId,
  onSelectFolder,
  onCreateFolder,
  onDeleteFolder,
  photos,
  usedPhotoIds,
  usedOnCurrentPageIds,
  template,
  format,
  formatId,
  importProgress,
  isDesktop,
  isIOS,
  onSelectFormat,
  onPickNativeFolders,
  onImportFolderGroups,
  onUploadFiles,
  onLoadSamples,
  onPhotoClick,
  onDeletePhoto,
  onClearFolderPhotos,
  onSmartFill,
  onAutoPagesFromFolder,
  onSelectTemplate,
  isOpenMobile,
  onCloseMobile,
}) {
  const [filter, setFilter] = useState('all')
  const [dropActive, setDropActive] = useState(false)
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const fileInputRef = useRef(null)
  const folderInputRef = useRef(null)

  const filteredTemplates = useMemo(() => {
    if (filter === 'all') return TEMPLATES
    return TEMPLATES.filter(
      (t) => t.category === filter || (t.tags && t.tags.includes(filter))
    )
  }, [filter])

  const visiblePhotos = useMemo(() => {
    if (activeFolderId === 'all') return photos
    return photos.filter((p) => p.folderId === activeFolderId)
  }, [photos, activeFolderId])

  const photoCountByFolder = useMemo(() => {
    const counts = {}
    for (const p of photos) {
      counts[p.folderId] = (counts[p.folderId] || 0) + 1
    }
    return counts
  }, [photos])

  const handleFiles = (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'))
    if (files.length > 0) {
      onUploadFiles(files, null, activeFolderId === 'all' ? null : activeFolderId)
    }
  }

  const handleAddFolderClick = () => {
    if (isDesktop && onPickNativeFolders) {
      onPickNativeFolders()
    } else if (isIOS) {
      setCreatingFolder(true)
    } else {
      folderInputRef.current?.click()
    }
  }

  const handleDropZoneDrop = async (e) => {
    e.preventDefault()
    setDropActive(false)
    const { folders: droppedFolders, looseFiles } = await extractDroppedItems(e.dataTransfer)
    if (droppedFolders.length > 0) {
      onImportFolderGroups(droppedFolders)
    }
    if (looseFiles.length > 0) {
      onUploadFiles(looseFiles, null, activeFolderId === 'all' ? null : activeFolderId)
    }
  }

  const handleNewFolderSubmit = (e) => {
    e.preventDefault()
    if (!newFolderName.trim()) return
    onCreateFolder(newFolderName.trim())
    setNewFolderName('')
    setCreatingFolder(false)
  }

  const activeFolderObj = folders.find((f) => f.id === activeFolderId)

  return (
    <aside className={`left-rail ${isOpenMobile ? 'mobile-open' : ''}`}>
      <div className="rail-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'photos'}
          className={`rail-tab ${activeTab === 'photos' ? 'active' : ''}`}
          onClick={() => onChangeTab('photos')}
        >
          <ImageIcon size={15} />
          <span>Photos</span>
          {photos.length > 0 && <em className="tab-count">{photos.length}</em>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'templates'}
          className={`rail-tab ${activeTab === 'templates' ? 'active' : ''}`}
          onClick={() => onChangeTab('templates')}
        >
          <GridIcon size={15} />
          <span>Templates</span>
        </button>
      </div>

      {activeTab === 'photos' ? (
        <div className="rail-body">
          {/* Hidden inputs for files & web folder upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              handleFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            accept="image/*"
            multiple
            webkitdirectory=""
            directory=""
            hidden
            onChange={(e) => {
              const groups = groupDirectoryInputFiles(e.target.files)
              if (groups.length > 0) onImportFolderGroups(groups)
              e.target.value = ''
            }}
          />

          {/* Primary Import Actions: Add Folder + Add Photos */}
          <div className="import-action-row">
            <button
              type="button"
              className="btn-accent-soft"
              onClick={handleAddFolderClick}
              title="Import one or more photo folders"
            >
              <FolderPlusIcon size={15} />
              <span>Add Folder</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => fileInputRef.current?.click()}
              title="Add individual photos"
            >
              <UploadIcon size={14} />
              <span>Add Photos</span>
            </button>
          </div>

          {/* Drag-and-drop Zone (supports dropping entire folders too) */}
          <div
            className={`upload-dropzone compact ${dropActive ? 'active' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDropActive(true)
            }}
            onDragLeave={() => setDropActive(false)}
            onDrop={handleDropZoneDrop}
          >
            <div className="dz-sub">
              {importProgress
                ? `Generating previews (${importProgress.done}/${importProgress.total})…`
                : 'Drop folders or JPG / PNG / WebP here'}
            </div>
          </div>

          {/* Folder Tabs / Organizer */}
          <div className="folder-section">
            <div className="folder-header">
              <span>Folders</span>
              <button
                type="button"
                className="link-action"
                onClick={() => setCreatingFolder((v) => !v)}
              >
                <PlusIcon size={12} /> New
              </button>
            </div>

            {creatingFolder && (
              <form className="preset-form" onSubmit={handleNewFolderSubmit}>
                <input
                  type="text"
                  className="text-input"
                  placeholder="e.g. Bride Solo, Set 1..."
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn-accent-soft">
                  Add
                </button>
              </form>
            )}

            <div className="folder-pills">
              <button
                type="button"
                className={`folder-pill ${activeFolderId === 'all' ? 'active' : ''}`}
                onClick={() => onSelectFolder('all')}
              >
                <span className="fp-name">All</span>
                <span className="fp-count">{photos.length}</span>
              </button>

              {folders.map((folder) => {
                const count = photoCountByFolder[folder.id] || 0
                const isActive = activeFolderId === folder.id
                return (
                  <div key={folder.id} className={`folder-pill-wrap ${isActive ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="folder-pill-main"
                      onClick={() => onSelectFolder(folder.id)}
                      title={folder.name}
                    >
                      <FolderIcon size={12} />
                      <span className="fp-name">{folder.name}</span>
                      <span className="fp-count">{count}</span>
                    </button>
                    <button
                      type="button"
                      className="fp-del"
                      aria-label={`Remove folder ${folder.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeleteFolder(folder.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {visiblePhotos.length > 0 ? (
            <>
              <div className="tray-actions">
                <button
                  type="button"
                  className="btn-accent-soft"
                  onClick={() => {
                    onSmartFill(visiblePhotos)
                    onCloseMobile()
                  }}
                  title={`Fill current page from ${activeFolderObj ? activeFolderObj.name : 'All'}`}
                >
                  <SparklesIcon size={14} />
                  <span>Fill Page ({template.count})</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onAutoPagesFromFolder(visiblePhotos, activeFolderObj?.name)
                    onCloseMobile()
                  }}
                  title="Auto-create multiple pages for all photos in this folder"
                >
                  <LayersIcon size={14} />
                  <span>Auto Pages</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost-icon"
                  onClick={() => onClearFolderPhotos(activeFolderId)}
                  title={activeFolderObj ? `Clear ${activeFolderObj.name}` : 'Clear all photos'}
                >
                  <TrashIcon size={14} />
                </button>
              </div>

              <div className="photo-grid">
                {visiblePhotos.map((photo) => {
                  const usedHere = usedOnCurrentPageIds.has(photo.id)
                  const usedAny = usedPhotoIds.has(photo.id)
                  const orientLabel =
                    photo.orientation === 'portrait'
                      ? 'P'
                      : photo.orientation === 'landscape'
                        ? 'L'
                        : 'S'
                  return (
                    <div
                      key={photo.id}
                      className={`photo-card ${usedHere ? 'used' : usedAny ? 'used-other' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-ws-photo', photo.id)
                        e.dataTransfer.effectAllowed = 'copy'
                      }}
                      onClick={() => onPhotoClick(photo.id)}
                      title={`${photo.name} (${photo.width}×${photo.height})`}
                    >
                      <img
                        src={photo.thumbUrl || photo.url}
                        alt={photo.name}
                        loading="lazy"
                        decoding="async"
                      />
                      <span className="photo-orient" title={photo.orientation}>
                        {orientLabel}
                      </span>
                      {usedHere ? (
                        <span className="photo-used-dot" title="Placed on this page" />
                      ) : usedAny ? (
                        <span className="photo-used-dot other" title="Placed on another page" />
                      ) : null}
                      <button
                        type="button"
                        className="photo-remove"
                        aria-label={`Remove ${photo.name}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          onDeletePhoto(photo.id)
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <div className="tray-empty-helper">
              <p>
                {activeFolderObj
                  ? `No photos in "${activeFolderObj.name}" yet. Add photos or drop files above.`
                  : 'Add folders from your PC or load studio sample photos.'}
              </p>
              {photos.length === 0 && (
                <button
                  type="button"
                  className="btn-secondary full"
                  onClick={onLoadSamples}
                >
                  <SparklesIcon size={14} />
                  <span>Load 12 Studio Samples</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="rail-body">
          <div className="quick-seamless-box">
            <div className="qs-label">Quick Seamless (ညီညီလေး)</div>
            <div className="qs-grid">
              {QUICK_SEAMLESS_PICKS.map((pick) => (
                <button
                  key={pick.id}
                  type="button"
                  className={`qs-btn ${template.id === pick.id ? 'active' : ''}`}
                  onClick={() => {
                    onSelectTemplate(pick.id, true)
                    onCloseMobile()
                  }}
                >
                  {pick.label}
                </button>
              ))}
            </div>
            <div className="qs-sub-label">တစ်ပုံချင်း Ratio (Tile Shape)</div>
            <div className="qs-ratio-row">
              {TILE_RATIOS.filter((r) => r.mode === 'tile').map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`qs-ratio-btn ${formatId === r.id ? 'active' : ''}`}
                  onClick={() => onSelectFormat(r.id)}
                  title={r.description}
                >
                  {r.short}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-pills">
            {TEMPLATE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`filter-pill ${filter === f.id ? 'active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="template-grid">
            {filteredTemplates.map((tpl) => {
              const active = tpl.id === template.id
              return (
                <button
                  key={tpl.id}
                  type="button"
                  className={`template-card ${active ? 'active' : ''}`}
                  onClick={() => {
                    onSelectTemplate(tpl.id)
                    onCloseMobile()
                  }}
                >
                  <div className="tpl-preview-box">
                    <TemplateThumb template={tpl} formatId={formatId} />
                  </div>
                  <div className="tpl-meta">
                    <span className="tpl-name">{tpl.name}</span>
                    <span className="tpl-count">{tpl.count}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </aside>
  )
}
