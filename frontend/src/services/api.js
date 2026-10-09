// Thin fetch wrapper: JWT header, JSON handling, unified errors. All data comes from the backend.
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')
export const WS_URL = API_BASE.replace(/^http/, 'ws') + '/ws'
export const TOKEN_KEY = 'px_token'

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } }
export const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY) } catch { /* private mode */ } }

export class ApiError extends Error {
  constructor(status, message, detail) { super(message); this.status = status; this.detail = detail }
}

function qs(params) {
  if (!params) return ''
  const p = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.append(k, v) })
  const s = p.toString()
  return s ? `?${s}` : ''
}

function messageFrom(detail, status) {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => `${(d.loc || []).slice(1).join('.') || 'input'}: ${d.msg}`).join('; ')
  return `Request failed (${status})`
}

export async function api(path, { method = 'GET', body, params, blob } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(`${API_BASE}${path}${qs(params)}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    throw new ApiError(0, 'Cannot reach the PredictiveX API. Is the backend running?')
  }
  if (res.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('px:unauthorized'))
  if (!res.ok) {
    let detail
    try { detail = (await res.json()).detail } catch { /* not json */ }
    throw new ApiError(res.status, messageFrom(detail, res.status), detail)
  }
  if (res.status === 204) return null
  return blob ? res.blob() : res.json()
}

export async function downloadCsv(path, params, filename) {
  const blob = await api(path, { params, blob: true })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
