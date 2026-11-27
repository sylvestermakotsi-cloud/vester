const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, safeStorage, screen, session, Tray } = require('electron')
const { spawn } = require('node:child_process')
const { createServer } = require('node:net')
const { randomBytes } = require('node:crypto')
const { mkdir, readFile, writeFile } = require('node:fs/promises')
const { writeFileSync } = require('node:fs')
const path = require('node:path')

if (app.isPackaged && process.env.PORTABLE_EXECUTABLE_DIR) {
  app.setPath('userData', path.join(app.getPath('appData'), 'university-tutor-ai-portable'))
}

const WINDOW_WIDTH = 390
const WINDOW_HEIGHT = 430
const appRoot = app.isPackaged
  ? path.join(process.resourcesPath, 'app.asar.unpacked')
  : path.resolve(__dirname, '..')
const statePath = path.join(app.getPath('userData'), 'companion.json')
const secretPath = path.join(app.getPath('userData'), 'runtime-secret')
const envPath = app.isPackaged ? path.join(app.getPath('userData'), '.env') : path.join(appRoot, '.env')
const aiCredentialPath = path.join(app.getPath('userData'), 'ai-provider.json')
const serverPath = path.join(appRoot, 'server', 'index.js')
const serverRoot = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : appRoot
const appPreload = path.join(__dirname, 'app-preload.cjs')
const companionPreload = path.join(__dirname, 'companion-preload.cjs')

let mainWindow
let companionWindow
let tray
let apiProcess
let restartingApi = false
let speechProcess
let apiPort
let roamTimer
let animationTimer
let saveTimer
let isQuitting = false
let isAnimating = false
let isDragging = false
let dragOrigin
let paused = false
let identity = { displayName: '', tutorName: 'Alex', authenticated: false }
let position

const defaultPosition = () => {
  const { workArea } = screen.getPrimaryDisplay()
  return {
    x: workArea.x + workArea.width - WINDOW_WIDTH - 24,
    y: workArea.y + workArea.height - WINDOW_HEIGHT - 32,
  }
}

function positionOnScreen(candidate) {
  const displays = screen.getAllDisplays()
  const display = displays.find(({ workArea }) =>
    candidate.x + WINDOW_WIDTH / 2 >= workArea.x &&
    candidate.x + WINDOW_WIDTH / 2 <= workArea.x + workArea.width &&
    candidate.y + WINDOW_HEIGHT / 2 >= workArea.y &&
    candidate.y + WINDOW_HEIGHT / 2 <= workArea.y + workArea.height,
  ) || screen.getPrimaryDisplay()
  const { workArea } = display
  return {
    x: Math.max(workArea.x, Math.min(candidate.x, workArea.x + workArea.width - WINDOW_WIDTH)),
    y: Math.max(workArea.y, Math.min(candidate.y, workArea.y + workArea.height - WINDOW_HEIGHT)),
  }
}

function saveState() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    writeFile(statePath, JSON.stringify(currentState(), null, 2), 'utf8').catch((error) => {
      console.error('Could not save desktop companion preferences:', error)
    })
  }, 250)
}

function currentState() {
  return {
    paused,
    position: companionWindow && !companionWindow.isDestroyed()
      ? positionOnScreen(companionWindow.getBounds())
      : position,
  }
}

async function loadState() {
  try {
    const saved = JSON.parse(await readFile(statePath, 'utf8'))
    paused = Boolean(saved.paused)
    position = saved.position &&
      Number.isFinite(saved.position.x) &&
      Number.isFinite(saved.position.y)
      ? positionOnScreen(saved.position)
      : defaultPosition()
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Could not read desktop companion preferences:', error)
    }
    paused = false
    position = defaultPosition()
  }
}

async function loadRuntimeSecret() {
  try {
    return (await readFile(secretPath, 'utf8')).trim()
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const secret = randomBytes(48).toString('hex')
    await writeFile(secretPath, secret, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    return secret
  }
}

function findAvailablePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close((error) => error ? reject(error) : resolve(port))
    })
  })
}

