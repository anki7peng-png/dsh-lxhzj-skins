function loopback(host) {
  return host === 'localhost' || host === '::1' || /^127(?:\.\d{1,3}){3}$/.test(host)
}

// DSH Desktop forwards requests to the local host with a session cookie.
export function isLocalNotificationRequest(req, connection) {
  try {
    const service = typeof connection === 'function' ? connection() : connection
    if (typeof service?.requestRejection === 'function' && typeof service.requestRejection(req) === 'number') return false
    const peer = String(req.socket?.remoteAddress ?? '').replace(/^::ffff:/i, '').toLowerCase()
    if (!loopback(peer)) return false
    const rawHost = req.headers.host
    if (typeof rawHost !== 'string' || !/^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(rawHost)) return false
    const host = new URL(`http://${rawHost}`)
    if (!loopback(host.hostname.replace(/^\[|\]$/g, '').toLowerCase())) return false
    const origin = req.headers.origin
    if (!origin || origin === 'dsh-app://app') return true
    const parsed = new URL(origin)
    if (!['http:', 'https:'].includes(parsed.protocol)) return false
    const originPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80')
    const hostPort = host.port || (req.socket?.encrypted ? '443' : '80')
    return parsed.hostname.toLowerCase() === host.hostname.toLowerCase() && originPort === hostPort
  } catch { return false }
}

export function respondJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text) })
  res.end(text)
}
