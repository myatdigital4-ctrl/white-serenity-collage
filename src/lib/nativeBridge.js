/**
 * Unified native platform bridge:
 * - Windows Desktop (Electron via window.wsDesktop)
 * - Android Phone & Mi Pad (Capacitor via CollageNative custom Java plugin)
 * - Browser fallback
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

const CollageNative = registerPlugin('CollageNative')

export function getPlatformMode() {
  if (typeof window !== 'undefined' && window.wsDesktop) return 'desktop'
  if (Capacitor.isNativePlatform()) return 'android'
  return 'web'
}

export function isIOSDevice() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const isIPhoneIPad = /iPad|iPhone|iPod/.test(ua)
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return isIPhoneIPad || isIPadOS
}

export function canUseWebFileShare() {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false
  try {
    const testFile = new File([new Uint8Array([0])], 'test.jpg', { type: 'image/jpeg' })
    return navigator.canShare({ files: [testFile] })
  } catch {
    return false
  }
}

export async function shareExportedPagesViaIOS(items) {
  const files = items.map(
    (item) => new File([item.blob], item.filename, { type: item.mime || 'image/jpeg' })
  )
  await navigator.share({
    files,
    title: 'White Serenity Collage',
  })
}

export async function pickNativeFolders() {
  const mode = getPlatformMode()

  if (mode === 'desktop' && window.wsDesktop?.pickFolders) {
    return window.wsDesktop.pickFolders()
  }

  if (mode === 'android') {
    const res = await CollageNative.pickFolder()
    if (!res || !res.files || !res.files.length) return []
    return [
      {
        name: res.name || 'Gallery Folder',
        files: res.files.map((f) => ({
          name: f.name,
          thumbUrl: Capacitor.convertFileSrc(f.thumbPath || f.path),
          previewUrl: f.path ? Capacitor.convertFileSrc(f.path) : null,
          fullUrl: f.path ? Capacitor.convertFileSrc(f.path) : null,
          docUri: f.docUri || null,
          width: f.width || 0,
          height: f.height || 0,
        })),
      },
    ]
  }

  return null
}

export async function resolveAndroidFullImage(docUri, name) {
  if (getPlatformMode() !== 'android' || !docUri) return null
  try {
    const res = await CollageNative.resolveFullImage({ docUri, name })
    if (res?.path) return Capacitor.convertFileSrc(res.path)
  } catch {
    // Fallback
  }
  return null
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '')
      const commaIdx = dataUrl.indexOf(',')
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl)
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export async function saveExportedPagesToAndroidGallery(items) {
  const payload = []
  for (const item of items) {
    const base64 = await blobToBase64(item.blob)
    payload.push({
      filename: item.filename,
      mime: item.mime,
      base64,
    })
  }
  return CollageNative.saveImages({ files: payload })
}

export async function shareExportedPagesOnAndroid(items) {
  const payload = []
  for (const item of items) {
    const base64 = await blobToBase64(item.blob)
    payload.push({
      filename: item.filename,
      mime: item.mime,
      base64,
    })
  }
  return CollageNative.shareImages({ files: payload })
}