async function waitForApi() {
  const deadline = Date.now() + 20_000
  let lastError
  while (Date.now() < deadline) {
    if (apiProcess.exitCode !== null || apiProcess.signalCode !== null) throw new Error('The local tutor server stopped before it was ready.')
    try {
      const response = await fetch(`http://127.0.0.1:${apiPort}/api/health`, { signal: AbortSignal.timeout(1000) })
      if (response.ok) return
      lastError = new Error(`The local tutor server returned HTTP ${response.status}.`)
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('The local tutor server did not start in time.', { cause: lastError })
}

async function readAiCredentialConfig() {
  try {
    const config = JSON.parse(await readFile(aiCredentialPath, 'utf8'))
    if (config.disabled === true) return { disabled: true }
    if (config.version !== 1 || typeof config.encryptedKey !== 'string') {
      throw new Error('The saved AI key settings are invalid. Remove the AI key settings file and try again.')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Windows secure storage is unavailable, so the saved AI key cannot be read.')
    }
    return { apiKey: safeStorage.decryptString(Buffer.from(config.encryptedKey, 'base64')) }
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function launchApi() {
  const jwtSecret = process.env.JWT_SECRET || await loadRuntimeSecret()
  const serverExecutable = process.execPath
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: app.isPackaged ? 'production' : 'development',
    PORT: String(apiPort),
    HOST: '127.0.0.1',
    DATABASE_PATH: path.join(app.getPath('userData'), 'data', 'tutor.sqlite'),
    JWT_SECRET: jwtSecret,
    TUTOR_ENV_FILE: envPath,
  }
  const savedCredential = await readAiCredentialConfig()
  if (savedCredential?.disabled) env.OPENAI_API_KEY = ''
  else if (savedCredential?.apiKey) env.OPENAI_API_KEY = savedCredential.apiKey
  const script = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'server', 'index.js')
    : serverPath
  apiProcess = spawn(serverExecutable, [script], {
    cwd: serverRoot,
    env,
    windowsHide: true,
    stdio: 'ignore',
  })
  apiProcess.once('error', (error) => console.error('Could not start the tutor API:', error))
  apiProcess.once('exit', (code) => {
    if (isQuitting || restartingApi || code === 0) return
    const message = 'The local tutor server has stopped. Restart the desktop companion to continue.'
    console.error(message, code)
    if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox('Tutor AI server stopped', message)
    }
  })
}

async function startApi() {
  await mkdir(app.getPath('userData'), { recursive: true })
  apiPort = await findAvailablePort()
  await launchApi()
  await waitForApi()
}

async function stopApiProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  await new Promise((resolve, reject) => {
    const onExit = () => {
      clearTimeout(timeout)
      resolve()
    }
    const timeout = setTimeout(() => {
      child.removeListener('exit', onExit)
      reject(new Error('The local tutor server did not stop in time to update the AI connection.'))
    }, 10_000)
    child.once('exit', onExit)
    if (child.exitCode !== null || child.signalCode !== null) {
      child.removeListener('exit', onExit)
      clearTimeout(timeout)
      resolve()
    } else if (!child.kill()) {
      child.removeListener('exit', onExit)
      clearTimeout(timeout)
      resolve()
    }
  })
}

async function restartApi() {
  if (restartingApi) throw new Error('The AI connection is already being updated. Please wait a moment.')
  restartingApi = true
  try {
    if (apiProcess) await stopApiProcess(apiProcess)
    await launchApi()
    await waitForApi()
  } finally {
    restartingApi = false
  }
}

function openMainWindow(openTutor = false) {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow()
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
  if (openTutor) mainWindow.webContents.send('tutor:open')
}

function syncTrayMenu() {
  if (!tray) return
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Tutor AI', click: () => openMainWindow() },
    { label: paused ? 'Resume robot movement' : 'Pause robot movement', click: () => setPaused(!paused) },
    { label: companionWindow?.isVisible() ? 'Hide robot' : 'Show robot', click: () => toggleCompanion() },
    { type: 'separator' },
    { label: 'Quit Tutor AI', click: () => app.quit() },
  ]))
}

