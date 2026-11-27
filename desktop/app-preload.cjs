const { contextBridge, ipcRenderer } = require('electron')

let openTutorListener
let openTutorPending = false

ipcRenderer.on('tutor:open', () => {
  if (openTutorListener) openTutorListener()
  else openTutorPending = true
})

contextBridge.exposeInMainWorld('desktopTutor', Object.freeze({
  setIdentity: (displayName, tutorName, authenticated) => {
    ipcRenderer.send('companion:identity', {
      displayName: typeof displayName === 'string' ? displayName.slice(0, 100) : '',
      tutorName: typeof tutorName === 'string' ? tutorName.slice(0, 100) : 'Alex',
      authenticated: Boolean(authenticated),
    })
  },
  saveOpenAiApiKey: (apiKey) => ipcRenderer.invoke('desktop:save-openai-api-key', apiKey),
  disconnectOpenAiApiKey: () => ipcRenderer.invoke('desktop:disconnect-openai-api-key'),
  onOpenTutor: (callback) => {
    if (typeof callback !== 'function') return () => {}
    openTutorListener = callback
    if (openTutorPending) {
      openTutorPending = false
      callback()
    }
    return () => {
      if (openTutorListener === callback) openTutorListener = undefined
    }
  },
}))
