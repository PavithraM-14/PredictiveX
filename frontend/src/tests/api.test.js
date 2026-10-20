import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, getToken, setToken } from '../services/api'

const store = {}
beforeEach(() => {
  Object.keys(store).forEach((k) => delete store[k])
  vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v) }, removeItem: (k) => { delete store[k] } })
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
})
afterEach(() => vi.unstubAllGlobals())

const reply = (status, json) => vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => json })

describe('api client', () => {
  it('sends the JWT as a Bearer header and a JSON body', async () => {
    setToken('abc')
    const f = reply(200, { ok: 1 })
    vi.stubGlobal('fetch', f)
    await api('/machines', { method: 'POST', body: { a: 1 }, params: { limit: 5, skip: '' } })
    const [url, init] = f.mock.calls[0]
    expect(url).toMatch(/\/machines\?limit=5$/)
    expect(init.headers.Authorization).toBe('Bearer abc')
    expect(init.body).toBe('{"a":1}')
  })

  it('turns FastAPI validation errors into one readable message', async () => {
    vi.stubGlobal('fetch', reply(422, { detail: [{ loc: ['body', 'machine_name'], msg: 'String should have at least 1 character' }] }))
    await expect(api('/machines', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 422, message: 'machine_name: String should have at least 1 character' })
  })

  it('surfaces string errors, e.g. a 409 conflict', async () => {
    vi.stubGlobal('fetch', reply(409, { detail: 'Machine name already exists' }))
    await expect(api('/machines')).rejects.toBeInstanceOf(ApiError)
  })

  it('a 401 on a normal request signals logout, but not on the login call itself', async () => {
    vi.stubGlobal('fetch', reply(401, { detail: 'Invalid token' }))
    await expect(api('/machines')).rejects.toMatchObject({ status: 401 })
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1)
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 401 })
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1)
  })

  it('reports an unreachable backend in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(api('/health')).rejects.toMatchObject({ status: 0, message: expect.stringContaining('Cannot reach the PredictiveX API') })
  })

  it('token storage survives a blocked localStorage', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => {} })
    expect(getToken()).toBeNull()
    expect(() => setToken('x')).not.toThrow()
  })
})