function createTray() {
  const iconPath = path.join(serverRoot, 'dist', 'tutor-tray.png')
  const image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) throw new Error(`Could not load the desktop tray PNG. Make sure npm run build copied public/tutor-tray.png into dist: ${iconPath}`)
  tray = new Tray(image.resize({ width: 16, height: 16 }))
  tray.setToolTip('University Tutor AI')
  tray.on('double-click', () => openMainWindow())
  syncTrayMenu()
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 720,
    minHeight: 560,
    show: false,
    icon: path.join(serverRoot, 'dist', 'tutor-tray.png'),
    backgroundColor: '#f7f8fb',
    webPreferences: {
      preload: appPreload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow.hide()
    }
  })
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.webContents.on('did-finish-load', () => {
    if (companionWindow && !companionWindow.isDestroyed()) {
      companionWindow.webContents.send('companion:identity', identity)
    }
  })
  mainWindow.loadURL(`http://127.0.0.1:${apiPort}`)
}

function createCompanionWindow() {
  companionWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    x: position.x,
    y: position.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: companionPreload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  companionWindow.setAlwaysOnTop(true)
  companionWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  companionWindow.setIgnoreMouseEvents(true, { forward: true })
  companionWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  companionWindow.on('move', () => {
    position = positionOnScreen(companionWindow.getBounds())
    if (!isAnimating && !isDragging) {
      clearTimeout(roamTimer)
      saveState()
      scheduleRoam()
    }
  })
  companionWindow.once('ready-to-show', () => {
    companionWindow.showInactive()
    companionWindow.webContents.send('companion:identity', identity)
    companionWindow.webContents.send('companion:paused', paused)
    scheduleRoam()
  })
  companionWindow.on('closed', () => {
    companionWindow = undefined
    syncTrayMenu()
  })
  companionWindow.loadURL(`http://127.0.0.1:${apiPort}/desktop-companion.html`)
}

function randomPosition() {
  const displays = screen.getAllDisplays()
  const display = displays[Math.floor(Math.random() * displays.length)]
  const { workArea } = display
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - WINDOW_WIDTH)
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - WINDOW_HEIGHT)
  const x = Math.round(workArea.x + Math.random() * (maxX - workArea.x))
  const y = Math.round(workArea.y + Math.random() * (maxY - workArea.y))
  return positionOnScreen({ x, y })
}

function stopMovement() {
  clearTimeout(roamTimer)
  clearInterval(animationTimer)
  animationTimer = undefined
  isAnimating = false
}

function moveToRandomDisplay() {
  if (!companionWindow || companionWindow.isDestroyed() || paused || isDragging) return
  const start = positionOnScreen(companionWindow.getBounds())
  const target = randomPosition()
  const duration = 3200 + Math.random() * 1800
  const startedAt = Date.now()
  isAnimating = true
  animationTimer = setInterval(() => {
    if (!companionWindow || companionWindow.isDestroyed() || paused || isDragging) {
      stopMovement()
      return
    }
    const progress = Math.min(1, (Date.now() - startedAt) / duration)
    const eased = progress * progress * (3 - 2 * progress)
    const x = Math.round(start.x + (target.x - start.x) * eased)
    const y = Math.round(start.y + (target.y - start.y) * eased)
    companionWindow.setPosition(x, y, false)
    position = { x, y }
    if (progress === 1) {
      clearInterval(animationTimer)
      animationTimer = undefined
      isAnimating = false
      saveState()
      scheduleRoam()
    }
  }, 16)
}

function scheduleRoam() {
  stopMovement()
  if (paused || !companionWindow || companionWindow.isDestroyed() || !companionWindow.isVisible()) return
  roamTimer = setTimeout(() => {
    moveToRandomDisplay()
  }, 1800 + Math.random() * 2600)
}

function setPaused(nextPaused) {
  paused = Boolean(nextPaused)
  if (companionWindow && !companionWindow.isDestroyed()) {
    companionWindow.webContents.send('companion:paused', paused)
  }
  if (paused) stopMovement()
  else scheduleRoam()
  saveState()
  syncTrayMenu()
}

function toggleCompanion() {
  if (!companionWindow || companionWindow.isDestroyed()) {
    createCompanionWindow()
    return
  }
  if (companionWindow.isVisible()) {
    companionWindow.hide()
    stopMovement()
  } else {
    companionWindow.showInactive()
    scheduleRoam()
  }
  syncTrayMenu()
}

