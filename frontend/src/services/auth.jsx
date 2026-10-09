import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, getToken, setToken } from './api'

const AuthCtx = createContext(null)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setTok] = useState(getToken())
  const [loading, setLoading] = useState(!!getToken())

  const logout = useCallback(async () => {
    try { if (getToken()) await api('/auth/logout', { method: 'POST' }) } catch { /* ignore */ }
    setToken(null); setTok(null); setUser(null)
  }, [])

  useEffect(() => {
    if (!token) { setLoading(false); return }
    api('/auth/me').then(setUser).catch(() => { setToken(null); setTok(null) }).finally(() => setLoading(false))
  }, [token])

  useEffect(() => {
    const h = () => { setToken(null); setTok(null); setUser(null) }
    window.addEventListener('px:unauthorized', h)
    return () => window.removeEventListener('px:unauthorized', h)
  }, [])

  const login = useCallback(async (username, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { username, password } })
    setToken(r.access_token); setUser(r.user); setTok(r.access_token)
    return r.user
  }, [])

  const value = useMemo(() => ({ user, token, loading, login, logout, setUser, isAdmin: user?.role === 'admin' }), [user, token, loading, login, logout])
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}
