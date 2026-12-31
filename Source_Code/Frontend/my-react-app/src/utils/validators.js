// Client-side rules mirroring the backend's express-validator rules.
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v || '')
export const isIndianMobile = (v) => /^(\+91)?[6-9]\d{9}$/.test(v || '')

export const passwordChecks = (pw = '') => [
  { ok: pw.length >= 8 && pw.length <= 72, label: '8–72 characters' },
  { ok: /[A-Za-z]/.test(pw), label: 'At least one letter' },
  { ok: /\d/.test(pw), label: 'At least one digit' },
]
export const passwordScore = (pw = '') => {
  const checks = passwordChecks(pw).filter((c) => c.ok).length
  return checks + (pw.length >= 12 && /[^A-Za-z0-9]/.test(pw) ? 1 : 0)
}
export const isStrongPassword = (pw) => passwordChecks(pw).every((c) => c.ok)

export const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/
export const ACCOUNT_NO = /^\d{9,18}$/
