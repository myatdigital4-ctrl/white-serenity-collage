const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('wsDesktop', {
  platform: process.platform,
  pickFolders: () => ipcRenderer.invoke('ws:pick-folders'),
  saveSingleImage: (payload) => ipcRenderer.invoke('ws:save-single-image', payload),
  exportBatchToFolder: (payload) => ipcRenderer.invoke('ws:export-batch-to-folder', payload),
  openFolderInExplorer: (folderPath) => ipcRenderer.invoke('ws:open-folder', folderPath),
})
