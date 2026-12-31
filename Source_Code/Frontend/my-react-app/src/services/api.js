
import {
  get,
  post,
  put,
  patch,
  postForm,
  putForm,
  data,
  withMessage,
  request,
} from './http'

// ---------- auth ----------
export const auth = {
  login: (email, password) =>
    data(post('/auth/login', { email, password }, { silent401: true })),

  register: (payload) =>
    withMessage(post('/auth/register', payload, { silent401: true })),

  logout: () =>
    post('/auth/logout', undefined, { silent401: true }),

  me: () =>
    data(get('/auth/me', undefined, { silent401: true })),

  updateProfile: (form) =>
    data(putForm('/auth/profile', form)),

  forgotPassword: (email) =>
    withMessage(post('/auth/forgot-password', { email })),

  verifyOtp: ({ email, otp, purpose }) =>
    withMessage(
      post('/auth/verify-otp', { email, otp, purpose }, { silent401: true })
    ),

  resetPassword: ({ resetToken, newPassword }) =>
    withMessage(post('/auth/reset-password', { resetToken, newPassword })),
}

// ---------- citizen: complaints ----------
export const complaints = {
  // Fetch active categories from MongoDB
  categories: () =>
    data(get('/complaints/categories')),

  // Validate complaint text before creating a ticket.
  // Requires a matching POST /complaints/validate backend route.
  validate: (payload) =>
    data(post('/complaints/validate', payload)),

  // Generate AI-assisted complaint draft
  draft: (payload) =>
    data(post('/complaints/draft', payload)),

  // Transcribe recorded mic audio or uploaded audio file via Whisper intake agent
  transcribe: (audioFile, language) => {
    const form = new FormData()
    const name = audioFile?.name || 'complaint.webm'
    form.append('file', audioFile, name)
    const normalizedLang = String(language || '').trim().toLowerCase().split('-')[0]
    if (['en', 'hi', 'mr'].includes(normalizedLang)) {
      form.append('language', normalizedLang)
    }
    return data(postForm('/complaints/transcribe', form))
  },

  // Create a new complaint
  create: (form) =>
    data(postForm('/complaints', form)),

  // Fetch citizen complaints
  mine: (params) =>
    data(get('/complaints/my', params)),

  // Get complaint by ID
  get: (id) =>
    data(get(`/complaints/${id}`)),

  // Track complaint using ticket ID
  track: (ticketId) =>
    data(get(`/complaints/track/${encodeURIComponent(ticketId)}`)),

  // Complaint history
  history: (id) =>
    data(get(`/complaints/${id}/history`)),

  // Dispute complaint
  confirmRepair: (id, answer) =>
    withMessage(post(`/complaints/${id}/confirm-repair`, { answer })),

  dispute: (id, reason) =>
    withMessage(post(`/complaints/${id}/dispute`, { reason })),

  // Submit rating
  rate: (id, rating, feedback) =>
    data(
      post(`/complaints/${id}/rating`, {
        rating,
        feedback: feedback || undefined,
      })
    ),
}

// ---------- officer ----------
export const officer = {
 
  complaints: (params) =>
    data(get('/officer/complaints', params)),

  complaint: (id) =>
    data(get(`/officer/complaints/${id}`)),

  approve: (id, body) =>
    withMessage(post(`/officer/complaints/${id}/approve`, body)),

  reject: (id, reason) =>
    withMessage(post(`/officer/complaints/${id}/reject`, { reason })),

  assign: (id, body) =>
    withMessage(patch(`/officer/complaints/${id}/assign`, body)),

  setStatus: (id, status, note) =>
    withMessage(
      patch(`/officer/complaints/${id}/status`, {
        status,
        note: note || undefined,
      })
    ),

  analytics: () =>
    data(get('/officer/analytics')),

  incidents: (params) =>
    data(get('/officer/incidents', params)),

  incident: (id) =>
    data(get(`/officer/incidents/${id}`)),

  workers: (params) =>
    data(get('/officer/workers', params)),

  hotspots: (params) =>
    data(get('/officer/hotspots', params)),

  complaints: (params) => data(get('/officer/complaints', params)),
  complaint: (id) => data(get(`/officer/complaints/${id}`)),
  approve: (id, body) => withMessage(post(`/officer/complaints/${id}/approve`, body)),
  reject: (id, reason) => withMessage(post(`/officer/complaints/${id}/reject`, { reason })),
  assign: (id, body) => withMessage(patch(`/officer/complaints/${id}/assign`, body)),
  setStatus: (id, status, note) => withMessage(patch(`/officer/complaints/${id}/status`, { status, note: note || undefined })),
  analytics: () => data(get('/officer/analytics')),
  incidents: (params) => data(get('/officer/incidents', params)),
  incident: (id) => data(get(`/officer/incidents/${id}`)),
  // Added alongside this frontend (see backend/controllers/officer.controller.js). Falls back gracefully if absent.
  workers: (params) => data(get('/officer/workers', params)),
  hotspots: (params) => data(get('/officer/hotspots', params)),
  // AI generated daily report (GET /officer/report). Can take 5-10 seconds.
  report: () => data(get('/officer/report')),

}

