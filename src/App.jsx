import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_BRANDING, DEFAULT_STYLE_PRESETS, FORMATS, resolveCanvasFormat } from './data/formats'
import { TEMPLATES } from './data/templates'
import { matchPhotosToSlots } from './lib/faceFit'
import { computeFaceSafeOffsets, computeLayout } from './lib/geometry'
import { createStudioSamplePhotos } from './lib/samplePhotos'
import { exportCollageBlob } from './lib/exportCanvas'
import { sortNamesNaturally } from './lib/folderDrop'
import {
  createFastPhotoFromFile,
  createFastPhotoFromNative,
  ensureCanvasPreviewUrl,
  mapWithConcurrency,
  revokePhotoUrls,
} from './lib/photoLoader'
import {
  canUseWebFileShare,
  getPlatformMode,
  isIOSDevice,
  pickNativeFolders,
  saveExportedPagesToAndroidGallery,
  shareExportedPagesOnAndroid,
  shareExportedPagesViaIOS,
} from './lib/nativeBridge'
import CollageStage from './components/CollageStage'
import PageStrip from './components/PageStrip'
import LeftSidebar from './components/LeftSidebar'
import RightInspector from './components/RightInspector'
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  FaceFrameIcon,
  FolderIcon,
  GridIcon,
  ImageIcon,
  PlusIcon,
  RedoIcon,
  ShuffleIcon,
  SlidersIcon,
  SparklesIcon,
  UndoIcon,
} from './components/Icons'

const STORAGE_PRESETS_KEY = 'ws-collage-studio-presets-v1'

let pageSeq = 1
function createPage(overrides = {}) {
  const id = `page-${Date.now()}-${pageSeq++}`
  return {
    id,
    formatId: 'tile-1x1',
    templateId: 'nine-equal-3x3',
    slotData: {},
    background: '#111110',
    padding: 0,
    gap: 0,
    radius: 0,
    innerBorder: 0,
    edgeBlend: 0,
    branding: { ...DEFAULT_BRANDING },
    beforeAfterLabels: {
      enabled: false,
      beforeText: 'BEFORE',
      afterText: 'AFTER',
    },
    ...overrides,
  }
}

function createInitialDeck() {
  const first = createPage()
  return {
    pages: [first],
    activePageId: first.id,
  }
}

function loadSavedPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS_KEY)
    if (!raw) return DEFAULT_STYLE_PRESETS
    const custom = JSON.parse(raw)
    if (!Array.isArray(custom)) return DEFAULT_STYLE_PRESETS
    return [...DEFAULT_STYLE_PRESETS, ...custom]
  } catch {
    return DEFAULT_STYLE_PRESETS
  }
}

