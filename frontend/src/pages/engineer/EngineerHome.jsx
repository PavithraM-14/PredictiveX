import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACTIVE, WorkOrderCard, byUrgency, isOverdue } from '../../components/workorders'
import { Bar, Empty, ErrorBox, RiskBadge, SeverityBadge, Spinner } from '../../components/ui'
import { mergeMachine } from '../../hooks/useMachineData'
import { useApi } from '../../hooks/useApi'
import { useLive } from '../../hooks/useLive'
import { api } from '../../services/api'
import { useAuth } from '../../services/auth'
import { fmtRul, timeAgo } from '../../services/format'

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

export default function EngineerHome() {
  const { user } = useAuth()
  const live = useLive()
  const nav = useNavigate()
  const orders = useApi(() => api('/maintenance/history', { params: { limit: 200 } }), [live.notifTick], { interval: 30000 })
  const machines = useApi(() => api('/machines'), [live.notifTick], { interval: 30000 })
  const alerts = useApi(() => api('/alerts', { params: { acknowledged: false, limit: 4 } }), [live.alertTick, live.notifTick], { interval: 30000 })

  const active = useMemo(() => (orders.data || []).filter((w) => ACTIVE.includes(w.status)).sort(byUrgency), [orders.data])
  const todo = active.filter((w) => w.status === 'scheduled').length
  const running = active.filter((w) => w.status === 'in_progress').length
  const overdue = active.filter((w) => isOverdue(w, live.now)).length
  const rows = useMemo(() => (machines.data || []).map((m) => mergeMachine(m, live)), [machines.data, live.predictions, live.latest, live.now])
  const reload = () => { orders.reload(); machines.reload(); alerts.reload() }
  const first = (user?.full_name || user?.username || '').split(' ')[0]

  return (
    <>
      <div className="mb-3">
        <h1 className="px-page-title">{greeting()}, {first}</h1>
        <div className="px-page-sub">{new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      </div>

      <div className="px-eng-stats mb-3">
        <div className="px-eng-stat"><div className="n">{todo}</div><div className="l">To do</div></div>
        <div className="px-eng-stat running"><div className="n">{running}</div><div className="l">In progress</div></div>
        <div className={`px-eng-stat ${overdue ? 'late' : ''}`}><div className="n">{overdue}</div><div className="l">Overdue</div></div>
      </div>

      <ErrorBox error={orders.error} onRetry={orders.reload} />
      <div className="px-eng-h"><i className="bi bi-clipboard-check" />My work</div>
      {orders.loading && !orders.data ? <Spinner /> : !active.length ? (
        <div className="px-card mb-3"><Empty icon="bi-emoji-smile">You're all caught up. New work orders appear here and you'll get a notification.</Empty></div>
      ) : (
        <div className="d-flex flex-column gap-3 mb-3">{active.map((w) => <WorkOrderCard key={w.log_id} wo={w} now={live.now} onChanged={reload} />)}</div>
      )}

      {rows.length > 0 && (
        <>
          <div className="px-eng-h"><i className="bi bi-cpu" />Machines I'm working on</div>
          <div className="px-card mb-3">
            <ul className="list-group list-group-flush">
              {rows.map((m) => (
                <li key={m.machine_id} className="list-group-item px-clickable py-3" onClick={() => nav(`/machines/${m.machine_id}`)}>
                  <div className="d-flex align-items-center gap-2">
                    <span className={`px-dot ${m.online ? 'on' : 'off'}`} />
                    <strong>{m.machine_name}</strong>
                    <span className="ms-auto"><RiskBadge level={m.risk_level} /></span>
                  </div>
                  <div className="small text-muted">{m.machine_type}{m.location ? ` · ${m.location}` : ''}</div>
                  {m.rul_hours != null && (
                    <div className="mt-2"><div className="d-flex justify-content-between small"><span className="text-muted">Remaining life</span><strong>{fmtRul(m.rul_hours, m.rul_at_cap, 100)}</strong></div>
                      <Bar value={m.rul_hours} max={100} level={m.risk_level} /></div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {alerts.data?.length > 0 && (
        <>
          <div className="px-eng-h"><i className="bi bi-bell" />Open alerts<Link to="/alerts" className="ms-auto small fw-normal">All</Link></div>
          <div className="px-card mb-3">
            <ul className="list-group list-group-flush">
              {alerts.data.map((a) => (
                <li key={a.alert_id} className="list-group-item px-clickable" onClick={() => nav(`/alerts/${a.alert_id}`)}>
                  <div className="d-flex align-items-center gap-2"><SeverityBadge severity={a.severity} /><strong className="small">{a.machine_name}</strong><span className="ms-auto small text-muted">{timeAgo(a.created_at, live.now)}</span></div>
                  <div className="small mt-1">{a.message}</div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  )
}
