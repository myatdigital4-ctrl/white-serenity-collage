/**
 * Natural numeric filename sorting (e.g. photo_2.jpg before photo_10.jpg)
 * plus recursive DataTransfer folder extraction for drag-and-drop folders.
 */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export function sortNamesNaturally(a, b) {
  return collator.compare(a, b)
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif|bmp)$/i

export function isImageFile(file) {
  return (file.type && file.type.startsWith('image/')) || IMAGE_EXT_RE.test(file.name || '')
}

function readAllEntries(dirReader) {
  return new Promise((resolve) => {
    const entries = []
    const readBatch = () => {
      dirReader.readEntries(
        (batch) => {
          if (!batch || batch.length === 0) resolve(entries)
          else {
            entries.push(...batch)
            readBatch()
          }
        },
        () => resolve(entries)
      )
    }
    readBatch()
  })
}

async function collectFilesFromEntry(entry) {
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file(
        (file) => resolve(isImageFile(file) ? [file] : []),
        () => resolve([])
      )
    })
  }
  if (entry.isDirectory) {
    const reader = entry.createReader()
    const children = await readAllEntries(reader)
    const all = []
    for (const child of children) {
      const sub = await collectFilesFromEntry(child)
      all.push(...sub)
    }
    return all
  }
  return []
}

/**
 * Extract dropped folders and loose image files from a DragEvent.
 * Returns { folders: [{ name, files }], looseFiles: File[] }
 */
export async function extractDroppedItems(dataTransfer) {
  const items = Array.from(dataTransfer?.items || [])
  const hasEntries = items.some((it) => typeof it.webkitGetAsEntry === 'function')

  if (!hasEntries) {
    const files = Array.from(dataTransfer?.files || []).filter(isImageFile)
    files.sort((a, b) => sortNamesNaturally(a.name, b.name))
    return { folders: [], looseFiles: files }
  }

  const folders = []
  const looseFiles = []

  const entries = items
    .map((it) => it.webkitGetAsEntry?.())
    .filter(Boolean)

  for (const entry of entries) {
    if (entry.isDirectory) {
      const files = await collectFilesFromEntry(entry)
      files.sort((a, b) => sortNamesNaturally(a.name, b.name))
      if (files.length > 0) {
        folders.push({ name: entry.name, files })
      }
    } else if (entry.isFile) {
      const files = await collectFilesFromEntry(entry)
      looseFiles.push(...files)
    }
  }

  looseFiles.sort((a, b) => sortNamesNaturally(a.name, b.name))
  return { folders, looseFiles }
}

/**
 * Group files selected via <input type="file" webkitdirectory> by their top-level folder name.
 */
export function groupDirectoryInputFiles(fileList) {
  const groups = new Map()
  const all = Array.from(fileList || []).filter(isImageFile)
  for (const file of all) {
    const rel = file.webkitRelativePath || ''
    const parts = rel.split('/').filter(Boolean)
    const folderName = parts.length > 1 ? parts[0] : 'Imported Folder'
    if (!groups.has(folderName)) groups.set(folderName, [])
    groups.get(folderName).push(file)
  }
  const result = []
  for (const [name, files] of groups.entries()) {
    files.sort((a, b) => sortNamesNaturally(a.name, b.name))
    result.push({ name, files })
  }
  return result
}