// ---------- worker ----------
export const worker = {
  dashboard: () =>
    data(get('/worker/dashboard')),

  complaints: (params) =>
    data(get('/worker/complaints', params)),

  setAvailability: (status) =>
    withMessage(patch('/worker/availability', { status })),

  applyLeave: (body) =>
    withMessage(post('/worker/apply-leave', body)),

  start: (id) =>
    withMessage(patch(`/worker/complaints/${id}/start`)),

  complete: (id, form) =>
    withMessage(postForm(`/worker/complaints/${id}/complete`, form)),

  salary: () =>
    data(get('/worker/salary')),
}

// ---------- withdrawals ----------
export const withdrawals = {
  saveBank: (body) =>
    data(put('/withdrawals/bank-details', body)),

  getBank: () =>
    data(get('/withdrawals/bank-details')),

  request: (amount) =>
    data(post('/withdrawals', { amount })),

  history: (params) =>
    data(get('/withdrawals/history', params)),
}

// ---------- admin ----------
export const admin = {
  users: (params) =>
    data(get('/admin/users', params)),

  createUser: (body) =>
    data(post('/admin/users', body)),

  updateUser: (id, body) =>
    data(patch(`/admin/users/${id}`, body)),

  complaints: (params) =>
    data(get('/admin/complaints', params)),

  categories: () =>
    data(get('/admin/categories')),

  createCategory: (body) =>
    data(post('/admin/categories', body)),

  updateCategory: (id, body) =>
    data(put(`/admin/categories/${id}`, body)),

  departments: () =>
    data(get('/admin/departments')),

  createDepartment: (body) =>
    data(post('/admin/departments', body)),

  updateDepartment: (id, body) =>
    data(put(`/admin/departments/${id}`, body)),

  auditLogs: (params) =>
    data(get('/admin/audit-logs', params)),

  withdrawals: (params) =>
    data(get('/admin/withdrawals', params)),

  withdrawalStats: () =>
    data(get('/admin/withdrawals/stats')),

  approveWithdrawal: (id) =>
    withMessage(patch(`/admin/withdrawals/${id}/approve`)),

  rejectWithdrawal: (id, reason) =>
    withMessage(patch(`/admin/withdrawals/${id}/reject`, { reason })),
}

// ---------- notifications ----------
export const notifications = {
  list: (params) =>
    data(get('/notifications', params)),

  markRead: (id) =>
    data(patch(`/notifications/${id}/read`)),

  markAllRead: () =>
    data(patch('/notifications/read-all')),
}

// ---------- coupons ----------
export const coupons = {
  list: () =>
    data(get('/coupons')),

  create: (discountPercent) =>
    data(post('/coupons', { discountPercent })),

  redeem: (code) =>
    data(post(`/coupons/${encodeURIComponent(code)}/redeem`)),
}

// ---------- solutions ----------
export const solutions = {
  list: (params) =>
    data(get('/solutions', params)),

  create: (body) =>
    data(post('/solutions', body)),

  like: (id) =>
    data(post(`/solutions/${id}/like`)),

  dislike: (id) =>
    data(post(`/solutions/${id}/dislike`)),
}

// ---------- system ----------
export const system = {
  health: () =>
    request('/health', { silent401: true }),
}

// ---------- department tasks ----------
export const tasks = {
  list: (complaintId) => data(get(complaintId ? `/tasks?complaintId=${complaintId}` : '/tasks')),
  create: (payload) => data(post('/tasks', payload)),
  act: (id, payload) => withMessage(patch(`/tasks/${id}`, payload)),
}
