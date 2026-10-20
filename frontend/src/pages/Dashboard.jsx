import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import SensorChart from '../charts/SensorChart'
import { HealthTable } from '../components/health'
import { Card, Empty, ErrorBox, PageHeader, SeverityBadge, Spinner, Stat } from '../components/ui'
import { mergeMachine, useSensorHistory } from '../hooks/useMachineData'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { SENSOR_ORDER, fmtNum, fmtRul, riskRank, timeAgo } from '../services/format'

export default function Dashboard() {
  const live = useLive()
  const nav = useNavigate()
  const { isAdmin } = useAuth()
  const summary = useApi(() => api('/dashboard/summary'), [live.alertTick], { interval: 15000 })
  const alerts = useApi(() => api('/alerts', { params: { acknowledged: false, limit: 6 } }), [live.alertTick], { interval: 30000 })
  const [selected, setSelected] = useState(null)

  const s = summary.data
  const horizon = s ? 200 * s.hours_per_frame : 100
  const machines = useMemo(() => (s ? s.machines.map((m) => mergeMachine(m, live)) : []), [s, live.predictions, live.latest, live.now])

  // default the chart machine to the riskiest one that is reporting
  useEffect(() => {
    if (selected || !machines.length) return
    const best = [...machines].sort((a, b) => (b.online - a.online) || (riskRank(b.risk_level) - riskRank(a.risk_level)))[0] // a machine that is reporting first, so the charts are never empty
    setSelected(best.machine_id)
  }, [machines, selected])

  const sensors = useSensorHistory(selected, 10)

  const withRul = machines.filter((m) => m.rul_hours != null)
  const avgRul = withRul.length ? withRul.reduce((a, m) => a + m.rul_hours, 0) / withRul.length : null
  const capped = withRul.filter((m) => m.rul_at_cap).length
  const highRisk = machines.filter((m) => m.risk_level === 'HIGH' || m.risk_level === 'CRITICAL').length
  const online = machines.filter((m) => m.online).length

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Real-time machine health, predicted remaining useful life and risk" icon="bi-speedometer2" />
      <ErrorBox error={summary.error} onRetry={summary.reload} />
      {s && !s.models_ready && (
        <div className="alert alert-warning"><i className="bi bi-exclamation-triangle me-2" />
          ML models are not trained yet, so no risk or RUL is shown. Run <code>python -m ml.training.train_anomaly_model</code> and <code>python -m ml.training.train_rul_model</code>.
        </div>
      )}

      <div className="row g-3 mb-3">
        <div className="col-6 col-xl-3"><Stat icon="bi-cpu" label="Total machines" value={s ? s.total_machines : '—'} /></div>
        <div className="col-6 col-xl-3"><Stat icon="bi-wifi" label="Machines online" value={s ? online : '—'} unit={s ? `/ ${s.total_machines}` : ''} tone="#2b8a3e" /></div>
        <div className="col-6 col-xl-3"><Stat icon="bi-exclamation-octagon" label="High risk" value={s ? highRisk : '—'} tone="#d9480f" hint={s ? `${s.open_alerts} open alerts` : ''} /></div>
        <div className="col-6 col-xl-3">
          <Stat icon="bi-hourglass-split" label="Average RUL" value={avgRul != null ? Math.round(avgRul) : '—'} unit={avgRul != null ? 'h' : ''}
            hint={withRul.length ? `${withRul.length} machines${capped ? ` · ${capped} at ≥${Math.round(horizon)} h horizon` : ''}` : 'awaiting predictions'} />
        </div>
      </div>

      <div className="row g-3 mb-3">
        <div className="col-xl-8">
          <Card title="Machine health" icon="bi-heart-pulse" flush>
            {summary.loading && !s ? <Spinner /> : (
              <HealthTable machines={machines} now={live.now} horizon={horizon}
                emptyHint={isAdmin ? undefined : 'No machines are currently assigned to you.'} />
            )}
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title="Live alerts" icon="bi-bell" flush actions={<Link to="/alerts" className="small">All alerts</Link>}>
            {alerts.data?.length ? (
              <ul className="list-group list-group-flush">
                {alerts.data.map((a) => (
                  <li key={a.alert_id} className="list-group-item px-3 py-2 px-clickable" onClick={() => nav(`/alerts/${a.alert_id}`)}>
                    <div className="d-flex align-items-center gap-2">
                      <SeverityBadge severity={a.severity} /><strong className="small">{a.machine_name}</strong>
                      <span className="ms-auto small text-muted">{timeAgo(a.created_at, live.now)}</span>
                    </div>
                    <div className="small mt-1">{a.message}</div>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="bi-check2-circle">No open alerts</Empty>}
          </Card>
        </div>
      </div>

      <div className="d-flex align-items-center gap-3 mb-2">
        <h2 className="h5 fw-bold m-0">Sensor trends</h2>
        <select className="form-select form-select-sm w-auto" value={selected || ''} onChange={(e) => setSelected(Number(e.target.value))} aria-label="Machine">
          {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}
        </select>
        <span className="small text-muted">green band = normal range · updates live</span>
      </div>
      {selected && (
        <div className="row g-3">
          {SENSOR_ORDER.filter((st) => sensors[st]).map((st) => (
            <div key={st} className="col-md-6 col-xl-4">
              <SensorChart sensor={st} points={live.getSeries(selected, st)} version={live.seriesVersion} unit={sensors[st].unit}
                range={{ min: sensors[st].normal_min, max: sensors[st].normal_max }} />
            </div>
          ))}
          {!Object.keys(sensors).length && <div className="col-12"><Card><Empty icon="bi-broadcast">This machine has no sensors configured.</Empty></Card></div>}
        </div>
      )}
    </>
  )
}
