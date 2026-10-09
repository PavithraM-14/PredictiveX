import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { WS_URL } from '../services/api'
import { useAuth } from '../services/auth'

/**
 * Real-time store fed by the backend WebSocket (/ws).
 *  - prediction events (risk, RUL, factors) per machine
 *  - raw sensor readings -> rolling series for the trend charts
 *  - alert events -> toasts + a counter pages use to refresh their lists
 * Incoming events are buffered and flushed to React once per second to keep the UI smooth.
 */
const LiveCtx = createContext(null)
export const useLive = () => useContext(LiveCtx)

const MAX_POINTS = 900
const MAX_AGE_MS = 60 * 60 * 1000

export function LiveProvider({ children }) {
  const { token } = useAuth()
  const [conn, setConn] = useState('connecting') // connecting | open | closed
  const [lastUpdate, setLastUpdate] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [predictions, setPredictions] = useState({})
  const [latest, setLatest] = useState({})
  const [seriesVersion, setSeriesVersion] = useState(0)
  const [toasts, setToasts] = useState([])
  const [alertTick, setAlertTick] = useState(0)
  const [notifTick, setNotifTick] = useState(0)
  const [sim, setSim] = useState(null)
  const [warmup, setWarmup] = useState({})

  const series = useRef({})
  const pend = useRef({ pred: {}, latest: {}, dirty: false, warm: {} })
  const lastMsg = useRef(0)

  const seed = useCallback((machineId, sensorType, points) => {
    // merge REST history in front of / under the live points
    const m = (series.current[machineId] ||= {})
    const cur = m[sensorType] || []
    const map = new Map()
    points.forEach(([t, v]) => map.set(new Date(t).getTime(), v))
    cur.forEach((p) => map.set(p.t, p.v))
    m[sensorType] = [...map.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v })).slice(-MAX_POINTS)
    pend.current.dirty = true
  }, [])

  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  useEffect(() => {
    if (!token) return undefined
    let ws, retry = 0, closed = false, ping, timer

    const handle = (m) => {
      lastMsg.current = Date.now()
      const p = pend.current
      switch (m.type) {
        case 'reading': {
          const ts = new Date(m.timestamp).getTime()
          const mm = (series.current[m.machine_id] ||= {})
          const arr = (mm[m.sensor_type] ||= [])
          arr.push({ t: ts, v: m.value })
          if (arr.length > MAX_POINTS) arr.splice(0, arr.length - MAX_POINTS)
          ;(p.latest[m.machine_id] ||= {})[m.sensor_type] = { value: m.value, unit: m.unit, ts }
          p.dirty = true
          break
        }
        case 'prediction': p.pred[m.machine_id] = { ...m, receivedAt: Date.now() }; p.dirty = true; break
        case 'warmup': p.warm[m.machine_id] = m; p.dirty = true; break
        case 'alert': {
          setToasts((t) => [...t.slice(-3), { id: `${m.alert.alert_id}-${Date.now()}`, alert: m.alert }])
          setAlertTick((x) => x + 1)
          break
        }
        case 'alert_update': setAlertTick((x) => x + 1); break
        case 'notification': setNotifTick((x) => x + 1); break
        case 'simulator': setSim(m.status); break
        default: break
      }
    }

    const connect = () => {
      setConn('connecting')
      ws = new WebSocket(WS_URL)
      ws.onopen = () => { ws.send(JSON.stringify({ type: 'auth', token })) }
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data) } catch { return }
        if (m.type === 'hello') { retry = 0; setConn('open'); lastMsg.current = Date.now() }
        else handle(m)
      }
      ws.onclose = () => {
        setConn('closed')
        if (!closed) { retry += 1; timer = setTimeout(connect, Math.min(10000, 500 * 2 ** retry)) }
      }
      ws.onerror = () => ws.close()
    }
    connect()
    ping = setInterval(() => { if (ws && ws.readyState === 1) ws.send('ping') }, 20000)

    // flush buffered events to React once per second
    const flush = setInterval(() => {
      const p = pend.current
      if (!p.dirty) return
      p.dirty = false
      const cutoff = Date.now() - MAX_AGE_MS
      Object.values(series.current).forEach((m) => Object.keys(m).forEach((s) => {
        if (m[s].length && m[s][0].t < cutoff) m[s] = m[s].filter((x) => x.t >= cutoff)
      }))
      if (Object.keys(p.pred).length) { const add = p.pred; p.pred = {}; setPredictions((c) => ({ ...c, ...add })); setLastUpdate(new Date()) }
      if (Object.keys(p.latest).length) {
        const add = p.latest; p.latest = {}
        setLatest((c) => { const n = { ...c }; Object.entries(add).forEach(([id, v]) => { n[id] = { ...(n[id] || {}), ...v } }); return n })
        setLastUpdate(new Date())
      }
      if (Object.keys(p.warm).length) { const add = p.warm; p.warm = {}; setWarmup((c) => ({ ...c, ...add })) }
      setSeriesVersion((v) => v + 1)
    }, 1000)
    const clock = setInterval(() => setNow(Date.now()), 1000)

    return () => { closed = true; clearInterval(ping); clearInterval(flush); clearInterval(clock); clearTimeout(timer); ws && ws.close() }
  }, [token])

  // toasts auto-dismiss
  useEffect(() => {
    if (!toasts.length) return undefined
    const t = setTimeout(() => setToasts((x) => x.slice(1)), 14000)
    return () => clearTimeout(t)
  }, [toasts])

  // "live" only if the socket is open AND data recently arrived (or nothing to show yet)
  const status = conn === 'open' ? (lastUpdate && now - lastUpdate.getTime() > 15000 ? 'idle' : 'live') : conn === 'connecting' ? 'connecting' : 'offline'

  const value = useMemo(() => ({
    status, lastUpdate, now, predictions, latest, warmup, seriesVersion, series, seed, toasts, dismissToast, alertTick, notifTick, sim,
    getSeries: (mid, sensor) => (series.current[mid]?.[sensor] || []),
  }), [status, lastUpdate, now, predictions, latest, warmup, seriesVersion, seed, toasts, dismissToast, alertTick, notifTick, sim])

  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>
}
