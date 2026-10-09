import { memo, useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { SENSORS, fmtNum } from '../services/format'

const hhmmss = (t) => new Date(t).toLocaleTimeString([], { hour12: false })

/** Live sensor trend with the sensor's normal range shaded. `points` = [{t, v}] (ms epoch). */
function SensorChart({ sensor, points, range, unit, height = 190, windowMs, version }) {
  const meta = SENSORS[sensor] || { label: sensor, color: '#f97316', icon: 'bi-graph-up' }
  // `points` is mutated in place by the live store; `version` (bumped every flush) tells us to take a fresh copy
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => {
    const from = windowMs ? Date.now() - windowMs : 0
    return points.filter((p) => p.t >= from)
  }, [points, windowMs, version])

  const [lo, hi] = useMemo(() => {
    const vals = data.map((d) => d.v)
    let mn = Math.min(...vals, range?.min ?? Infinity), mx = Math.max(...vals, range?.max ?? -Infinity)
    if (!Number.isFinite(mn) || !Number.isFinite(mx)) return [0, 1]
    const pad = (mx - mn) * 0.1 || 0.1
    return [mn - pad, mx + pad]
  }, [data, range])

  const last = data[data.length - 1]
  const out = last && range && (last.v < range.min || last.v > range.max)

  return (
    <div className="px-card h-100">
      <div className="px-card-h pb-0">
        <i className={`bi ${meta.icon}`} style={{ color: meta.color }} />
        <span>{meta.label}</span>
        <span className={`ms-auto fw-bold ${out ? 'text-accent' : ''}`}>
          {last ? fmtNum(last.v, sensor === 'vibration' || sensor === 'pressure' ? 2 : 1) : '—'} <small className="text-muted fw-normal">{unit}</small>
        </span>
      </div>
      <div style={{ height, padding: '4px 8px 8px 0' }}>
        {data.length < 2 ? (
          <div className="px-empty small pt-4">Waiting for readings…</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#f0e7d8" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={hhmmss} minTickGap={50} tickLine={false} axisLine={false} />
              <YAxis domain={[lo, hi]} tickFormatter={(v) => v.toFixed(v > 100 ? 0 : 2)} width={46} tickLine={false} axisLine={false} />
              {range && <ReferenceArea y1={range.min} y2={range.max} fill="#2b8a3e" fillOpacity={0.07} stroke="none" ifOverflow="hidden" />}
              <Tooltip labelFormatter={hhmmss} formatter={(v) => [`${fmtNum(v, 3)} ${unit}`, meta.label]}
                contentStyle={{ borderRadius: 10, border: '1px solid #eadfce', fontSize: 12 }} />
              <Line type="monotone" dataKey="v" stroke={meta.color} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}

export default memo(SensorChart)
