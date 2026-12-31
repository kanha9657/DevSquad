// Keeps unfinished reports and unsent submissions on this device (IndexedDB can store photos).
import { complaints } from './api'

export const OUTBOX_EVENT = 'sahayak:outbox'
const DB_NAME = 'sahayak-outbox'

export const userKey = (user) => String(user?._id || user?.id || user?.email || 'citizen')

export const newRequestId = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`

const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore('pending', { keyPath: 'id' })
    req.result.createObjectStore('drafts', { keyPath: 'userId' })
  }
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})

const run = async (store, mode, action) => {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode)
      const req = action(tx.objectStore(store))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

// Storage can be unavailable (private mode): drafts are a convenience, so fail quietly.
export const saveDraft = (userId, draft) => run('drafts', 'readwrite', (s) => s.put({ ...draft, userId })).catch(() => {})
export const loadDraft = (userId) => run('drafts', 'readonly', (s) => s.get(userId)).catch(() => undefined)
export const clearDraft = (userId) => run('drafts', 'readwrite', (s) => s.delete(userId)).catch(() => {})

export const listPending = (userId) =>
  run('pending', 'readonly', (s) => s.getAll()).then((all) => all.filter((p) => p.userId === userId)).catch(() => [])
export const removePending = async (id) => {
  await run('pending', 'readwrite', (s) => s.delete(id)).catch(() => {})
  window.dispatchEvent(new Event(OUTBOX_EVENT))
}

// Worth retrying: no network, timeout, server trouble, rate limit or an expired login.
const retryable = (error) =>
  error?.name === 'AbortError' || [0, 401, 408, 429].includes(error?.status) || error?.status >= 500

const send = (item) => {
  const form = new FormData()
  form.append('clientRequestId', item.id)
  item.fields.forEach(([key, value]) => form.append(key, value))
  item.files.forEach((file) => form.append('images', file))
  return complaints.create(form)
}

/** Saves first, then sends. Returns { queued: false, response } or { queued: true }. */
export async function submitSafely(userId, { id, fields, files }) {
  const item = { id, userId, fields, files }
  const stored = await run('pending', 'readwrite', (s) => s.put(item)).then(() => true, () => false)
  try {
    if (stored && navigator.onLine === false) {
      window.dispatchEvent(new Event(OUTBOX_EVENT))
      return { queued: true }
    }
    const response = await send(item)
    if (stored) await removePending(id)
    return { queued: false, response }
  } catch (error) {
    if (stored && retryable(error)) {
      window.dispatchEvent(new Event(OUTBOX_EVENT))
      return { queued: true }
    }
    if (stored) await removePending(id)
    throw error
  }
}

let flushing = null

/** Sends everything waiting. The same id is reused, so the server never creates a second ticket. */
export function flushPending(userId) {
  flushing ||= (async () => {
    const sent = []
    for (const item of await listPending(userId)) {
      try {
        const response = await send(item)
        await removePending(item.id)
        sent.push(response)
      } catch (error) {
        if (retryable(error)) break
        // Rejected by the server: keep it so the citizen can see why and decide.
        await run('pending', 'readwrite', (s) => s.put({ ...item, error: error.message })).catch(() => {})
      }
    }
    return sent
  })().finally(() => { flushing = null })
  return flushing
}
