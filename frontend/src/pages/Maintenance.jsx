import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import WorkOrderModal from '../components/WorkOrderModal'
import { useConfirm } from '../components/confirm'
import { ACTIVE, PRIORITIES, PriorityBadge, StatusBadge, byUrgency, fmtDue, isOverdue } from '../components/workorders'
import { Card, Empty, ErrorBox, PageHeader, Spinner, Stat } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { fmtTime } from '../services/format'

/** Administrator view: every work order, who it is assigned to, and what state it is in. */
export default function Maintenance() {
  const live = useLive()
  const confirm = useConfirm()
  const [f, setF] = useState({ machine_id: '', status: '', priority: '', assigned_to_id: '' })
  const [modal, setModal] = useState(null) // null = closed, {} = new, {wo} = editing
  const [err, setErr] = useState('')
  const machines = useApi(() => api('/machines'), [])
  const users = useApi(() => api('/users'), [])
  const logs = useApi(() => api('/maintenance/history', { params: { ...f, limit: 300 } }), [f.machine_id, f.status, f.priority, f.assigned_to_id, live.notifTick], { interval: 30000 })
  const engineers = (users.data || []).filter((u) => u.role === 'engineer' && u.is_active)
  const rows = useMemo(() => [...(logs.data || [])].sort((a, b) => (ACTIVE.includes(b.status) - ACTIVE.includes(a.status)) || byUrgency(a, b)), [logs.data])
  const open = rows.filter((l) => l.status === 'scheduled').length
  const running = rows.filter((l) => l.status === 'in_progress').length
  const overdue = rows.filter((l) => isOverdue(l, live.now)).length
  const unassigned = rows.filter((l) => ACTIVE.includes(l.status) && !l.assigned_to_id).length

  const setStatus = async (l, status) => {
    setErr('')
    try { await api(`/maintenance/${l.log_id}`, { method: 'PUT', body: { status } }); logs.reload() } catch (e) { setErr(e.message) }
  }
  const cancelOrder = async (l) => {
    if (await confirm({
      title: 'Cancel work order', message: <>Cancel work order <strong>#{l.log_id}</strong> for {l.machine_name}?</>, confirmLabel: 'Cancel work order', cancelLabel: 'Keep it',
      detail: l.assigned_to_name ? `${l.assigned_to_name} will no longer see this job.` : undefined,
    })) setStatus(l, 'cancelled')
  }
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  return (
    <>
      <PageHeader title="Work orders" subtitle="Create maintenance jobs, assign them to engineers and follow them to completion" icon="bi-clipboard-check">
        {machines.data && <button className="btn btn-primary" onClick={() => setModal({})}><i className="bi bi-plus-lg me-1" />New work order</button>}
      </PageHeader>

      <div className="row g-3 mb-3">
        <div className="col-6 col-xl-3"><Stat icon="bi-list-check" label="To do" value={open} /></div>
        <div className="col-6 col-xl-3"><Stat icon="bi-play-circle" label="In progress" value={running} tone="#e8a100" /></div>
        <div className="col-6 col-xl-3"><Stat icon="bi-alarm" label="Overdue" value={overdue} tone="#c92a2a" /></div>
        <div className="col-6 col-xl-3"><Stat icon="bi-person-x" label="Unassigned" value={unassigned} tone="#d9480f" hint="open, no engineer yet" /></div>
      </div>

      <Card className="mb-3" bodyClass="py-3">
        <div className="row g-2">
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.machine_id} onChange={set('machine_id')} aria-label="Machine">
            <option value="">All machines</option>{machines.data?.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}</select></div>
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.assigned_to_id} onChange={set('assigned_to_id')} aria-label="Engineer">
            <option value="">All engineers</option>{engineers.map((u) => <option key={u.user_id} value={u.user_id}>{u.full_name || u.username}</option>)}</select></div>
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.status} onChange={set('status')} aria-label="Status">
            <option value="">All statuses</option><option value="scheduled">To do</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div>
          <div className="col-6 col-md-3"><select className="form-select form-select-sm" value={f.priority} onChange={set('priority')} aria-label="Priority">
            <option value="">All priorities</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
        </div>
      </Card>

      <ErrorBox error={logs.error || (err && { message: err })} onRetry={logs.reload} />
      <Card flush>
        {logs.loading && !logs.data ? <Spinner /> : !rows.length ? <Empty icon="bi-clipboard-check">No work orders yet. Create one here, or from an alert.</Empty> : (
          <div className="table-responsive">
            <table className="table px-table">
              <thead><tr><th>#</th><th>Priority</th><th>Machine</th><th>Task</th><th>Assigned to</th><th>Due</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.log_id}>
                    <td className="small text-muted">{l.log_id}</td>
                    <td><PriorityBadge priority={l.priority} /></td>
                    <td><Link to={`/machines/${l.machine_id}`} className="fw-semibold text-decoration-none">{l.machine_name}</Link></td>
                    <td style={{ maxWidth: 320 }}><span className="text-capitalize fw-semibold">{l.action_type}</span><div className="small text-muted">{l.description || '—'}</div>
                      {l.completion_notes && <div className="small"><i className="bi bi-chat-left-text me-1" />{l.completion_notes}</div>}</td>
                    <td className="small">{l.assigned_to_name || <span className="text-danger">Unassigned</span>}</td>
                    <td className="small text-nowrap">{fmtDue(l.scheduled_for)}{isOverdue(l, live.now) && <div className="text-danger fw-semibold">overdue</div>}
                      {l.completed_at && <div className="text-success">done {fmtTime(l.completed_at, true)}</div>}</td>
                    <td><StatusBadge status={l.status} /></td>
                    <td className="text-end text-nowrap">
                      {ACTIVE.includes(l.status) && <>
                        <button className="btn btn-sm btn-outline-primary me-1" onClick={() => setModal({ wo: l })}>{l.assigned_to_id ? 'Edit / reassign' : 'Assign'}</button>
                        <button className="btn btn-sm btn-outline-danger" onClick={() => cancelOrder(l)}>Cancel</button></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {modal && machines.data && <WorkOrderModal machines={machines.data} machineId={modal.machineId} workOrder={modal.wo} onClose={() => setModal(null)} onSaved={logs.reload} />}
    </>
  )
}
