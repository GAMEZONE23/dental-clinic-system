export function isSameOriginRequest(request: Request): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false

  const origin = request.headers.get('origin')
  if (!origin) return true

  try {
    const originUrl = new URL(origin)
    const requestUrl = new URL(request.url)
    if (originUrl.origin === requestUrl.origin) return true

    const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
    return (
      process.env.NODE_ENV === 'development' &&
      requestUrl.hostname === '0.0.0.0' &&
      localHosts.has(originUrl.hostname) &&
      originUrl.protocol === requestUrl.protocol &&
      originUrl.port === requestUrl.port
    )
  } catch {
    return false
  }
}
