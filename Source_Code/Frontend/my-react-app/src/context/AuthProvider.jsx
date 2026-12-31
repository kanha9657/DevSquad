import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { AuthContext } from './auth-context'
import { auth } from '../services/api'
import { UNAUTHORIZED_EVENT } from '../services/http'

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const userRef = useRef(null)

  useEffect(() => { userRef.current = user }, [user])

  // Restore the session from the httpOnly cookie on first load.
  useEffect(() => {
    let alive = true
    auth.me()
      .then((d) => alive && setUser(d.user))
      .catch(() => {})
      .finally(() => alive && setReady(true))
    return () => { alive = false }
  }, [])

  // Any 401 from a protected endpoint means the session expired or was revoked.
  useEffect(() => {
    const onExpired = () => {
      if (!userRef.current) return
      setUser(null)
      toast.error('Your session has expired. Please sign in again.', { id: 'session-expired' })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onExpired)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onExpired)
  }, [])

  const login = useCallback(async (email, password) => {
    const { user: u } = await auth.login(email, password)
    setUser(u)
    return u
  }, [])

  const register = useCallback(async (payload) => {
    const res = await auth.register(payload)
    // When email verification is required the backend does not start a session.
    const verified = res.user?.isVerified !== false
    if (verified) setUser(res.user)
    return { user: res.user, verified, message: res.message }
  }, [])

  const logout = useCallback(async () => {
    try { await auth.logout() } catch { /* cookie may already be gone */ }
    setUser(null)
  }, [])

  const refresh = useCallback(async () => {
    const d = await auth.me()
    setUser(d.user)
    return d.user
  }, [])

  const value = useMemo(
    () => ({ user, ready, login, register, logout, refresh, setUser }),
    [user, ready, login, register, logout, refresh]
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
