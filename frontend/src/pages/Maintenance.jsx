import { useState } from 'react'
import { Link } from 'react-router-dom'
import MaintenanceModal from '../components/MaintenanceModal'
import { Card, Empty, ErrorBox, PageHeader, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import { fmtTime } from '../services/format'

const STATUS_STYLE = { scheduled: 'text-bg-primary', in_progress: 'text-bg-warning', completed: 'text-bg-success', cancelled: 'text-bg-secondary' }

export default function Maintenance() {
  const [f, setF] = useState({ machine_id: '', status: '' })
  const [modal, setModal] = useState(false)
  const machines = useApi(() => api('/machines'), [])
  const logs = useApi(() => api('/maintenance/history', { params: { ...f, limit: 300 } }), [f.machine_id, f.status])
  const [err, setErr] = useState('')

  const setStatus = async (l, status) => {
    setErr('')
    try { await api(`/maintenance/${l.log_id}`, { method: 'PUT', body: { status } }); logs.reload() } catch (e) { setErr(e.message) }
  }

  return (
    <>
      <PageHeader title="Maintenance" subtitle="Scheduled and completed maintenance actions, stored with the prediction that motivated them" icon="bi-tools">
        {machines.data && <button className="btn btn-primary" onClick={() => setModal(true)}><i className="bi bi-plus-lg me-1" />Schedule maintenance</button>}
      </PageHeader>
      <Card className="mb-3" bodyClass="py-3">
        <div className="row g-2">
          <div className="col-md-4"><select className="form-select form-select-sm" value={f.machine_id} onChange={(e) => setF({ ...f, machine_id: e.target.value })} aria-label="Machine">
            <option value="">All machines</option>{machines.data?.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}</select></div>
          <div className="col-md-3"><select className="form-select form-select-sm" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
            <option value="">All statuses</option><option value="scheduled">Scheduled</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div>
        </div>
      </Card>
      <ErrorBox error={logs.error || (err && { message: err })} onRetry={logs.reload} />
      <Card flush>
        {logs.loading && !logs.data ? <Spinner /> : !logs.data?.length ? <Empty icon="bi-tools">No maintenance records yet.</Empty> : (
          <div className="table-responsive">
            <table className="table px-table">
              <thead><tr><th>Machine</th><th>Action</th><th>Description</th><th>Scheduled</th><th>Status</th><th>By</th><th>Linked prediction</th><th /></tr></thead>
              <tbody>
                {logs.data.map((l) => (
                  <tr key={l.log_id}>
                    <td><Link to={`/machines/${l.machine_id}`} className="fw-semibold text-decoration-none">{l.machine_name}</Link></td>
                    <td className="text-capitalize">{l.action_type}</td>
                    <td className="small" style={{ maxWidth: 360 }}>{l.description || '—'}</td>
                    <td className="small text-nowrap">{fmtTime(l.scheduled_for, true)}{l.completed_at && <div className="text-success">done {fmtTime(l.completed_at, true)}</div>}</td>
                    <td><span className={`badge ${STATUS_STYLE[l.status]}`}>{l.status.replace('_', ' ')}</span></td>
                    <td className="small">{l.user_name || '—'}</td>
                    <td className="small">{l.prediction_id ? `#${l.prediction_id}` : '—'}</td>
                    <td className="text-end text-nowrap">
                      {l.status === 'scheduled' && <button className="btn btn-sm btn-outline-secondary me-1" onClick={() => setStatus(l, 'in_progress')}>Start</button>}
                      {(l.status === 'scheduled' || l.status === 'in_progress') && <>
                        <button className="btn btn-sm btn-success me-1" onClick={() => setStatus(l, 'completed')}>Complete</button>
                        <button className="btn btn-sm btn-outline-danger" onClick={() => setStatus(l, 'cancelled')}>Cancel</button></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {modal && machines.data && <MaintenanceModal machines={machines.data} onClose={() => setModal(false)} onSaved={logs.reload} />}
    </>
  )
}
