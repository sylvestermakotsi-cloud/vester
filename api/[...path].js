export const config = { api: { bodyParser: false } }

const requestHeaders = ['accept', 'authorization', 'content-type', 'cookie', 'x-file-name']
const hopByHopHeaders = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const sendError = (res, status, error) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ error }))
}

export default async function apiProxy(req, res) {
  const configuredBackendUrl = process.env.BACKEND_URL
  if (!configuredBackendUrl) {
    sendError(res, 503, 'The app API is not configured. Set BACKEND_URL in the Vercel project settings.')
    return
  }

  let backend
  try {
    backend = new URL(configuredBackendUrl)
  } catch (error) {
    console.error('BACKEND_URL is not a valid URL:', error)
    sendError(res, 500, 'The app API is not configured correctly.')
    return
  }
  if (!['http:', 'https:'].includes(backend.protocol) || (process.env.NODE_ENV === 'production' && backend.protocol !== 'https:')) {
    sendError(res, 500, 'BACKEND_URL must use HTTPS in production.')
    return
  }

  let target
  try {
    target = new URL(req.url || '/', backend.origin)
    if (target.pathname === '/api/proxy') {
      const proxyPath = target.searchParams.get('__vesterProxyPath')
      if (!proxyPath || proxyPath.startsWith('/') || proxyPath.includes('\\') || /[?#]/.test(proxyPath)) {
        sendError(res, 404, 'This endpoint does not exist.')
        return
      }

      const query = new URLSearchParams(target.searchParams)
      query.delete('__vesterProxyPath')
      target = new URL(`/api/${proxyPath}`, backend.origin)
      target.search = query.toString()
    }
  } catch (error) {
    console.error('Could not construct the app API URL:', error)
    sendError(res, 400, 'The app API request URL is invalid.')
    return
  }
  if (target.origin !== backend.origin || !target.pathname.startsWith('/api/')) {
    sendError(res, 404, 'This endpoint does not exist.')
    return
  }

  const headers = new Headers()
  for (const name of requestHeaders) {
    const value = req.headers[name]
    if (typeof value === 'string') headers.set(name, value)
  }
  const method = req.method || 'GET'
  const diagnosticsEnabled = process.env.API_PROXY_DIAGNOSTICS === 'true'
  try {
    if (diagnosticsEnabled) {
      console.info('[api-proxy] forwarding request', { method, path: target.pathname })
    }
    const response = await fetch(target, {
      method,
      headers,
      ...(['GET', 'HEAD'].includes(method) ? {} : { body: req, duplex: 'half' }),
    })
    if (diagnosticsEnabled) {
      console.info('[api-proxy] backend response', { method, path: target.pathname, status: response.status })
    }
    const responseHeaders = {}
    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie' && !hopByHopHeaders.has(name)) responseHeaders[name] = value
    }
    const cookies = response.headers.getSetCookie?.()
    if (cookies?.length) responseHeaders['Set-Cookie'] = cookies
    else {
      const cookie = response.headers.get('set-cookie')
      if (cookie) responseHeaders['Set-Cookie'] = cookie
    }
    const body = Buffer.from(await response.arrayBuffer())
    res.writeHead(response.status, responseHeaders)
    res.end(body)
  } catch (error) {
    if (diagnosticsEnabled) {
      console.error('[api-proxy] backend request failed', {
        method,
        path: target.pathname,
        errorName: error instanceof Error ? error.name : 'unknown',
      })
    }
    sendError(res, 502, 'The app server is unavailable. Please try again later.')
  }
}
