import { useState } from 'react'
import { Link } from 'react-router-dom'
import WorkOrderModal from '../components/WorkOrderModal'
import { Card, Empty, ErrorBox, PageHeader, SeverityBadge, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { ALERT_TYPES, alertTypeLabel, fmtTime, timeAgo } from '../services/format'

export default function Alerts() {
  const live = useLive()
  const { isAdmin } = useAuth()
  const [f, setF] = useState({ state: 'open', severity: '', machine_id: '', alert_type: '' })
  const [sched, setSched] = useState(null)
  const machines = useApi(() => api('/machines'), [])
  const params = { limit: 200, severity: f.severity, machine_id: f.machine_id, alert_type: f.alert_type, acknowledged: f.state === 'open' ? false : f.state === 'acknowledged' ? true : '' }
  const alerts = useApi(() => api('/alerts', { params }), [f.state, f.severity, f.machine_id, f.alert_type, live.alertTick], { interval: 30000 })
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  const ack = async (a) => { await api(`/alerts/${a.alert_id}/acknowledge`, { method: 'POST' }); alerts.reload() }

  return (
    <>
      <PageHeader title="Alerts" subtitle="Generated in real time by the anomaly, RUL and risk models. New alerts appear without refreshing." icon="bi-bell" />
      <Card className="mb-3" bodyClass="py-3">
        <div className="row g-2">
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.state} onChange={set('state')} aria-label="Status">
            <option value="open">Open (unacknowledged)</option><option value="acknowledged">Acknowledged</option><option value="all">All</option></select></div>
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.severity} onChange={set('severity')} aria-label="Severity">
            <option value="">All severities</option><option>CRITICAL</option><option>HIGH</option><option>MEDIUM</option></select></div>
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.machine_id} onChange={set('machine_id')} aria-label="Machine">
            <option value="">All machines</option>{machines.data?.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}</select></div>
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.alert_type} onChange={set('alert_type')} aria-label="Alert type">
            <option value="">All types</option>{ALERT_TYPES.map((t) => <option key={t} value={t}>{alertTypeLabel(t)}</option>)}</select></div>
        </div>
      </Card>
      <ErrorBox error={alerts.error} onRetry={alerts.reload} />
      <Card flush>
        {alerts.loading && !alerts.data ? <Spinner /> : !alerts.data?.length ? <Empty icon="bi-check2-circle">No alerts match these filters.</Empty> : (
          <div className="table-responsive">
            <table className="table px-table">
              <thead><tr><th>Severity</th><th>Machine</th><th>Type</th><th>Message</th><th>Raised</th><th>Status</th><th /></tr></thead>
              <tbody>
                {alerts.data.map((a) => (
                  <tr key={a.alert_id}>
                    <td><SeverityBadge severity={a.severity} /></td>
                    <td><Link to={`/machines/${a.machine_id}`} className="fw-semibold text-decoration-none">{a.machine_name}</Link></td>
                    <td className="small">{alertTypeLabel(a.alert_type)}</td>
                    <td style={{ maxWidth: 420 }}>{a.message}<div className="small text-muted">{a.recommendation}</div></td>
                    <td className="small text-nowrap" title={fmtTime(a.created_at, true)}>{timeAgo(a.created_at, live.now)}</td>
                    <td className="small">{a.acknowledged ? <span className="text-success"><i className="bi bi-check-circle-fill me-1" />{a.acknowledged_by_name || 'Acknowledged'}</span> : <span className="text-danger fw-semibold">Open</span>}</td>
                    <td className="text-end text-nowrap">
                      <Link className="btn btn-sm btn-outline-primary me-1" to={`/alerts/${a.alert_id}`}>Explain</Link>
                      {!a.acknowledged && <button className="btn btn-sm btn-primary me-1" onClick={() => ack(a)}>Acknowledge</button>}
                      {isAdmin && <button className="btn btn-sm btn-outline-secondary" onClick={() => setSched(a)} title="Create work order"><i className="bi bi-clipboard-plus" /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {sched && machines.data && (
        <WorkOrderModal machines={machines.data} machineId={sched.machine_id} alert={sched} suggestion={{ text: sched.recommendation, type: sched.severity === 'CRITICAL' ? 'repair' : 'inspection' }}
          onClose={() => setSched(null)} onSaved={() => alerts.reload()} />
      )}
    </>
  )
}