export default function App() {
  const platformMode = getPlatformMode() // 'desktop' | 'android' | 'web'
  const desktopApi = typeof window !== 'undefined' ? window.wsDesktop : null
  const isDesktop = platformMode === 'desktop'
  const isAndroid = platformMode === 'android'
  const isIOS = platformMode === 'web' && isIOSDevice()
  const supportsIOSShare = isIOS && canUseWebFileShare()
  const hasNativeFolderPicker = isDesktop || isAndroid

  const [deck, setDeck] = useState(createInitialDeck)
  const [history, setHistory] = useState({ past: [], future: [] })
  const [folders, setFolders] = useState([])
  const [activeFolderId, setActiveFolderId] = useState('all')
  const [photos, setPhotos] = useState([])
  const [leftTab, setLeftTab] = useState('templates')
  const [selectedSlotId, setSelectedSlotId] = useState(null)
  const [swapSourceSlotId, setSwapSourceSlotId] = useState(null)
  const [showSafeGuides, setShowSafeGuides] = useState(true)
  const [lightTable, setLightTable] = useState(false)
  const [stylePresets, setStylePresets] = useState(loadSavedPresets)
  const [importProgress, setImportProgress] = useState(null) // { done, total } | null

  // Export panel state
  const [exportOpen, setExportOpen] = useState(false)
  const [exportScope, setExportScope] = useState('current') // 'current' | 'all'
  const [exportFormat, setExportFormat] = useState('jpeg')
  const [exportScale, setExportScale] = useState(2)
  const [exporting, setExporting] = useState(false)

  // Toast feedback (with optional action button like "Open Folder")
  const [toast, setToast] = useState(null)
  const toastTimerRef = useRef(null)

  // Mobile drawers
  const [mobilePanel, setMobilePanel] = useState(null)

  // Refs for stable callbacks
  const slotFileInputRef = useRef(null)
  const pendingSlotForFileRef = useRef(null)
  const deckRef = useRef(deck)
  deckRef.current = deck
  const foldersRef = useRef(folders)
  foldersRef.current = folders
  const photosRef = useRef(photos)
  photosRef.current = photos
  const preDragSnapshotRef = useRef(null)

  const showToast = useCallback((message, action = null) => {
    setToast({ message, action })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), action ? 5200 : 2800)
  }, [])

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        revokePhotoUrls(p)
      }
    }
  }, [])

  // Active page derived from deck
  const doc = useMemo(
    () => deck.pages.find((p) => p.id === deck.activePageId) || deck.pages[0],
    [deck]
  )
  const docRef = useRef(doc)
  docRef.current = doc

  const template = useMemo(
    () => TEMPLATES.find((t) => t.id === doc.templateId) || TEMPLATES[0],
    [doc.templateId]
  )

  const format = useMemo(
    () => resolveCanvasFormat(doc.formatId, template),
    [doc.formatId, template]
  )

  const photosById = useMemo(() => {
    const map = {}
    for (const p of photos) map[p.id] = p
    return map
  }, [photos])

  const usedOnCurrentPageIds = useMemo(() => {
    const set = new Set()
    for (const slot of template.slots) {
      const pid = doc.slotData[slot.id]?.photoId
      if (pid) set.add(pid)
    }
    return set
  }, [doc.slotData, template.slots])

  // Lazily upgrade photos placed on the active page to crisp ~1200px screen previews
  useEffect(() => {
    let cancelled = false
    const idsToUpgrade = Array.from(usedOnCurrentPageIds).filter((pid) => {
      const p = photosById[pid]
      return p && !p.isSample && p.url === p.thumbUrl && (p.file || p.docUri)
    })
    if (!idsToUpgrade.length) return

    ;(async () => {
      const upgrades = {}
      for (const pid of idsToUpgrade) {
        if (cancelled) return
        const p = photosById[pid]
        if (!p) continue
        const nextUrl = await ensureCanvasPreviewUrl(p)
        if (nextUrl && nextUrl !== p.url) {
          upgrades[pid] = nextUrl
        }
      }
      if (!cancelled && Object.keys(upgrades).length > 0) {
        setPhotos((prev) =>
          prev.map((p) => (upgrades[p.id] ? { ...p, url: upgrades[p.id] } : p))
        )
      }
    })()

    return () => {
      cancelled = true
    }
  }, [usedOnCurrentPageIds, photosById])

  const usedPhotoIds = useMemo(() => {
    const set = new Set()
    for (const page of deck.pages) {
      for (const val of Object.values(page.slotData || {})) {
        if (val?.photoId) set.add(val.photoId)
      }
    }
    return set
  }, [deck.pages])

  // Mutate entire deck with Undo history
  const mutateDeck = useCallback((updater, recordHistory = true) => {
    setDeck((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      if (next === prev) return prev
      if (recordHistory) {
        setHistory((h) => ({
          past: [...h.past.slice(-39), prev],
          future: [],
        }))
      }
      return next
    })
  }, [])

  // Mutate only the currently active page
  const mutateDoc = useCallback(
    (updater, recordHistory = true) => {
      mutateDeck((prevDeck) => {
        const idx = prevDeck.pages.findIndex((p) => p.id === prevDeck.activePageId)
        if (idx === -1) return prevDeck
        const current = prevDeck.pages[idx]
        const nextPage = typeof updater === 'function' ? updater(current) : updater
        if (nextPage === current) return prevDeck
        const nextPages = [...prevDeck.pages]
        nextPages[idx] = nextPage
        return { ...prevDeck, pages: nextPages }
      }, recordHistory)
    },
    [mutateDeck]
  )

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h
      const previous = h.past[h.past.length - 1]
      const current = deckRef.current
      setDeck(previous)
      return {
        past: h.past.slice(0, -1),
        future: [current, ...h.future.slice(0, 39)],
      }
    })
    setSwapSourceSlotId(null)
  }, [])

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h
      const next = h.future[0]
      const current = deckRef.current
      setDeck(next)
      return {
        past: [...h.past.slice(-39), current],
        future: h.future.slice(1),
      }
    })
    setSwapSourceSlotId(null)
  }, [])

  const buildFaceSafeSlotEntry = useCallback((photo, slotPx, existingTransform = {}) => {
    const baseTransform = {
      zoom: existingTransform.zoom ?? 1,
      rotation: existingTransform.rotation ?? 0,
      flipX: existingTransform.flipX ?? false,
      flipY: existingTransform.flipY ?? false,
    }
    const offsets = computeFaceSafeOffsets({
      slotW: slotPx.w,
      slotH: slotPx.h,
      imgW: photo.width,
      imgH: photo.height,
      focalX: photo.focalX,
      focalY: photo.focalY,
      transform: baseTransform,
    })
    return {
      photoId: photo.id,
      ...baseTransform,
      offsetX: offsets.offsetX,
      offsetY: offsets.offsetY,
    }
  }, [])

  const getComputedSlots = useCallback((targetPage) => {
    const tpl = TEMPLATES.find((t) => t.id === targetPage.templateId) || TEMPLATES[0]
    const fmt = resolveCanvasFormat(targetPage.formatId, tpl)
    return computeLayout({
      canvasW: fmt.width,
      canvasH: fmt.height,
      template: tpl,
      paddingPct: targetPage.padding,
      gapPct: targetPage.gap,
      branding: targetPage.branding,
    }).slots
  }, [])

  // --- CANVA-STYLE MULTI-PAGE ACTIONS ---
  const handleSelectPage = useCallback((pageId) => {
    setDeck((prev) => (prev.activePageId === pageId ? prev : { ...prev, activePageId: pageId }))
    setSelectedSlotId(null)
    setSwapSourceSlotId(null)
  }, [])

  const handleAddPage = useCallback(() => {
    const cur = docRef.current
    const blank = createPage({
      formatId: cur.formatId,
      templateId: cur.templateId,
      background: cur.background,
      padding: cur.padding,
      gap: cur.gap,
      radius: cur.radius,
      innerBorder: cur.innerBorder,
      edgeBlend: cur.edgeBlend,
      branding: { ...cur.branding },
      beforeAfterLabels: { ...cur.beforeAfterLabels },
      slotData: {},
    })
    mutateDeck((prev) => {
      const idx = prev.pages.findIndex((p) => p.id === prev.activePageId)
      const insertAt = idx >= 0 ? idx + 1 : prev.pages.length
      const nextPages = [...prev.pages]
      nextPages.splice(insertAt, 0, blank)
      return { pages: nextPages, activePageId: blank.id }
    }, true)
    setSelectedSlotId(null)
    setSwapSourceSlotId(null)
    showToast('Added new page')
  }, [mutateDeck, showToast])

  const handleDuplicatePage = useCallback(
    (pageId) => {
      mutateDeck((prev) => {
        const idx = prev.pages.findIndex((p) => p.id === pageId)
        if (idx === -1) return prev
        const src = prev.pages[idx]
        const copy = createPage({
          ...src,
          id: undefined,
          branding: { ...src.branding },
          beforeAfterLabels: { ...src.beforeAfterLabels },
          slotData: JSON.parse(JSON.stringify(src.slotData || {})),
        })
        const nextPages = [...prev.pages]
        nextPages.splice(idx + 1, 0, copy)
        return { pages: nextPages, activePageId: copy.id }
      }, true)
      showToast('Duplicated page')
    },
    [mutateDeck, showToast]
  )

  const handleDeletePage = useCallback(
    (pageId) => {
      mutateDeck((prev) => {
        if (prev.pages.length <= 1) return prev
        const idx = prev.pages.findIndex((p) => p.id === pageId)
        if (idx === -1) return prev
        const nextPages = prev.pages.filter((p) => p.id !== pageId)
        const nextActive =
          prev.activePageId === pageId
            ? nextPages[Math.max(0, idx - 1)].id
            : prev.activePageId
        return { pages: nextPages, activePageId: nextActive }
      }, true)
      setSelectedSlotId(null)
    },
    [mutateDeck]
  )

  const handlePrevPage = useCallback(() => {
    const curDeck = deckRef.current
    const idx = curDeck.pages.findIndex((p) => p.id === curDeck.activePageId)
    if (idx > 0) handleSelectPage(curDeck.pages[idx - 1].id)
  }, [handleSelectPage])

  const handleNextPage = useCallback(() => {
    const curDeck = deckRef.current
    const idx = curDeck.pages.findIndex((p) => p.id === curDeck.activePageId)
    if (idx >= 0 && idx < curDeck.pages.length - 1) {
      handleSelectPage(curDeck.pages[idx + 1].id)
    }
  }, [handleSelectPage])

  // --- FOLDER MANAGEMENT ---
  const ensureFolder = useCallback((name) => {
    const existing = foldersRef.current.find(
      (f) => f.name.toLowerCase() === name.toLowerCase()
    )
    if (existing) return existing.id
    const newFolder = {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
    }
    const nextFolders = [...foldersRef.current, newFolder]
    foldersRef.current = nextFolders
    setFolders(nextFolders)
    return newFolder.id
  }, [])

  const handleCreateFolder = useCallback(
    (name) => {
      const id = ensureFolder(name)
      setActiveFolderId(id)
      showToast(`Created folder "${name}"`)
    },
    [ensureFolder, showToast]
  )

  const handleDeleteFolder = useCallback(
    (folderId) => {
      const removedIds = new Set(
        photosRef.current.filter((p) => p.folderId === folderId).map((p) => p.id)
      )
      for (const p of photosRef.current) {
        if (p.folderId === folderId) revokePhotoUrls(p)
      }
      setFolders((prev) => prev.filter((f) => f.id !== folderId))
      setPhotos((prev) => prev.filter((p) => p.folderId !== folderId))
      if (activeFolderId === folderId) setActiveFolderId('all')

      if (removedIds.size > 0) {
        mutateDeck((prev) => ({
          ...prev,
          pages: prev.pages.map((page) => {
            const nextSlotData = { ...page.slotData }
            let changed = false
            for (const [sid, val] of Object.entries(nextSlotData)) {
              if (removedIds.has(val?.photoId)) {
                delete nextSlotData[sid]
                changed = true
              }
            }
            return changed ? { ...page, slotData: nextSlotData } : page
          }),
        }), true)
      }
    },
    [activeFolderId, mutateDeck]
  )

  // --- SMART FILL & AUTO-PAGES FROM FOLDER ---
  const getActivePhotoPool = useCallback(() => {
    if (activeFolderId === 'all') return photosRef.current
    return photosRef.current.filter((p) => p.folderId === activeFolderId)
  }, [activeFolderId])

  const runSmartFill = useCallback(
    (sourcePhotos = null, targetPage = docRef.current) => {
      const pool = sourcePhotos || getActivePhotoPool()
      if (!pool.length) {
        showToast('Add photos or a folder first to fill the page')
        return
      }
      const computedSlots = getComputedSlots(targetPage)
      const matched = matchPhotosToSlots(pool, computedSlots)
      const nextSlotData = {}
      for (const slot of computedSlots) {
        const photo = matched[slot.id]
        if (photo) {
          nextSlotData[slot.id] = buildFaceSafeSlotEntry(photo, slot.px)
        }
      }
      mutateDoc((prev) => ({ ...prev, slotData: nextSlotData }), true)
      showToast('Filled page with Face-Safe Fit')
    },
    [getActivePhotoPool, getComputedSlots, buildFaceSafeSlotEntry, mutateDoc, showToast]
  )

  // Canva-style Auto-Pages: splits all photos in the selected folder into sequential pages!
  const handleAutoPagesFromFolder = useCallback(
    (folderPhotos, folderName) => {
      if (!folderPhotos || !folderPhotos.length) {
        showToast('No photos in this folder')
        return
      }
      const cur = docRef.current
      const computedSlots = getComputedSlots(cur)
      const perPage = computedSlots.length
      const chunks = []
      for (let i = 0; i < folderPhotos.length; i += perPage) {
        chunks.push(folderPhotos.slice(i, i + perPage))
      }

      const generatedPages = chunks.map((chunk) => {
        const slotData = {}
        computedSlots.forEach((slot, idx) => {
          const photo = chunk[idx]
          if (photo) {
            slotData[slot.id] = buildFaceSafeSlotEntry(photo, slot.px)
          }
        })
        return createPage({
          formatId: cur.formatId,
          templateId: cur.templateId,
          background: cur.background,
          padding: cur.padding,
          gap: cur.gap,
          radius: cur.radius,
          innerBorder: cur.innerBorder,
          edgeBlend: cur.edgeBlend,
          branding: { ...cur.branding },
          beforeAfterLabels: { ...cur.beforeAfterLabels },
          slotData,
        })
      })

      mutateDeck((prev) => {
        // If current page is completely empty, replace it with the first generated page
        const curPage = prev.pages.find((p) => p.id === prev.activePageId)
        const curIsEmpty = curPage && Object.keys(curPage.slotData || {}).length === 0
        if (curIsEmpty) {
          const others = prev.pages.filter((p) => p.id !== curPage.id)
          const idx = prev.pages.findIndex((p) => p.id === curPage.id)
          others.splice(idx, 0, ...generatedPages)
          return { pages: others, activePageId: generatedPages[0].id }
        }
        return {
          pages: [...prev.pages, ...generatedPages],
          activePageId: generatedPages[0].id,
        }
      }, true)

      showToast(
        `Created ${generatedPages.length} page${generatedPages.length > 1 ? 's' : ''} from ${
          folderName || 'folder'
        }`
      )
    },
    [getComputedSlots, buildFaceSafeSlotEntry, mutateDeck, showToast]
  )

  // --- FAST PREVIEW PHOTO & FOLDER IMPORT (Concurrent Thumbnail Stream) ---
  const handleImportFolderGroups = useCallback(
    async (groups) => {
      if (!groups || !groups.length) return
      const queue = []
      let lastFolderId = null

      for (const group of groups) {
        const fid = ensureFolder(group.name)
        lastFolderId = fid
        const sortedFiles = [...group.files].sort((a, b) => sortNamesNaturally(a.name, b.name))
        for (const file of sortedFiles) {
          queue.push({ file, fid })
        }
      }

      if (!queue.length) return
      if (lastFolderId) setActiveFolderId(lastFolderId)
      setLeftTab('photos')
      setImportProgress({ done: 0, total: queue.length })

      let doneCount = 0
      const pendingBatch = []
      const flushBatch = () => {
        if (!pendingBatch.length) return
        const chunk = pendingBatch.splice(0, pendingBatch.length)
        setPhotos((prev) => {
          const next = [...prev, ...chunk]
          photosRef.current = next
          return next
        })
      }

      const allNewPhotos = await mapWithConcurrency(
        queue,
        6,
        ({ file, fid }) => createFastPhotoFromFile(file, fid),
        (item) => {
          doneCount++
          pendingBatch.push(item)
          if (pendingBatch.length >= 4 || doneCount === queue.length) {
            flushBatch()
            setImportProgress({ done: doneCount, total: queue.length })
          }
        }
      )
      flushBatch()
      setImportProgress(null)

      if (!allNewPhotos.length) return

      const curPage = docRef.current
      const computedSlots = getComputedSlots(curPage)
      const hasAnyPlaced = computedSlots.some((s) => curPage.slotData[s.id]?.photoId)
      if (!hasAnyPlaced) {
        const firstFolderPhotos = allNewPhotos.filter((p) => p.folderId === lastFolderId)
        runSmartFill(firstFolderPhotos.length ? firstFolderPhotos : allNewPhotos, curPage)
      }

      showToast(
        `Loaded ${groups.length} folder${groups.length > 1 ? 's' : ''} (${allNewPhotos.length} fast previews)`
      )
    },
    [ensureFolder, getComputedSlots, runSmartFill, showToast]
  )

  // Native multi-folder picker (Electron OS native thumbnails OR Android BitmapFactory subsampled previews!)
  const handlePickNativeFolders = useCallback(async () => {
    try {
      const result = await pickNativeFolders()
      if (!result || !result.length) return

      const queue = []
      let lastFolderId = null

      for (const folder of result) {
        const fid = ensureFolder(folder.name)
        lastFolderId = fid
        for (const file of folder.files) {
          queue.push({ file, fid })
        }
      }

      if (!queue.length) {
        showToast('No supported images found in selected folder')
        return
      }

      if (lastFolderId) setActiveFolderId(lastFolderId)
      setLeftTab('photos')
      setImportProgress({ done: 0, total: queue.length })

      let doneCount = 0
      const pendingBatch = []
      const flushBatch = () => {
        if (!pendingBatch.length) return
        const chunk = pendingBatch.splice(0, pendingBatch.length)
        setPhotos((prev) => {
          const next = [...prev, ...chunk]
          photosRef.current = next
          return next
        })
      }

      const allNewPhotos = await mapWithConcurrency(
        queue,
        8,
        ({ file, fid }) =>
          createFastPhotoFromNative({
            name: file.name,
            folderId: fid,
            thumbUrl: file.thumbUrl || file.url,
            previewUrl: file.previewUrl || file.url,
            fullUrl: file.fullUrl || file.url,
            docUri: file.docUri,
            width: file.width,
            height: file.height,
          }),
        (item) => {
          doneCount++
          pendingBatch.push(item)
          if (pendingBatch.length >= 6 || doneCount === queue.length) {
            flushBatch()
            setImportProgress({ done: doneCount, total: queue.length })
          }
        }
      )
      flushBatch()
      setImportProgress(null)

      if (!allNewPhotos.length) return

      const curPage = docRef.current
      const computedSlots = getComputedSlots(curPage)
      const hasAnyPlaced = computedSlots.some((s) => curPage.slotData[s.id]?.photoId)
      if (!hasAnyPlaced) {
        const firstFolderPhotos = allNewPhotos.filter((p) => p.folderId === lastFolderId)
        runSmartFill(firstFolderPhotos.length ? firstFolderPhotos : allNewPhotos, curPage)
      }

      showToast(
        `Loaded ${result.length} folder${result.length > 1 ? 's' : ''} (${allNewPhotos.length} previews)`
      )
    } catch {
      setImportProgress(null)
      showToast('Could not open folder — try Add Photos instead')
    }
  }, [ensureFolder, getComputedSlots, runSmartFill, showToast])

  const handleUploadFiles = useCallback(
    async (files, targetSlotId = null, preferredFolderId = null) => {
      const valid = files
        .filter((f) => f.type.startsWith('image/'))
        .sort((a, b) => sortNamesNaturally(a.name, b.name))
      if (!valid.length) return

      const folderId =
        preferredFolderId ||
        (activeFolderId !== 'all' ? activeFolderId : ensureFolder('Studio Photos'))

      setImportProgress({ done: 0, total: valid.length })
      let doneCount = 0
      const loaded = await mapWithConcurrency(
        valid,
        6,
        (file) => createFastPhotoFromFile(file, folderId),
        () => {
          doneCount++
          setImportProgress({ done: doneCount, total: valid.length })
        }
      )
      setImportProgress(null)
      if (!loaded.length) return

      const nextPhotos = [...photosRef.current, ...loaded]
      photosRef.current = nextPhotos
      setPhotos(nextPhotos)

      const curDoc = docRef.current
      const computedSlots = getComputedSlots(curDoc)

      if (targetSlotId) {
        const slot = computedSlots.find((s) => s.id === targetSlotId)
        if (slot) {
          mutateDoc((prev) => {
            const nextSlotData = {
              ...prev.slotData,
              [targetSlotId]: buildFaceSafeSlotEntry(loaded[0], slot.px),
            }
            if (loaded.length > 1) {
              const emptyOthers = computedSlots.filter(
                (s) => s.id !== targetSlotId && !nextSlotData[s.id]?.photoId
              )
              loaded.slice(1).forEach((photo, idx) => {
                if (emptyOthers[idx]) {
                  nextSlotData[emptyOthers[idx].id] = buildFaceSafeSlotEntry(
                    photo,
                    emptyOthers[idx].px
                  )
                }
              })
            }
            return { ...prev, slotData: nextSlotData }
          }, true)
          setSelectedSlotId(targetSlotId)
          showToast(
            loaded.length > 1
              ? `Placed ${Math.min(loaded.length, computedSlots.length)} photos onto canvas`
              : `Placed ${loaded[0].name}`
          )
        }
        return
      }

      const hasAnyPlaced = computedSlots.some((s) => curDoc.slotData[s.id]?.photoId)
      if (!hasAnyPlaced) {
        runSmartFill(loaded, curDoc)
      } else {
        showToast(`Added ${loaded.length} photo${loaded.length > 1 ? 's' : ''}`)
      }
    },
    [activeFolderId, ensureFolder, getComputedSlots, buildFaceSafeSlotEntry, mutateDoc, runSmartFill, showToast]
  )

  const handleLoadSamples = useCallback(async () => {
    const sampleFolderId = ensureFolder('Studio Samples')
    const samples = (await createStudioSamplePhotos()).map((p) => ({
      ...p,
      folderId: sampleFolderId,
    }))
    const nextPhotos = [...photosRef.current, ...samples]
    photosRef.current = nextPhotos
    setPhotos(nextPhotos)
    setActiveFolderId(sampleFolderId)
    runSmartFill(samples, docRef.current)
    showToast('Loaded 12 studio sample photos')
  }, [ensureFolder, runSmartFill, showToast])

  // --- TEMPLATE & FORMAT SWITCHING ---
  const handleSelectTemplate = useCallback(
    (nextTemplateId, forceSeamless = false) => {
      const nextTpl = TEMPLATES.find((t) => t.id === nextTemplateId)
      if (!nextTpl) return

      mutateDoc((prev) => {
        const prevTpl = TEMPLATES.find((t) => t.id === prev.templateId) || TEMPLATES[0]
        const existingOrderedPhotos = prevTpl.slots
          .map((s) => prev.slotData[s.id]?.photoId)
          .filter((id) => id && photosById[id])
          .map((id) => photosById[id])

        const draftDoc = {
          ...prev,
          templateId: nextTemplateId,
          ...(forceSeamless
            ? { padding: 0, gap: 0, radius: 0, innerBorder: 0, edgeBlend: 0 }
            : {}),
          beforeAfterLabels: nextTpl.isBeforeAfter
            ? { ...prev.beforeAfterLabels, enabled: true }
            : prev.beforeAfterLabels,
        }

        const existingIds = new Set(existingOrderedPhotos.map((p) => p.id))
        const folderPool = getActivePhotoPool()
        const extraTrayPhotos = folderPool.filter((p) => !existingIds.has(p.id))
        const pool = [...existingOrderedPhotos, ...extraTrayPhotos]

        const nextSlots = getComputedSlots(draftDoc)
        const nextSlotData = {}
        nextSlots.forEach((slot, idx) => {
          const photo = pool[idx]
          if (photo) {
            nextSlotData[slot.id] = buildFaceSafeSlotEntry(photo, slot.px)
          }
        })

        return { ...draftDoc, slotData: nextSlotData }
      }, true)

      setSelectedSlotId(null)
      setSwapSourceSlotId(null)
    },
    [mutateDoc, photosById, getActivePhotoPool, getComputedSlots, buildFaceSafeSlotEntry]
  )

  const handleSelectFormat = useCallback(
    (nextFormatId) => {
      mutateDoc((prev) => {
        const draftDoc = { ...prev, formatId: nextFormatId }
        const nextSlots = getComputedSlots(draftDoc)
        const nextSlotData = { ...prev.slotData }
        for (const slot of nextSlots) {
          const entry = nextSlotData[slot.id]
          const photo = entry?.photoId ? photosById[entry.photoId] : null
          if (photo && entry.zoom === 1 && !entry.rotation) {
            nextSlotData[slot.id] = buildFaceSafeSlotEntry(photo, slot.px, entry)
          }
        }
        return { ...draftDoc, slotData: nextSlotData }
      }, true)
    },
    [mutateDoc, getComputedSlots, photosById, buildFaceSafeSlotEntry]
  )

  // --- SLOT MANIPULATION ---
  const placePhotoInSlot = useCallback(
    (photoId, slotId) => {
      const photo = photosById[photoId]
      if (!photo) return
      const computedSlots = getComputedSlots(docRef.current)
      const slot = computedSlots.find((s) => s.id === slotId)
      if (!slot) return
      mutateDoc(
        (prev) => ({
          ...prev,
          slotData: {
            ...prev.slotData,
            [slotId]: buildFaceSafeSlotEntry(photo, slot.px),
          },
        }),
        true
      )
      setSelectedSlotId(slotId)
    },
    [photosById, getComputedSlots, buildFaceSafeSlotEntry, mutateDoc]
  )

  const handlePhotoClickInTray = useCallback(
    (photoId) => {
      const curDoc = docRef.current
      const tpl = TEMPLATES.find((t) => t.id === curDoc.templateId) || TEMPLATES[0]
      if (selectedSlotId && tpl.slots.some((s) => s.id === selectedSlotId)) {
        placePhotoInSlot(photoId, selectedSlotId)
        return
      }
      const firstEmpty = tpl.slots.find((s) => !curDoc.slotData[s.id]?.photoId)
      const targetSlot = firstEmpty || tpl.slots[0]
      if (targetSlot) {
        placePhotoInSlot(photoId, targetSlot.id)
      }
    },
    [selectedSlotId, placePhotoInSlot]
  )

  const handleSwapSlots = useCallback(
    (slotA, slotB) => {
      if (!slotA || !slotB || slotA === slotB) return
      mutateDoc((prev) => {
        const computedSlots = getComputedSlots(prev)
        const sA = computedSlots.find((s) => s.id === slotA)
        const sB = computedSlots.find((s) => s.id === slotB)
        const entryA = prev.slotData[slotA]
        const entryB = prev.slotData[slotB]
        const nextSlotData = { ...prev.slotData }

        if (entryB?.photoId && photosById[entryB.photoId] && sA) {
          nextSlotData[slotA] = buildFaceSafeSlotEntry(photosById[entryB.photoId], sA.px)
        } else {
          delete nextSlotData[slotA]
        }

        if (entryA?.photoId && photosById[entryA.photoId] && sB) {
          nextSlotData[slotB] = buildFaceSafeSlotEntry(photosById[entryA.photoId], sB.px)
        } else {
          delete nextSlotData[slotB]
        }

        return { ...prev, slotData: nextSlotData }
      }, true)
      setSelectedSlotId(slotB)
      setSwapSourceSlotId(null)
      showToast('Swapped frames')
    },
    [mutateDoc, getComputedSlots, photosById, buildFaceSafeSlotEntry, showToast]
  )

  const handleShuffle = useCallback(() => {
    const computedSlots = getComputedSlots(docRef.current)
    const filled = computedSlots
      .map((s) => docRef.current.slotData[s.id]?.photoId)
      .filter((id) => id && photosById[id])

    if (filled.length < 2) {
      const pool = getActivePhotoPool()
      if (pool.length >= 2) {
        runSmartFill(pool, docRef.current)
      } else {
        showToast('Place at least 2 photos to shuffle')
      }
      return
    }

    const shuffled = [...filled]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    if (shuffled.every((id, idx) => id === filled[idx])) {
      shuffled.push(shuffled.shift())
    }

    mutateDoc((prev) => {
      const nextSlotData = {}
      let cursor = 0
      for (const slot of computedSlots) {
        if (prev.slotData[slot.id]?.photoId && cursor < shuffled.length) {
          const photo = photosById[shuffled[cursor++]]
          nextSlotData[slot.id] = buildFaceSafeSlotEntry(photo, slot.px)
        }
      }
      return { ...prev, slotData: nextSlotData }
    }, true)
  }, [getComputedSlots, photosById, getActivePhotoPool, runSmartFill, mutateDoc, buildFaceSafeSlotEntry, showToast])

  const handleUpdateSlotTransform = useCallback((slotId, patch, commit = false) => {
    if (!commit && !preDragSnapshotRef.current) {
      preDragSnapshotRef.current = deckRef.current
    }
    setDeck((prevDeck) => {
      const idx = prevDeck.pages.findIndex((p) => p.id === prevDeck.activePageId)
      if (idx === -1) return prevDeck
      const curPage = prevDeck.pages[idx]
      const current = curPage.slotData[slotId]
      if (!current) return prevDeck
      const nextPage = {
        ...curPage,
        slotData: {
          ...curPage.slotData,
          [slotId]: { ...current, ...patch },
        },
      }
      const nextPages = [...prevDeck.pages]
      nextPages[idx] = nextPage
      const nextDeck = { ...prevDeck, pages: nextPages }
      if (commit) {
        const baseSnapshot = preDragSnapshotRef.current || prevDeck
        preDragSnapshotRef.current = null
        setHistory((h) => ({
          past: [...h.past.slice(-39), baseSnapshot],
          future: [],
        }))
      }
      return nextDeck
    })
  }, [])

  const handleCommitHistory = useCallback(() => {
    if (preDragSnapshotRef.current) {
      const snap = preDragSnapshotRef.current
      preDragSnapshotRef.current = null
      setHistory((h) => ({
        past: [...h.past.slice(-39), snap],
        future: [],
      }))
    }
  }, [])

  const handleFaceFitSlot = useCallback(
    (slotId) => {
      const curDoc = docRef.current
      const entry = curDoc.slotData[slotId]
      const photo = entry?.photoId ? photosById[entry.photoId] : null
      if (!photo) return
      const slot = getComputedSlots(curDoc).find((s) => s.id === slotId)
      if (!slot) return

      mutateDoc(
        (prev) => ({
          ...prev,
          slotData: {
            ...prev.slotData,
            [slotId]: buildFaceSafeSlotEntry(photo, slot.px, {
              ...entry,
              zoom: Math.max(1, entry.zoom ?? 1),
            }),
          },
        }),
        true
      )
      showToast('Applied Face-Safe Fit')
    },
    [photosById, getComputedSlots, mutateDoc, buildFaceSafeSlotEntry, showToast]
  )

  const handleFaceFitAll = useCallback(() => {
    const curDoc = docRef.current
    const computedSlots = getComputedSlots(curDoc)
    let count = 0
    const nextSlotData = { ...curDoc.slotData }
    for (const slot of computedSlots) {
      const entry = nextSlotData[slot.id]
      const photo = entry?.photoId ? photosById[entry.photoId] : null
      if (photo) {
        nextSlotData[slot.id] = buildFaceSafeSlotEntry(photo, slot.px, entry)
        count++
      }
    }
    if (count > 0) {
      mutateDoc((prev) => ({ ...prev, slotData: nextSlotData }), true)
      showToast(`Face-Safe Fit applied to ${count} frame${count > 1 ? 's' : ''}`)
    }
  }, [getComputedSlots, photosById, buildFaceSafeSlotEntry, mutateDoc, showToast])

  const handleRotateSlot90 = useCallback(
    (slotId, deltaDeg) => {
      mutateDoc((prev) => {
        const entry = prev.slotData[slotId]
        if (!entry) return prev
        let nextRot = ((entry.rotation ?? 0) + deltaDeg) % 360
        if (nextRot > 180) nextRot -= 360
        if (nextRot < -180) nextRot += 360
        return {
          ...prev,
          slotData: {
            ...prev.slotData,
            [slotId]: { ...entry, rotation: nextRot },
          },
        }
      }, true)
    },
    [mutateDoc]
  )

  const handleToggleFlip = useCallback(
    (slotId, axis) => {
      mutateDoc((prev) => {
        const entry = prev.slotData[slotId]
        if (!entry) return prev
        return {
          ...prev,
          slotData: {
            ...prev.slotData,
            [slotId]: { ...entry, [axis]: !entry[axis] },
          },
        }
      }, true)
    },
    [mutateDoc]
  )

  const handleResetSlot = useCallback(
    (slotId) => {
      const curDoc = docRef.current
      const entry = curDoc.slotData[slotId]
      const photo = entry?.photoId ? photosById[entry.photoId] : null
      if (!photo) return
      const slot = getComputedSlots(curDoc).find((s) => s.id === slotId)
      if (!slot) return
      mutateDoc(
        (prev) => ({
          ...prev,
          slotData: {
            ...prev.slotData,
            [slotId]: buildFaceSafeSlotEntry(photo, slot.px, {
              zoom: 1,
              rotation: 0,
              flipX: false,
              flipY: false,
            }),
          },
        }),
        true
      )
    },
    [photosById, getComputedSlots, mutateDoc, buildFaceSafeSlotEntry]
  )

  const handleClearSlot = useCallback(
    (slotId) => {
      mutateDoc((prev) => {
        if (!prev.slotData[slotId]) return prev
        const nextSlotData = { ...prev.slotData }
        delete nextSlotData[slotId]
        return { ...prev, slotData: nextSlotData }
      }, true)
      if (selectedSlotId === slotId) setSelectedSlotId(null)
    },
    [mutateDoc, selectedSlotId]
  )

  const handleDeletePhoto = useCallback(
    (photoId) => {
      const target = photosRef.current.find((p) => p.id === photoId)
      if (target) revokePhotoUrls(target)
      setPhotos((prev) => prev.filter((p) => p.id !== photoId))
      mutateDeck((prev) => ({
        ...prev,
        pages: prev.pages.map((page) => {
          const nextSlotData = { ...page.slotData }
          let changed = false
          for (const [sid, val] of Object.entries(nextSlotData)) {
            if (val?.photoId === photoId) {
              delete nextSlotData[sid]
              changed = true
            }
          }
          return changed ? { ...page, slotData: nextSlotData } : page
        }),
      }), true)
    },
    [mutateDeck]
  )

  const handleClearFolderPhotos = useCallback(
    (folderId) => {
      if (folderId === 'all') {
        for (const p of photosRef.current) {
          revokePhotoUrls(p)
        }
        setPhotos([])
        setFolders([])
        mutateDeck(
          (prev) => ({
            ...prev,
            pages: prev.pages.map((page) => ({ ...page, slotData: {} })),
          }),
          true
        )
        setSelectedSlotId(null)
        showToast('Cleared all folders & photos')
      } else {
        handleDeleteFolder(folderId)
        showToast('Removed folder')
      }
    },
    [handleDeleteFolder, mutateDeck, showToast]
  )

  // --- STYLE PRESETS & JOIN MODES ---
  const handleApplyJoinMode = useCallback(
    (mode) => {
      if (mode === 'seamless') {
        mutateDoc(
          (p) => ({ ...p, padding: 0, gap: 0, radius: 0, innerBorder: 0, edgeBlend: 0 }),
          true
        )
        showToast('Seamless mode (0 gap, edge-to-edge)')
      } else if (mode === 'soft-blend') {
        mutateDoc(
          (p) => ({ ...p, padding: 0, gap: 0, radius: 0, innerBorder: 0, edgeBlend: 14 }),
          true
        )
        showToast('Seamless Soft Blend enabled')
      } else if (mode === 'framed') {
        mutateDoc(
          (p) => ({ ...p, padding: 3.5, gap: 1.4, radius: 0, innerBorder: 0, edgeBlend: 0 }),
          true
        )
        showToast('Framed studio layout')
      }
    },
    [mutateDoc, showToast]
  )

  const handleApplyPreset = useCallback(
    (preset) => {
      mutateDoc(
        (prev) => ({
          ...prev,
          background: preset.background,
          padding: preset.padding,
          gap: preset.gap,
          radius: preset.radius,
          innerBorder: preset.innerBorder ?? 0,
          edgeBlend: preset.edgeBlend ?? 0,
          branding: preset.branding ? { ...preset.branding } : prev.branding,
        }),
        true
      )
      showToast(`Applied "${preset.name}"`)
    },
    [mutateDoc, showToast]
  )

  const handleSavePreset = useCallback(
    (name) => {
      const cur = docRef.current
      const newPreset = {
        id: `custom-${Date.now()}`,
        name,
        builtIn: false,
        background: cur.background,
        padding: cur.padding,
        gap: cur.gap,
        radius: cur.radius,
        innerBorder: cur.innerBorder,
        edgeBlend: cur.edgeBlend ?? 0,
        branding: { ...cur.branding },
      }
      setStylePresets((prev) => {
        const updated = [...prev, newPreset]
        try {
          const customOnly = updated.filter((p) => !p.builtIn)
          localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(customOnly))
        } catch {
          // Ignore quota errors
        }
        return updated
      })
      showToast(`Saved style "${name}"`)
    },
    [showToast]
  )

  const handleDeletePreset = useCallback((presetId) => {
    setStylePresets((prev) => {
      const updated = prev.filter((p) => p.id !== presetId)
      try {
        const customOnly = updated.filter((p) => !p.builtIn)
        localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(customOnly))
      } catch {
        // Ignore
      }
      return updated
    })
  }, [])

  // --- KEYBOARD SHORTCUTS ---
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName
      const isEditingText = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable
      if (isEditingText) return

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) handleRedo()
        else handleUndo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        handlePrevPage()
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault()
        handleNextPage()
      } else if (e.key === 'Escape') {
        setSwapSourceSlotId(null)
        setExportOpen(false)
        setSelectedSlotId(null)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSlotId) {
        e.preventDefault()
        handleClearSlot(selectedSlotId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleUndo, handleRedo, handlePrevPage, handleNextPage, selectedSlotId, handleClearSlot])

  // --- SINGLE & BATCH MULTI-PAGE EXPORT ---
  const renderPageToBlob = async (page) => {
    const pageTpl = TEMPLATES.find((t) => t.id === page.templateId) || TEMPLATES[0]
    const pageFmt = resolveCanvasFormat(page.formatId, pageTpl)
    return exportCollageBlob(
      {
        format: pageFmt,
        template: pageTpl,
        slotData: page.slotData,
        photosById,
        background: page.background,
        padding: page.padding,
        gap: page.gap,
        radius: page.radius,
        innerBorder: page.innerBorder,
        edgeBlend: page.edgeBlend ?? 0,
        branding: page.branding,
        beforeAfterLabels: page.beforeAfterLabels,
        scale: exportScale,
      },
      exportFormat,
      0.95
    )
  }

  const handleDownloadExport = async () => {
    setExporting(true)
    const stamp = new Date().toISOString().slice(0, 10)
    const ext = exportFormat === 'png' ? 'png' : 'jpg'

    try {
      const targetPages =
        exportScope === 'all' && deck.pages.length > 1 ? deck.pages : [doc]

      // Native Android Gallery Save (Pictures/White Serenity Collage/)
      if (isAndroid) {
        const mime = exportFormat === 'png' ? 'image/png' : 'image/jpeg'
        const items = []
        for (let i = 0; i < targetPages.length; i++) {
          const { blob } = await renderPageToBlob(targetPages[i])
          const pageIdx =
            targetPages.length > 1 ? i + 1 : deck.pages.findIndex((p) => p.id === doc.id) + 1
          items.push({
            filename: `WS-Collage-P${String(pageIdx).padStart(2, '0')}-${stamp}.${ext}`,
            mime,
            blob,
          })
        }
        await saveExportedPagesToAndroidGallery(items)
        setExportOpen(false)
        showToast(
          items.length > 1
            ? `Saved ${items.length} pages to Gallery (White Serenity Collage)`
            : 'Saved to Gallery → Pictures/White Serenity Collage'
        )
        return
      }

      // Native Desktop Batch Export directly into a chosen Windows folder
      if (isDesktop && targetPages.length > 1 && desktopApi?.exportBatchToFolder) {
        const files = []
        for (let i = 0; i < targetPages.length; i++) {
          const { blob } = await renderPageToBlob(targetPages[i])
          const arrBuf = await blob.arrayBuffer()
          const num = String(i + 1).padStart(2, '0')
          files.push({
            filename: `WS-Collage-P${num}-${stamp}.${ext}`,
            bytes: Array.from(new Uint8Array(arrBuf)),
          })
        }
        const saved = await desktopApi.exportBatchToFolder({ files })
        setExportOpen(false)
        if (saved?.folderPath) {
          showToast(`Exported ${files.length} pages to folder`, {
            label: 'Open Folder',
            onClick: () => desktopApi.openFolderInExplorer(saved.folderPath),
          })
        }
        return
      }

      // Native Desktop Single-Page Save As
      if (isDesktop && targetPages.length === 1 && desktopApi?.saveSingleImage) {
        const { blob, width, height } = await renderPageToBlob(targetPages[0])
        const arrBuf = await blob.arrayBuffer()
        const pageNum = deck.pages.findIndex((p) => p.id === doc.id) + 1
        const defaultName = `WS-Collage-P${String(pageNum).padStart(2, '0')}-${format.short.replace(
          /[^a-zA-Z0-9]/g,
          'x'
        )}-${stamp}.${ext}`
        const res = await desktopApi.saveSingleImage({
          defaultName,
          bytes: Array.from(new Uint8Array(arrBuf)),
          ext,
        })
        setExportOpen(false)
        if (res?.filePath) {
          showToast(`Saved ${width}×${height} ${ext.toUpperCase()}`, {
            label: 'Show in Folder',
            onClick: () => desktopApi.openFolderInExplorer(res.folderPath),
          })
        }
        return
      }

      // iPhone / iPad PWA native Share Sheet -> "Save Image" / "Save N Images" straight to Apple Photos!
      if (supportsIOSShare) {
        const mime = exportFormat === 'png' ? 'image/png' : 'image/jpeg'
        const items = []
        for (let i = 0; i < targetPages.length; i++) {
          const { blob } = await renderPageToBlob(targetPages[i])
          const pageIdx =
            targetPages.length > 1 ? i + 1 : deck.pages.findIndex((p) => p.id === doc.id) + 1
          items.push({
            filename: `WS-Collage-P${String(pageIdx).padStart(2, '0')}-${stamp}.${ext}`,
            mime,
            blob,
          })
        }
        try {
          await shareExportedPagesViaIOS(items)
          setExportOpen(false)
          showToast('Tap "Save Image" in Share Sheet to save to Photos')
        } catch (err) {
          if (err?.name !== 'AbortError') {
            showToast('Use Download File below to save to iPhone Files')
          }
        }
        return
      }

      // Browser single or sequential multi-page download
      for (let i = 0; i < targetPages.length; i++) {
        const { blob } = await renderPageToBlob(targetPages[i])
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        const pageIdx =
          targetPages.length > 1 ? i + 1 : deck.pages.findIndex((p) => p.id === doc.id) + 1
        a.href = url
        a.download = `WS-Collage-P${String(pageIdx).padStart(2, '0')}-${stamp}.${ext}`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        setTimeout(() => URL.revokeObjectURL(url), 4000)
        if (targetPages.length > 1) {
          await new Promise((r) => setTimeout(r, 220))
        }
      }

      setExportOpen(false)
      showToast(
        targetPages.length > 1
          ? `Exported ${targetPages.length} pages (${ext.toUpperCase()})`
          : `Exported ${format.width * exportScale}×${format.height * exportScale} ${ext.toUpperCase()}`
      )
    } catch {
      showToast('Export failed — check images and try again')
    } finally {
      setExporting(false)
    }
  }

  const handleShareAndroid = async () => {
    setExporting(true)
    const stamp = new Date().toISOString().slice(0, 10)
    const ext = exportFormat === 'png' ? 'png' : 'jpg'
    const mime = exportFormat === 'png' ? 'image/png' : 'image/jpeg'
    try {
      const targetPages =
        exportScope === 'all' && deck.pages.length > 1 ? deck.pages : [doc]
      const items = []
      for (let i = 0; i < targetPages.length; i++) {
        const { blob } = await renderPageToBlob(targetPages[i])
        const pageIdx =
          targetPages.length > 1 ? i + 1 : deck.pages.findIndex((p) => p.id === doc.id) + 1
        items.push({
          filename: `WS-Collage-P${String(pageIdx).padStart(2, '0')}-${stamp}.${ext}`,
          mime,
          blob,
        })
      }
      await shareExportedPagesOnAndroid(items)
      setExportOpen(false)
    } catch {
      showToast('Share cancelled or unavailable')
    } finally {
      setExporting(false)
    }
  }

  const handleDirectDownloadFallback = async () => {
    setExporting(true)
    const stamp = new Date().toISOString().slice(0, 10)
    const ext = exportFormat === 'png' ? 'png' : 'jpg'
    try {
      const targetPages =
        exportScope === 'all' && deck.pages.length > 1 ? deck.pages : [doc]
      for (let i = 0; i < targetPages.length; i++) {
        const { blob } = await renderPageToBlob(targetPages[i])
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        const pageIdx =
          targetPages.length > 1 ? i + 1 : deck.pages.findIndex((p) => p.id === doc.id) + 1
        a.href = url
        a.download = `WS-Collage-P${String(pageIdx).padStart(2, '0')}-${stamp}.${ext}`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        setTimeout(() => URL.revokeObjectURL(url), 4000)
        if (targetPages.length > 1) {
          await new Promise((r) => setTimeout(r, 220))
        }
      }
      setExportOpen(false)
      showToast(`Saved ${targetPages.length} file${targetPages.length > 1 ? 's' : ''}`)
    } catch {
      showToast('Download failed — try Save to Photos')
    } finally {
      setExporting(false)
    }
  }

  const handleCopyExport = async () => {
    if (!navigator.clipboard || typeof window.ClipboardItem === 'undefined') {
      showToast('Clipboard copy unavailable — use Download')
      return
    }
    setExporting(true)
    try {
      const { blob } = await exportCollageBlob(
        {
          format,
          template,
          slotData: doc.slotData,
          photosById,
          background: doc.background,
          padding: doc.padding,
          gap: doc.gap,
          radius: doc.radius,
          innerBorder: doc.innerBorder,
          edgeBlend: doc.edgeBlend ?? 0,
          branding: doc.branding,
          beforeAfterLabels: doc.beforeAfterLabels,
          scale: exportScale,
        },
        'png'
      )
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })])
      setExportOpen(false)
      showToast('Copied current page to clipboard')
    } catch {
      showToast('Could not copy to clipboard — try Download')
    } finally {
      setExporting(false)
    }
  }

  const handleRequestFileForSlot = (slotId) => {
    pendingSlotForFileRef.current = slotId
    slotFileInputRef.current?.click()
  }

  const selectedSlotState = selectedSlotId ? doc.slotData[selectedSlotId] : null
  const selectedPhoto =
    selectedSlotState?.photoId ? photosById[selectedSlotState.photoId] : null

  const activePageNum = deck.pages.findIndex((p) => p.id === doc.id) + 1

  return (
    <div className="studio-shell">
      <input
        ref={slotFileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          if (files.length > 0) {
            handleUploadFiles(files, pendingSlotForFileRef.current)
          }
          e.target.value = ''
          pendingSlotForFileRef.current = null
        }}
      />

      {/* TOP STUDIO BAR */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark">
            <span className="brand-monogram">WS</span>
            <div className="brand-copy">
              <span className="brand-title">White Serenity</span>
              <span className="brand-sub">
                {isDesktop ? 'Desktop Studio' : isAndroid ? 'Android Studio' : 'Collage Studio'}
              </span>
            </div>
          </div>

          <div className="mobile-drawer-toggles">
            <button
              type="button"
              className={`icon-btn ${mobilePanel === 'left' ? 'active' : ''}`}
              onClick={() => setMobilePanel((p) => (p === 'left' ? null : 'left'))}
              title="Photos & Templates"
            >
              <GridIcon size={16} />
            </button>
            <button
              type="button"
              className={`icon-btn ${mobilePanel === 'right' ? 'active' : ''}`}
              onClick={() => setMobilePanel((p) => (p === 'right' ? null : 'right'))}
              title="Inspector"
            >
              <SlidersIcon size={16} />
            </button>
          </div>
        </div>

        {/* Center Format Bar */}
        <nav className="format-bar" aria-label="Canvas aspect ratio">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`fmt-pill ${doc.formatId === f.id ? 'active' : ''}`}
              onClick={() => handleSelectFormat(f.id)}
              title={`${f.name} (${f.width}×${f.height})`}
            >
              <span className="fmt-short">{f.short}</span>
              <span className="fmt-name">{f.name}</span>
            </button>
          ))}
        </nav>

        {/* Right Quick Actions & Export */}
        <div className="topbar-right">
          <div className="tool-cluster">
            <button
              type="button"
              className="icon-btn"
              disabled={history.past.length === 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
            >
              <UndoIcon size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={history.future.length === 0}
              onClick={handleRedo}
              title="Redo (Ctrl+Shift+Z)"
            >
              <RedoIcon size={15} />
            </button>
          </div>

          <button
            type="button"
            className="top-action-btn"
            onClick={() => runSmartFill()}
            title="Auto-fill current page from active folder"
          >
            <SparklesIcon size={14} />
            <span>Fill</span>
          </button>

          <button
            type="button"
            className="top-action-btn"
            onClick={handleShuffle}
            title="Shuffle placed photos"
          >
            <ShuffleIcon size={14} />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            className="top-action-btn"
            onClick={handleAddPage}
            title="Add next page (Canva style)"
          >
            <PlusIcon size={14} />
            <span>Next Page</span>
          </button>

          <div className="export-anchor">
            <button
              type="button"
              className="btn-export-primary"
              onClick={() => setExportOpen((o) => !o)}
            >
              <DownloadIcon size={15} />
              <span>Export</span>
            </button>

            {exportOpen && (
              <div className="export-popover" role="dialog" aria-label="Export settings">
                <div className="exp-title">Export Collage</div>
                <div className="exp-dims">
                  {format.width * exportScale} × {format.height * exportScale} px ({format.short})
                </div>

                {deck.pages.length > 1 && (
                  <div className="exp-group">
                    <span className="exp-label">Pages</span>
                    <div className="seg-control compact">
                      <button
                        type="button"
                        className={exportScope === 'current' ? 'active' : ''}
                        onClick={() => setExportScope('current')}
                      >
                        Page {activePageNum}
                      </button>
                      <button
                        type="button"
                        className={exportScope === 'all' ? 'active' : ''}
                        onClick={() => setExportScope('all')}
                      >
                        All ({deck.pages.length} pages)
                      </button>
                    </div>
                  </div>
                )}

                <div className="exp-group">
                  <span className="exp-label">File format</span>
                  <div className="seg-control compact">
                    <button
                      type="button"
                      className={exportFormat === 'jpeg' ? 'active' : ''}
                      onClick={() => setExportFormat('jpeg')}
                    >
                      JPEG · 95%
                    </button>
                    <button
                      type="button"
                      className={exportFormat === 'png' ? 'active' : ''}
                      onClick={() => setExportFormat('png')}
                    >
                      PNG · Lossless
                    </button>
                  </div>
                </div>

                <div className="exp-group">
                  <span className="exp-label">Resolution</span>
                  <div className="seg-control compact">
                    <button
                      type="button"
                      className={exportScale === 1 ? 'active' : ''}
                      onClick={() => setExportScale(1)}
                    >
                      1× Standard
                    </button>
                    <button
                      type="button"
                      className={exportScale === 2 ? 'active' : ''}
                      onClick={() => setExportScale(2)}
                    >
                      2× Retina HD
                    </button>
                  </div>
                </div>

                <div className="exp-actions">
                  <button
                    type="button"
                    className="btn-export-primary full"
                    disabled={exporting}
                    onClick={handleDownloadExport}
                  >
                    <DownloadIcon size={15} />
                    <span>
                      {exporting
                        ? 'Rendering…'
                        : exportScope === 'all' && deck.pages.length > 1
                          ? isAndroid
                            ? `Save All ${deck.pages.length} Pages to Gallery`
                            : supportsIOSShare
                              ? `Save / Share All ${deck.pages.length} Pages`
                              : isDesktop
                                ? `Save All ${deck.pages.length} Pages to Folder`
                                : `Download All ${deck.pages.length} Pages`
                          : isAndroid
                            ? 'Save to Gallery'
                            : supportsIOSShare
                              ? 'Save to iPhone Photos / Share'
                              : isDesktop
                                ? 'Save Image…'
                                : 'Download Image'}
                    </span>
                  </button>
                  {isAndroid ? (
                    <button
                      type="button"
                      className="btn-secondary full"
                      disabled={exporting}
                      onClick={handleShareAndroid}
                    >
                      <CopyIcon size={14} />
                      <span>Share to Viber / Facebook</span>
                    </button>
                  ) : supportsIOSShare ? (
                    <button
                      type="button"
                      className="btn-secondary full"
                      disabled={exporting}
                      onClick={handleDirectDownloadFallback}
                    >
                      <DownloadIcon size={14} />
                      <span>Save to iPhone Files</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary full"
                      disabled={exporting}
                      onClick={handleCopyExport}
                    >
                      <CopyIcon size={14} />
                      <span>Copy Page to Clipboard</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MAIN 3-ZONE WORKBENCH */}
      <div className="workbench">
        {mobilePanel && (
          <div className="mobile-backdrop" onClick={() => setMobilePanel(null)} />
        )}

        <LeftSidebar
          activeTab={leftTab}
          onChangeTab={setLeftTab}
          folders={folders}
          activeFolderId={activeFolderId}
          onSelectFolder={setActiveFolderId}
          onCreateFolder={handleCreateFolder}
          onDeleteFolder={handleDeleteFolder}
          photos={photos}
          usedPhotoIds={usedPhotoIds}
          usedOnCurrentPageIds={usedOnCurrentPageIds}
          template={template}
          format={format}
          formatId={doc.formatId}
          importProgress={importProgress}
          isDesktop={hasNativeFolderPicker}
          isIOS={isIOS}
          onSelectFormat={handleSelectFormat}
          onPickNativeFolders={handlePickNativeFolders}
          onImportFolderGroups={handleImportFolderGroups}
          onUploadFiles={handleUploadFiles}
          onLoadSamples={handleLoadSamples}
          onPhotoClick={handlePhotoClickInTray}
          onDeletePhoto={handleDeletePhoto}
          onClearFolderPhotos={handleClearFolderPhotos}
          onSmartFill={(pool) => runSmartFill(pool)}
          onAutoPagesFromFolder={handleAutoPagesFromFolder}
          onSelectTemplate={handleSelectTemplate}
          isOpenMobile={mobilePanel === 'left'}
          onCloseMobile={() => setMobilePanel(null)}
        />

        {/* CENTER COLUMN: Interactive Canvas Stage + Canva-Style Page Strip */}
        <div className="center-column">
          <CollageStage
            format={format}
            template={template}
            slotData={doc.slotData}
            photosById={photosById}
            selectedSlotId={selectedSlotId}
            swapSourceSlotId={swapSourceSlotId}
            background={doc.background}
            padding={doc.padding}
            gap={doc.gap}
            radius={doc.radius}
            innerBorder={doc.innerBorder}
            edgeBlend={doc.edgeBlend ?? 0}
            branding={doc.branding}
            beforeAfterLabels={doc.beforeAfterLabels}
            showSafeGuides={showSafeGuides}
            lightTable={lightTable}
            onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
            onToggleLightTable={() => setLightTable((v) => !v)}
            onSelectSlot={setSelectedSlotId}
            onStartSwap={setSwapSourceSlotId}
            onSwapSlots={handleSwapSlots}
            onUpdateSlotTransform={handleUpdateSlotTransform}
            onCommitHistory={handleCommitHistory}
            onDropPhotoToSlot={placePhotoInSlot}
            onDropFilesToSlot={(files, slotId) => handleUploadFiles(files, slotId)}
            onRequestFileForSlot={handleRequestFileForSlot}
            onFaceFitSlot={handleFaceFitSlot}
            onRotateSlot90={handleRotateSlot90}
            onClearSlot={handleClearSlot}
          />

          <PageStrip
            pages={deck.pages}
            activePageId={deck.activePageId}
            photosById={photosById}
            onSelectPage={handleSelectPage}
            onAddPage={handleAddPage}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
            onPrevPage={handlePrevPage}
            onNextPage={handleNextPage}
          />
        </div>

        <RightInspector
          selectedSlotId={selectedSlotId}
          selectedSlotState={selectedSlotState}
          selectedPhoto={selectedPhoto}
          background={doc.background}
          padding={doc.padding}
          gap={doc.gap}
          radius={doc.radius}
          innerBorder={doc.innerBorder}
          edgeBlend={doc.edgeBlend ?? 0}
          branding={doc.branding}
          beforeAfterLabels={doc.beforeAfterLabels}
          stylePresets={stylePresets}
          onUpdateSlotTransform={handleUpdateSlotTransform}
          onFaceFitSlot={handleFaceFitSlot}
          onFaceFitAll={handleFaceFitAll}
          onRotateSlot90={handleRotateSlot90}
          onToggleFlip={handleToggleFlip}
          onResetSlot={handleResetSlot}
          onStartSwap={setSwapSourceSlotId}
          onClearSlot={handleClearSlot}
          onChangeBackground={(hex) => mutateDoc((p) => ({ ...p, background: hex }), true)}
          onChangePadding={(val) => mutateDoc((p) => ({ ...p, padding: val }), false)}
          onChangeGap={(val) =>
            mutateDoc((p) => ({ ...p, gap: val, edgeBlend: val > 0 ? 0 : p.edgeBlend }), false)
          }
          onChangeRadius={(val) =>
            mutateDoc((p) => ({ ...p, radius: val, edgeBlend: val > 0 ? 0 : p.edgeBlend }), false)
          }
          onChangeInnerBorder={(val) => mutateDoc((p) => ({ ...p, innerBorder: val }), false)}
          onChangeEdgeBlend={(val) =>
            mutateDoc(
              (p) => ({
                ...p,
                edgeBlend: val,
                ...(val > 0 ? { gap: 0, radius: 0 } : {}),
              }),
              false
            )
          }
          onApplyJoinMode={handleApplyJoinMode}
          onChangeBranding={(next) => mutateDoc((p) => ({ ...p, branding: next }), false)}
          onChangeBeforeAfter={(next) =>
            mutateDoc((p) => ({ ...p, beforeAfterLabels: next }), true)
          }
          onApplyPreset={handleApplyPreset}
          onSavePreset={handleSavePreset}
          onDeletePreset={handleDeletePreset}
          isOpenMobile={mobilePanel === 'right'}
        />
      </div>

      {/* Phone Bottom Navigation Bar (Android Phone <= 680px) */}
      <nav className="phone-bottom-nav" aria-label="Mobile studio tools">
        <button
          type="button"
          className={`pbn-btn ${mobilePanel === 'left' && leftTab === 'templates' ? 'active' : ''}`}
          onClick={() => {
            setLeftTab('templates')
            setMobilePanel((p) => (p === 'left' && leftTab === 'templates' ? null : 'left'))
          }}
        >
          <GridIcon size={18} />
          <span>Templates</span>
        </button>
        <button
          type="button"
          className={`pbn-btn ${mobilePanel === 'left' && leftTab === 'photos' ? 'active' : ''}`}
          onClick={() => {
            setLeftTab('photos')
            setMobilePanel((p) => (p === 'left' && leftTab === 'photos' ? null : 'left'))
          }}
        >
          <ImageIcon size={18} />
          <span>Photos</span>
        </button>
        <button
          type="button"
          className={`pbn-btn ${mobilePanel === 'right' ? 'active' : ''}`}
          onClick={() => setMobilePanel((p) => (p === 'right' ? null : 'right'))}
        >
          <SlidersIcon size={18} />
          <span>Edit</span>
        </button>
        <button
          type="button"
          className="pbn-btn"
          onClick={() => {
            setMobilePanel(null)
            handleAddPage()
          }}
        >
          <PlusIcon size={18} />
          <span>+ Page</span>
        </button>
        <button
          type="button"
          className={`pbn-btn accent ${exportOpen ? 'active' : ''}`}
          onClick={() => {
            setMobilePanel(null)
            setExportOpen((o) => !o)
          }}
        >
          <DownloadIcon size={18} />
          <span>Export</span>
        </button>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <CheckIcon size={14} />
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="toast-action-btn"
              onClick={() => {
                toast.action.onClick()
                setToast(null)
              }}
            >
              <FolderIcon size={12} />
              <span>{toast.action.label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
