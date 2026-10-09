import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import SensorChart from '../charts/SensorChart'
import WorkOrderModal from '../components/WorkOrderModal'
import { Bar, Card, Empty, ErrorBox, PageHeader, RiskBadge, SeverityBadge, Spinner } from '../components/ui'
import { mergeMachine, useSensorHistory } from '../hooks/useMachineData'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { SENSORS, SENSOR_ORDER, fmtNum, fmtRul, fmtTime, timeAgo } from '../services/format'
import { normalizePrediction } from '../services/normalize'

const WINDOWS = [{ label: '5 min', min: 5 }, { label: '15 min', min: 15 }, { label: '30 min', min: 30 }, { label: '2 h', min: 120 }]

export default function MachineDetail() {
  const { id } = useParams()
  const live = useLive()
  const { isAdmin } = useAuth()
  const [win, setWin] = useState(WINDOWS[1])
  const [schedule, setSchedule] = useState(false)

  const machine = useApi(() => api(`/machines/${id}`), [id])
  const stored = useApi(() => api(`/machines/${id}/prediction`).catch((e) => (e.status === 404 ? null : Promise.reject(e))), [id])
  const preds = useApi(() => api(`/machines/${id}/predictions`, { params: { limit: 80 } }), [id], { interval: 15000 })
  const maint = useApi(() => api('/maintenance/history', { params: { machine_id: id, limit: 20 } }), [id, live.alertTick])
  const alerts = useApi(() => api(`/machines/${id}/alerts`, { params: { limit: 8 } }), [id, live.alertTick])
  const all = useApi(() => api('/machines'), [])
  const sensors = useSensorHistory(Number(id), win.min)

  const m = useMemo(() => (machine.data ? mergeMachine(machine.data, live) : null), [machine.data, live.predictions, live.latest, live.now])
  const livePred = live.predictions[id]
  const pred = normalizePrediction(livePred || stored.data)
  const latest = live.latest[id] || {}

  const trend = useMemo(() => [...(preds.data || [])].reverse().map((p) => ({
    t: new Date(p.timestamp).getTime(), risk: +p.risk_score.toFixed(3), rul: p.rul_hours == null ? null : +p.rul_hours.toFixed(1),
  })), [preds.data])

  if (machine.loading && !machine.data) return <Spinner />
  if (machine.error) return <ErrorBox error={machine.error} onRetry={machine.reload} />
  if (!m) return null
  const level = pred?.risk_level || m.risk_level

  return (
    <>
      <PageHeader title={m.machine_name} subtitle={`${m.machine_type} · ${m.location || 'no location'} · installed ${m.installation_date || '—'}`} icon="bi-cpu">
        <Link to="/machines" className="btn btn-outline-secondary btn-sm"><i className="bi bi-arrow-left me-1" />Machines</Link>
        <Link to={`/machines/${id}/explanation`} className="btn btn-outline-primary btn-sm"><i className="bi bi-lightbulb me-1" />Explain</Link>
        {isAdmin && <button className="btn btn-primary btn-sm" onClick={() => setSchedule(true)}><i className="bi bi-clipboard-plus me-1" />Create work order</button>}
      </PageHeader>

      <div className="row g-3 mb-3">
        <div className="col-md-6 col-xl-4">
          <div className={`px-card px-risk-hero ${level || ''} h-100`}>
            <div className="px-card-b">
              <div className="d-flex align-items-center gap-2 mb-2"><span className="text-muted small text-uppercase fw-semibold">Current health</span>
                <span className={`ms-auto px-dot ${m.online ? 'on' : 'off'}`} /><span className="small">{m.online ? 'Online' : 'Offline'}</span></div>
              <div className="d-flex align-items-center gap-3 mb-2"><RiskBadge level={level} className="fs-6 px-3 py-2" />
                {pred && <span className="fs-3 fw-bold">{fmtNum(pred.risk_score)}</span>}</div>
              {pred && <Bar value={pred.risk_score} level={level} />}
              <div className="small text-muted mt-2">Risk score 0–1 combining anomaly score, predicted RUL and sensor deviation.</div>
              {!pred && <div className="small text-muted mt-2">{live.warmup[id] ? `Warming up: ${live.warmup[id].frames}/${live.warmup[id].needed} frames` : 'Waiting for the first prediction…'}</div>}
            </div>
          </div>
        </div>
        <div className="col-md-6 col-xl-4">
          <Card title="Predicted RUL" icon="bi-hourglass-split" className="h-100">
            {pred?.rul_hours != null ? (
              <>
                <div className="px-rul-big">{fmtRul(pred.rul_hours, pred.rul_at_cap, 100)}</div>
                {pred.rul_low != null && !pred.rul_at_cap && <div className="small text-muted mt-1">band {Math.round(pred.rul_low)}–{Math.round(pred.rul_high)} h · confidence {fmtNum(pred.rul_confidence)}</div>}
                {pred.rul_at_cap && <div className="small text-muted mt-1">Healthy: no failure predicted within the model horizon</div>}
                <div className="mt-2"><Bar value={pred.rul_hours} max={100} level={level} /></div>
              </>
            ) : <span className="text-muted">No RUL yet</span>}
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title="Anomaly status" icon="bi-shield-exclamation" className="h-100">
            {pred ? (
              <>
                <div className="d-flex align-items-center gap-2 mb-2"><span className={`px-badge ${pred.anomaly_severity}`}>{pred.anomaly_severity}</span>
                  <span>{pred.is_anomaly ? 'Abnormal behaviour detected' : 'Behaving normally'}</span></div>
                <div className="small text-muted mb-1">Anomaly score {fmtNum(pred.anomaly_score)}</div>
                <Bar value={pred.anomaly_score} level={pred.anomaly_severity === 'NORMAL' ? 'LOW' : pred.anomaly_severity === 'WARNING' ? 'MEDIUM' : pred.anomaly_severity} />
                {pred.factors.length > 0 && <div className="small mt-2">Main factor: <strong className="text-capitalize">{pred.factors[0].sensor_type}</strong> ({fmtNum(pred.factors[0].contribution * 100, 0)}% of the anomaly)</div>}
                {pred.recommended_action && <div className="small text-muted mt-2">{pred.recommended_action}</div>}
              </>
            ) : <span className="text-muted">Not evaluated yet</span>}
          </Card>
        </div>
      </div>

      <h2 className="h5 fw-bold mb-2">Live sensor values</h2>
      <div className="row g-2 mb-4">
        {SENSOR_ORDER.filter((s) => sensors[s]).map((s) => {
          const r = latest[s]; const cfg = sensors[s]
          const out = r && (r.value < cfg.normal_min || r.value > cfg.normal_max)
          return (
            <div className="col-6 col-md-4 col-xl-2" key={s}>
              <div className={`px-tile ${out ? 'out' : ''}`}>
                <div className="small text-muted"><i className={`bi ${SENSORS[s].icon} me-1`} />{SENSORS[s].label}</div>
                <div className="v">{r ? fmtNum(r.value, s === 'speed' ? 0 : 2) : '—'} <small className="text-muted fs-6">{cfg.unit}</small></div>
                <div className="small text-muted">normal {cfg.normal_min}–{cfg.normal_max}</div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="d-flex align-items-center gap-2 mb-2">
        <h2 className="h5 fw-bold m-0">Sensor history</h2>
        <div className="btn-group btn-group-sm ms-2">
          {WINDOWS.map((w) => <button key={w.min} className={`btn ${w.min === win.min ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setWin(w)}>{w.label}</button>)}
        </div>
      </div>
      <div className="row g-3 mb-4">
        {SENSOR_ORDER.filter((s) => sensors[s]).map((s) => (
          <div className="col-md-6 col-xl-4" key={s}>
            <SensorChart sensor={s} points={live.getSeries(Number(id), s)} version={live.seriesVersion} unit={sensors[s].unit} windowMs={win.min * 60000}
              range={{ min: sensors[s].normal_min, max: sensors[s].normal_max }} />
          </div>
        ))}
      </div>

      <div className="row g-3 mb-3">
        <div className="col-xl-7">
          <Card title="Risk & RUL trend" icon="bi-graph-up-arrow">
            {trend.length < 2 ? <Empty icon="bi-graph-up">Prediction history builds up as the machine runs.</Empty> : (
              <div style={{ height: 240 }}>
                <ResponsiveContainer>
                  <LineChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#f0e7d8" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(t) => fmtTime(t)} minTickGap={60} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="r" domain={[0, 1]} width={36} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="h" orientation="right" width={40} tickLine={false} axisLine={false} />
                    <Tooltip labelFormatter={(t) => fmtTime(t, true)} contentStyle={{ borderRadius: 10, border: '1px solid #eadfce', fontSize: 12 }} />
                    <Legend />
                    <Line yAxisId="r" type="monotone" dataKey="risk" name="Risk score" stroke="#d9480f" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line yAxisId="h" type="monotone" dataKey="rul" name="RUL (h)" stroke="#1971c2" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
        <div className="col-xl-5">
          <Card title="Recent alerts" icon="bi-bell" flush actions={<Link to="/alerts" className="small">All</Link>}>
            {alerts.data?.length ? (
              <ul className="list-group list-group-flush">
                {alerts.data.map((a) => (
                  <li key={a.alert_id} className="list-group-item">
                    <div className="d-flex align-items-center gap-2"><SeverityBadge severity={a.severity} />
                      <Link to={`/alerts/${a.alert_id}`} className="small text-decoration-none flex-grow-1">{a.message}</Link>
                      {a.acknowledged && <i className="bi bi-check-circle-fill text-success" title="Acknowledged" />}</div>
                    <div className="small text-muted">{timeAgo(a.created_at, live.now)}</div>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="bi-check2-circle">No alerts for this machine</Empty>}
          </Card>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-xl-7">
          <Card title="Prediction history" icon="bi-clock-history" flush>
            {preds.data?.length ? (
              <div className="table-responsive" style={{ maxHeight: 320 }}>
                <table className="table px-table"><thead><tr><th>Time</th><th>Risk</th><th>Score</th><th>RUL</th><th>Anomaly</th></tr></thead>
                  <tbody>{preds.data.slice(0, 25).map((p) => (
                    <tr key={p.prediction_id}><td className="small">{fmtTime(p.timestamp, true)}</td><td><RiskBadge level={p.risk_level} /></td>
                      <td>{fmtNum(p.risk_score)}</td><td>{fmtRul(p.rul_hours, p.rul_at_cap, 100)}</td>
                      <td><span className={`px-badge ${p.anomaly_severity}`}>{p.anomaly_severity}</span></td></tr>))}</tbody></table>
              </div>
            ) : <Empty icon="bi-clock-history">No predictions stored yet</Empty>}
          </Card>
        </div>
        <div className="col-xl-5">
          <Card title="Work orders" icon="bi-tools" flush actions={<Link to="/maintenance" className="small">All</Link>}>
            {maint.data?.length ? (
              <ul className="list-group list-group-flush">
                {maint.data.map((x) => (
                  <li key={x.log_id} className="list-group-item">
                    <div className="d-flex justify-content-between"><strong className="text-capitalize small">{x.action_type}</strong>
                      <span className="badge text-bg-light border text-capitalize">{x.status.replace('_', ' ')}</span></div>
                    <div className="small">{x.description || '—'}</div>
                    <div className="small text-muted">{x.user_name} · {fmtTime(x.created_at, true)}</div>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="bi-tools">No maintenance recorded</Empty>}
          </Card>
        </div>
      </div>

      {isAdmin && schedule && all.data && (
        <WorkOrderModal machines={all.data} machineId={Number(id)} suggestion={pred ? { text: pred.recommended_action, type: level === 'CRITICAL' ? 'repair' : 'inspection' } : undefined}
          onClose={() => setSchedule(false)} onSaved={() => maint.reload()} />
      )}
    </>
  )
}