function registerIpcHandlers() {
  ipcMain.handle('companion:get-identity', () => identity)
  ipcMain.handle('companion:get-battery', () => readBatteryStatus())
  ipcMain.handle('desktop:save-openai-api-key', async (event, value) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Only the Tutor AI app can update its AI connection.')
    if (typeof value !== 'string' || value.trim().length < 20 || value.trim().length > 500 || /[\r\n]/.test(value)) {
      throw new Error('Enter a valid API key between 20 and 500 characters.')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Windows secure storage is unavailable, so the API key cannot be saved safely.')
    }
    const encryptedKey = safeStorage.encryptString(value.trim()).toString('base64')
    await writeFile(aiCredentialPath, JSON.stringify({ version: 1, encryptedKey }), 'utf8')
    await restartApi()
    return { configured: true }
  })
  ipcMain.handle('desktop:disconnect-openai-api-key', async (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Only the Tutor AI app can update its AI connection.')
    await writeFile(aiCredentialPath, JSON.stringify({ version: 1, disabled: true }), 'utf8')
    await restartApi()
    return { configured: false }
  })
  ipcMain.handle('companion:recognize-speech', (event) => {
    if (event.sender !== companionWindow?.webContents) throw new Error('Only the desktop companion can use voice input.')
    if (process.platform !== 'win32') throw new Error('Offline push-to-talk is currently supported on Windows only.')
    if (speechProcess) throw new Error('Speech recognition is already running.')
    return recognizeWindowsSpeech()
  })
  ipcMain.on('companion:stop-speech', (event) => {
    if (event.sender === companionWindow?.webContents && speechProcess) speechProcess.kill()
  })
  ipcMain.on('companion:identity', (event, next) => {
    if (event.sender !== mainWindow?.webContents || !next || typeof next !== 'object') return
    identity = {
      displayName: typeof next.displayName === 'string' ? next.displayName.slice(0, 100) : '',
      tutorName: typeof next.tutorName === 'string' && next.tutorName.trim() ? next.tutorName.slice(0, 100) : 'Alex',
      authenticated: Boolean(next.authenticated),
    }
    companionWindow?.webContents.send('companion:identity', identity)
  })
  ipcMain.on('companion:set-paused', (event, nextPaused) => {
    if (event.sender === companionWindow?.webContents) setPaused(nextPaused)
  })
  ipcMain.on('companion:open-tutor', (event) => {
    if (event.sender === companionWindow?.webContents) openMainWindow(true)
  })
  ipcMain.on('companion:hide', (event) => {
    if (event.sender === companionWindow?.webContents) toggleCompanion()
  })
  ipcMain.on('companion:set-interactive', (event, interactive) => {
    if (event.sender === companionWindow?.webContents && companionWindow && !companionWindow.isDestroyed()) {
      companionWindow.setIgnoreMouseEvents(!interactive, { forward: true })
    }
  })
  ipcMain.on('companion:begin-drag', (event, point) => {
    if (event.sender !== companionWindow?.webContents ||
        !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
    stopMovement()
    isDragging = true
    dragOrigin = { pointerX: point.x, pointerY: point.y, ...companionWindow.getBounds() }
    companionWindow.setIgnoreMouseEvents(false)
  })
  ipcMain.on('companion:drag-to', (event, point) => {
    if (event.sender !== companionWindow?.webContents || !isDragging ||
        !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
    position = positionOnScreen({
      x: dragOrigin.x + point.x - dragOrigin.pointerX,
      y: dragOrigin.y + point.y - dragOrigin.pointerY,
    })
    companionWindow.setPosition(position.x, position.y, false)
  })
  ipcMain.on('companion:end-drag', (event) => {
    if (event.sender !== companionWindow?.webContents || !isDragging) return
    isDragging = false
    dragOrigin = undefined
    companionWindow.setIgnoreMouseEvents(false)
    saveState()
    scheduleRoam()
  })
}

function recognizeWindowsSpeech() {
  return new Promise((resolve, reject) => {
    const script = [
      '$ErrorActionPreference = \'Stop\'',
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Speech',
      '$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine',
      '$engine.SetInputToDefaultAudioDevice()',
      '$engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
      '$engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(8)',
      '$engine.BabbleTimeout = [TimeSpan]::FromSeconds(4)',
      '$result = $engine.Recognize([TimeSpan]::FromSeconds(12))',
      'if ($null -eq $result) { exit 3 }',
      '[Console]::WriteLine($result.Text)',
      '$engine.Dispose()',
    ].join('; ')
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', script], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    speechProcess = child
    let output = ''
    let errorOutput = ''
    let settled = false
    const finish = (error, transcript) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      if (speechProcess === child) speechProcess = undefined
      if (error) reject(error)
      else resolve(transcript)
    }
    const timeout = setTimeout(() => {
      child.kill()
      finish(new Error('Offline speech recognition timed out. Please try again.'))
    }, 25_000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => { errorOutput += chunk })
    child.once('error', (error) => finish(new Error(`Could not start offline speech recognition: ${error.message}`)))
    child.once('close', (code) => {
      if (code === 0) {
        const transcript = output.trim()
        finish(transcript ? null : new Error('I did not hear any words. Please try speaking again.'), transcript)
      } else if (code === 3) {
        finish(new Error('I did not hear any words. Please try speaking again.'))
      } else if (code !== null) {
        const details = errorOutput.trim()
        finish(new Error(details
          ? `Windows offline speech recognition failed: ${details}`
          : `Windows offline speech recognition exited with code ${code}. Check that a Windows speech-recognition engine and microphone are available.`))
      } else {
        finish(new Error('Speech recognition was stopped.'))
      }
    })
  })
}

