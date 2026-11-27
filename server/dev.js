import { spawn } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const viteCli = resolve(root, 'node_modules', 'vite', 'bin', 'vite.js')
const api = spawn(process.execPath, [resolve(root, 'server', 'index.js')], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
})
const frontend = spawn(process.execPath, [viteCli, '--host', '127.0.0.1', '--port', '3000', '--strictPort'], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
})

let stopping = false
const stop = (code = 0) => {
  if (stopping) return
  stopping = true
  for (const child of [api, frontend]) {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
  process.exitCode = code
}

for (const child of [api, frontend]) {
  child.on('error', (error) => {
    console.error('Could not start the development server:', error)
    stop(1)
  })
  child.on('exit', (code) => {
    if (stopping) return
    if (child === api && code === 0) {
      console.log('Using the existing API process; keeping the Vite frontend running.')
      return
    }
    stop(code || 0)
  })
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
