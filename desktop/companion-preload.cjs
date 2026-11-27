const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tutorCompanion', Object.freeze({
  getIdentity: () => ipcRenderer.invoke('companion:get-identity'),
  getBatteryStatus: () => ipcRenderer.invoke('companion:get-battery'),
  recognizeSpeech: () => ipcRenderer.invoke('companion:recognize-speech'),
  stopSpeech: () => ipcRenderer.send('companion:stop-speech'),
  setPaused: (paused) => ipcRenderer.send('companion:set-paused', Boolean(paused)),
  openTutor: () => ipcRenderer.send('companion:open-tutor'),
  hide: () => ipcRenderer.send('companion:hide'),
  setInteractive: (interactive) => ipcRenderer.send('companion:set-interactive', Boolean(interactive)),
  beginDrag: (x, y) => ipcRenderer.send('companion:begin-drag', { x, y }),
  dragTo: (x, y) => ipcRenderer.send('companion:drag-to', { x, y }),
  endDrag: () => ipcRenderer.send('companion:end-drag'),
  onIdentity: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, identity) => callback(identity)
    ipcRenderer.on('companion:identity', listener)
    return () => ipcRenderer.removeListener('companion:identity', listener)
  },
  onPaused: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, paused) => callback(Boolean(paused))
    ipcRenderer.on('companion:paused', listener)
    return () => ipcRenderer.removeListener('companion:paused', listener)
  },
}))