function readBatteryStatus() {
  if (process.platform !== 'win32') return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "Get-CimInstance Win32_Battery | Select-Object -First 1 | ForEach-Object { '{0},{1}' -f $_.EstimatedChargeRemaining, $_.BatteryStatus }",
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    let errorOutput = ''
    let settled = false
    const timeout = setTimeout(() => {
      child.kill()
      if (!settled) {
        settled = true
        reject(new Error('Timed out while reading the Windows battery status.'))
      }
    }, 5000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => { errorOutput += chunk })
    child.once('error', (error) => {
      clearTimeout(timeout)
      if (!settled) {
        settled = true
        reject(error)
      }
    })
    child.once('close', (code) => {
      clearTimeout(timeout)
      if (settled) return
      settled = true
      if (code !== 0) {
        reject(new Error(errorOutput.trim() || `Windows battery query exited with code ${code}.`))
        return
      }
      const match = output.trim().match(/^(\d{1,3}),(\d{1,2})$/)
      if (!match) {
        resolve(null)
        return
      }
      resolve({
        percentage: Number(match[1]),
        charging: [6, 7, 8, 9].includes(Number(match[2])),
      })
    })
  })
}

const hasInstanceLock = app.requestSingleInstanceLock()
if (process.platform === 'win32') app.setAppUserModelId('com.universitytutor.ai')
if (!hasInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) openMainWindow()
  })
  app.whenReady().then(async () => {
    try {
      registerIpcHandlers()
      await loadState()
      await startApi()
      session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
        const isCompanion = webContents === companionWindow?.webContents
        const isAudioCapture = permission === 'media' && details.mediaTypes?.includes('audio')
        callback(isCompanion && isAudioCapture)
      })
      createTray()
      createMainWindow()
      createCompanionWindow()
      const handleScreenChange = () => {
        if (!companionWindow || companionWindow.isDestroyed()) return
        position = positionOnScreen(companionWindow.getBounds())
        companionWindow.setPosition(position.x, position.y)
        saveState()
      }
      screen.on('display-metrics-changed', handleScreenChange)
      screen.on('display-added', handleScreenChange)
      screen.on('display-removed', handleScreenChange)
    } catch (error) {
      console.error('Could not start University Tutor AI:', error)
      dialog.showErrorBox('Could not start Tutor AI', error instanceof Error ? error.message : String(error))
      isQuitting = true
      apiProcess?.kill()
      app.quit()
    }
  })
}

app.on('before-quit', () => {
  isQuitting = true
  speechProcess?.kill()
  stopMovement()
  clearTimeout(saveTimer)
  try {
    writeFileSync(statePath, JSON.stringify(currentState(), null, 2), 'utf8')
  } catch (error) {
    console.error('Could not save desktop companion preferences:', error)
  }
  if (apiProcess && apiProcess.exitCode === null) apiProcess.kill()
})
