export const SENSORS = {
  temperature: { label: 'Temperature', icon: 'bi-thermometer-half', color: '#e8590c' },
  vibration: { label: 'Vibration', icon: 'bi-activity', color: '#c92a2a' },
  pressure: { label: 'Pressure', icon: 'bi-speedometer2', color: '#1971c2' },
  current: { label: 'Current', icon: 'bi-lightning-charge', color: '#f08c00' },
  speed: { label: 'Speed', icon: 'bi-fan', color: '#2b8a3e' },
  load: { label: 'Load', icon: 'bi-bar-chart-line', color: '#6741d9' },
}
export const SENSOR_ORDER = Object.keys(SENSORS)
export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
export const riskRank = (l) => RISK_LEVELS.indexOf(l)

export const ALERT_TYPES = ['anomaly_detected', 'high_risk', 'critical_rul', 'abnormal_temperature', 'abnormal_vibration',
  'abnormal_pressure', 'abnormal_current', 'abnormal_speed', 'abnormal_load']
export const alertTypeLabel = (t) => (t || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

export function fmtNum(v, d = 2) { return v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(d) }

/** RUL as shown to operators: "~48 h"; values at the healthy horizon are shown as "≥ 100 h". */
export function fmtRul(hours, atCap, horizon) {
  if (hours === null || hours === undefined) return '—'
  if (atCap) return `≥ ${Math.round(horizon || hours)} h`
  return `~${Math.round(hours)} h`
}

export function fmtTime(ts, withDate = false) {
  if (!ts) return '—'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '—'
  return withDate ? d.toLocaleString([], { hour12: false }) : d.toLocaleTimeString([], { hour12: false })
}

export function timeAgo(ts, now = Date.now()) {
  if (!ts) return 'never'
  const s = Math.max(0, Math.round((now - new Date(ts).getTime()) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export function toIsoLocalInput(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
