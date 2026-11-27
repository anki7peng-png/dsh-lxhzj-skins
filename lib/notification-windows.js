import { execFile } from 'node:child_process'
import { win32 } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isLocalNotificationRequest, respondJson } from './notification-http.js'

export const WINDOWS_FOCUS_ROUTE = '/__luoxiaohei-skins/focus-window'
const FOCUS_SCRIPT = fileURLToPath(new URL('./focus-window.ps1', import.meta.url))

function focusDshWindow() {
  // The packaged DSH Host is spawned directly by the Electron main process.
  const parentPid = process.ppid
  if (!Number.isSafeInteger(parentPid) || parentPid <= 0) return Promise.resolve(false)
  const powershell = win32.join(process.env.SystemRoot || 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', FOCUS_SCRIPT, '-ProcessId', String(parentPid)]
  return new Promise(resolve => {
    execFile(powershell, args, { windowsHide: true, timeout: 8000, maxBuffer: 4096 }, (error, stdout) => {
      resolve(!error && stdout.trim() === 'FOCUSED=1')
    })
  })
}

export function createWindowsFocusHandler({ connection, focusWindow = focusDshWindow } = {}) {
  let pending
  return async (req, res) => {
    if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end()
    const service = typeof connection === 'function' ? connection() : connection
    if (req.headers['x-luoxiaohei-focus'] !== 'focus' || typeof service?.requestRejection !== 'function' ||
        !isLocalNotificationRequest(req, service)) {
      return respondJson(res, 403, { focused: false })
    }
    req.resume()
    pending ??= Promise.resolve().then(focusWindow).catch(() => false).finally(() => { pending = undefined })
    const focused = await pending === true
    respondJson(res, focused ? 200 : 503, { focused })
  }
}
