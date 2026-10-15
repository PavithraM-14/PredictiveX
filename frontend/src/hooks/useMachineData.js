import { useEffect, useMemo } from 'react'
import { api } from '../services/api'
import { useApi } from './useApi'
import { useLive } from './useLive'

const OFFLINE_MS = 30000

/** Overlay the freshest live (WebSocket) values onto a REST machine record. */
export function mergeMachine(m, live) {
  const p = live.predictions[m.machine_id]
  const r = live.latest[m.machine_id]
  const liveTs = r ? Math.max(0, ...Object.values(r).map((x) => x.ts)) : null
  const restTs = m.last_reading_at ? new Date(m.last_reading_at).getTime() : null
  const lastTs = liveTs || restTs
  return {
    ...m,
    risk_level: p ? p.risk_level : m.risk_level,
    risk_score: p ? p.risk_score : m.risk_score,
    rul_hours: p ? p.rul_hours : m.rul_hours,
    rul_at_cap: p ? p.rul_at_cap : m.rul_at_cap,
    anomaly_severity: p ? p.anomaly_severity : m.anomaly_severity,
    lastTs,
    online: lastTs ? live.now - lastTs < OFFLINE_MS : false,
    awaiting: !lastTs, // registered, but no sensor has ever reported
  }
}

/** Connection indicator for a merged machine: a never-reported machine is "Awaiting data", not a fault. */
export const connState = (m) => (m.online ? { cls: 'on', label: 'Online' } : m.awaiting ? { cls: 'warn', label: 'Awaiting data' } : { cls: 'off', label: 'Offline' })

/** Sensor definitions (ranges/units) of a machine + seeds the live series with recent history from the DB. */
export function useSensorHistory(machineId, minutes = 10) {
  const live = useLive()
  const { data } = useApi(() => (machineId ? api(`/machines/${machineId}/sensors`) : Promise.resolve([])), [machineId])
  useEffect(() => {
    if (!machineId) return undefined
    let cancelled = false
    api(`/machines/${machineId}/readings`, { params: { minutes, max_points: 450 } })
      .then((r) => { if (!cancelled) Object.entries(r.sensors).forEach(([s, v]) => live.seed(machineId, s, v.points)) })
      .catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machineId, minutes])
  return useMemo(() => Object.fromEntries((data || []).map((s) => [s.sensor_type, s])), [data])
}
