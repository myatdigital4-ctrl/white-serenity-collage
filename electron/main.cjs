const { app, BrowserWindow, dialog, ipcMain, nativeImage, net, protocol, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif|bmp)$/i
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

// Directories explicitly chosen by the user via native folder picker
const approvedRoots = new Set()

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ws-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'ws-thumb',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
])

function isApprovedPath(filePath) {
  const resolved = path.resolve(filePath)
  for (const root of approvedRoots) {
    const rel = path.relative(root, resolved)
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      return true
    }
  }
  return false
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'White Serenity — Collage Studio',
    backgroundColor: '#151514',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  return win
}

app.whenReady().then(() => {
  // 1. Original full-resolution photo streaming (used for 2× Retina HD export)
  protocol.handle('ws-media', async (request) => {
    try {
      const urlObj = new URL(request.url)
      const encoded = urlObj.searchParams.get('p')
      if (!encoded) return new Response('Missing path', { status: 400 })
      const filePath = Buffer.from(encoded, 'base64url').toString('utf8')
      if (!isApprovedPath(filePath)) {
        return new Response('Forbidden', { status: 403 })
      }
      return net.fetch(pathToFileURL(filePath).toString())
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  // 2. Ultra-fast native OS thumbnail/preview generator (uses Windows shell cache!)
  protocol.handle('ws-thumb', async (request) => {
    try {
      const urlObj = new URL(request.url)
      const encoded = urlObj.searchParams.get('p')
      const maxSize = Math.min(1400, Math.max(160, parseInt(urlObj.searchParams.get('s') || '320', 10)))
      if (!encoded) return new Response('Missing path', { status: 400 })
      const filePath = Buffer.from(encoded, 'base64url').toString('utf8')
      if (!isApprovedPath(filePath)) {
        return new Response('Forbidden', { status: 403 })
      }

      let img = null
      if (maxSize <= 512 && typeof nativeImage.createThumbnailFromPath === 'function') {
        try {
          img = await nativeImage.createThumbnailFromPath(filePath, {
            width: maxSize,
            height: maxSize,
          })
        } catch {
          img = null
        }
      }

      if (!img || img.isEmpty()) {
        const full = nativeImage.createFromPath(filePath)
        if (!full.isEmpty()) {
          const sz = full.getSize()
          if (sz.width > maxSize || sz.height > maxSize) {
            const scale = maxSize / Math.max(sz.width, sz.height)
            img = full.resize({
              width: Math.max(24, Math.round(sz.width * scale)),
              height: Math.max(24, Math.round(sz.height * scale)),
              quality: maxSize <= 400 ? 'good' : 'better',
            })
          } else {
            img = full
          }
        }
      }

      if (!img || img.isEmpty()) {
        return net.fetch(pathToFileURL(filePath).toString())
      }

      const jpegBuf = img.toJPEG(maxSize <= 400 ? 74 : 86)
      return new Response(jpegBuf, {
        status: 200,
        headers: {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'public, max-age=86400',
        },
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  ipcMain.handle('ws:pick-folders', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const res = await dialog.showOpenDialog(win, {
      title: 'Select Studio Photo Folder(s)',
      properties: ['openDirectory', 'multiSelections'],
    })
    if (res.canceled || !res.filePaths.length) return []

    const folders = []
    for (const dirPath of res.filePaths) {
      const absDir = path.resolve(dirPath)
      approvedRoots.add(absDir)
      const folderName = path.basename(absDir)
      let entries = []
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true })
      } catch {
        continue
      }

      const imageFiles = entries
        .filter((e) => e.isFile() && IMAGE_EXT_RE.test(e.name))
        .map((e) => e.name)
        .sort((a, b) => collator.compare(a, b))
        .map((name) => {
          const full = path.join(absDir, name)
          const token = Buffer.from(full, 'utf8').toString('base64url')
          return {
            name,
            thumbUrl: `ws-thumb://local/img?s=320&p=${token}`,
            previewUrl: `ws-thumb://local/img?s=1200&p=${token}`,
            fullUrl: `ws-media://local/img?p=${token}`,
          }
        })

      if (imageFiles.length > 0) {
        folders.push({
          name: folderName,
          folderPath: absDir,
          files: imageFiles,
        })
      }
    }
    return folders
  })

  ipcMain.handle('ws:save-single-image', async (event, { defaultName, bytes, ext }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const res = await dialog.showSaveDialog(win, {
      title: 'Save Collage Image',
      defaultPath: defaultName,
      filters:
        ext === 'png'
          ? [{ name: 'PNG Image', extensions: ['png'] }]
          : [{ name: 'JPEG Image', extensions: ['jpg', 'jpeg'] }],
    })
    if (res.canceled || !res.filePath) return null
    fs.writeFileSync(res.filePath, Buffer.from(bytes))
    return {
      filePath: res.filePath,
      folderPath: path.dirname(res.filePath),
    }
  })

  ipcMain.handle('ws:export-batch-to-folder', async (event, { files }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const res = await dialog.showOpenDialog(win, {
      title: 'Choose Export Folder for All Pages',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (res.canceled || !res.filePaths.length) return null
    const outDir = res.filePaths[0]
    for (const item of files) {
      const safeName = path.basename(item.filename)
      fs.writeFileSync(path.join(outDir, safeName), Buffer.from(item.bytes))
    }
    return { folderPath: outDir, count: files.length }
  })

  ipcMain.handle('ws:open-folder', async (_event, folderPath) => {
    if (folderPath && fs.existsSync(folderPath)) {
      await shell.openPath(folderPath)
    }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
