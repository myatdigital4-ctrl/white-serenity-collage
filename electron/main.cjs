const { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } = require('electron')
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
  // Stream approved local studio images cleanly without Base64 bloat or canvas CORS taint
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
            url: `ws-media://local/img?p=${token}`,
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
