const BASE = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, { status = 0, errors = [] } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
  /** Field-level messages keyed by field name, from express-validator responses. */
  get fieldErrors() {
    return Object.fromEntries((this.errors || []).filter((e) => e?.field).map((e) => [e.field, e.message]))
  }
}

export const UNAUTHORIZED_EVENT = 'sahayak:unauthorized'

const buildUrl = (path, params) => {
  const url = `${BASE}${path}`
  if (!params) return url
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.append(k, String(v))
  })
  const s = qs.toString()
  return s ? `${url}?${s}` : url
}

/**
 * Thin fetch wrapper. Auth is an httpOnly cookie set by the backend, so every call
 * sends credentials. No token is ever stored in JS-accessible storage.
 */
export async function request(path, { method = 'GET', params, body, form, signal, silent401 = false } = {}) {
  const headers = { Accept: 'application/json' }
  let payload
  if (form) payload = form
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let res
  try {
    res = await fetch(buildUrl(path, params), { method, headers, body: payload, credentials: 'include', signal })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new ApiError('Cannot reach the server. Check your connection and that the backend is running.', { status: 0 })
  }

  let json = null
  try { json = await res.json() } catch { /* empty or non-JSON body */ }

  if (!res.ok) {
    if (res.status === 401 && !silent401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    const message = json?.message || (res.status === 429 ? 'Too many requests. Please slow down.' : `Request failed (${res.status})`)
    throw new ApiError(message, { status: res.status, errors: json?.errors })
  }
  return json ?? { success: true }
}

export const get = (path, params, opts) => request(path, { ...opts, params })
export const post = (path, body, opts) => request(path, { ...opts, method: 'POST', body })
export const put = (path, body, opts) => request(path, { ...opts, method: 'PUT', body })
export const patch = (path, body, opts) => request(path, { ...opts, method: 'PATCH', body })
export const postForm = (path, form) => request(path, { method: 'POST', form })
export const putForm = (path, form) => request(path, { method: 'PUT', form })

/** Unwraps `{ success, message, data }` -> data */
export const data = (p) => p.then((r) => r.data ?? {})
/** Keeps message + data, for flows that show the server's message. */
export const withMessage = (p) => p.then((r) => ({ message: r.message, ...(r.data ?? {}) }))
