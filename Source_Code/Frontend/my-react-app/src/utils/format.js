const dateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const inrFmt2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const numFmt = new Intl.NumberFormat('en-IN')

export const formatDate = (d) => (d ? dateFmt.format(new Date(d)) : '—')
export const formatDateTime = (d) => (d ? dateTimeFmt.format(new Date(d)) : '—')
export const formatINR = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100
  return Number.isInteger(v) ? inrFmt.format(v) : inrFmt2.format(v)
}
export const formatNumber = (n) => numFmt.format(Number(n) || 0)
export const formatPct = (v, digits = 0) => (v == null || Number.isNaN(v) ? '—' : `${(v * 100).toFixed(digits)}%`)

export const timeAgo = (d) => {
  if (!d) return '—'
  const diff = Date.now() - new Date(d).getTime()
  const s = Math.round(diff / 1000)
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hr ago`
  const days = Math.round(h / 24)
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`
  return formatDate(d)
}

export const hoursToText = (h) => {
  if (h == null || Number.isNaN(h)) return '—'
  if (h < 1) return `${Math.round(h * 60)} min`
  if (h < 48) return `${Math.round(h)} hr`
  return `${Math.round(h / 24)} days`
}

export const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'U'

export const firstName = (name = '') => name.trim().split(/\s+/)[0] || 'there'

export const truncate = (s = '', n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Deadline progress for an active complaint. Returns null when no deadline is set. */
export const slaProgress = (c) => {
  if (!c?.deadline) return null
  const end = new Date(c.deadline).getTime()
  const start = new Date(c.approvedAt || c.createdAt).getTime()
  const now = Date.now()
  const total = Math.max(end - start, 1)
  const pct = Math.min(Math.max((now - start) / total, 0), 1)
  return { pct, remainingMs: end - now, overdue: now > end }
}

export const remainingText = (ms) => {
  const abs = Math.abs(ms)
  const h = abs / 3600000
  const txt = h < 1 ? `${Math.max(1, Math.round(abs / 60000))} min` : h < 48 ? `${Math.round(h)} hr` : `${Math.round(h / 24)} days`
  return ms < 0 ? `${txt} overdue` : `${txt} left`
}

export const mapsLink = (loc = {}) => {
  if (loc.latitude != null && loc.longitude != null) return `https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`
  const q = [loc.address, loc.locality, loc.taluka, loc.district].filter(Boolean).join(', ')
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null
}

export const locationText = (loc = {}) => {
  if (!loc) return '—';
  if (loc.address) return loc.address;

  const legacy = [loc.locality, loc.taluka, loc.district].filter(Boolean).join(', ');
  if (legacy) return legacy;

  if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
    return `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`;
  }

  return '—';
};
export const monthKey = (d) => {
  const dt = new Date(d)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
}
export const monthLabel = (key) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short' })
}

export const statusLabelSafe = (s) => (s ? s.replaceAll('_', ' ') : '—')
