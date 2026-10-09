import { useState } from 'react'
import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import { toIsoLocalInput } from '../services/format'
import { Field, Modal } from './ui'
import { PRIORITIES } from './workorders'

const TYPES = ['inspection', 'repair', 'replacement', 'lubrication', 'calibration', 'other']
const SEVERITY_TO_PRIORITY = { CRITICAL: 'CRITICAL', HIGH: 'HIGH', MEDIUM: 'MEDIUM' }
const toLocalInput = (ts) => (ts ? toIsoLocalInput(new Date(ts)) : '')

/** Administrator: create a work order (optionally from an alert) or edit / reassign an existing one. */
export default function WorkOrderModal({ machines, machineId, alert, suggestion, workOrder, onClose, onSaved }) {
  const editing = !!workOrder
  const engineers = useApi(() => api('/users'), [])
  const [f, setF] = useState({
    machine_id: workOrder?.machine_id || machineId || machines[0]?.machine_id || '',
    action_type: workOrder?.action_type || suggestion?.type || 'inspection',
    priority: workOrder?.priority || SEVERITY_TO_PRIORITY[alert?.severity] || 'MEDIUM',
    scheduled_for: workOrder ? toLocalInput(workOrder.scheduled_for) : toIsoLocalInput(new Date(Date.now() + 4 * 3600 * 1000)),
    assigned_to_id: workOrder?.assigned_to_id || '',
    description: workOrder?.description ?? suggestion?.text ?? '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const list = (engineers.data || []).filter((u) => u.role === 'engineer' && u.is_active)

  const save = async () => {
    setBusy(true); setErr('')
    try {
      const body = {
        action_type: f.action_type, priority: f.priority, description: f.description,
        scheduled_for: f.scheduled_for ? new Date(f.scheduled_for).toISOString() : null,
        assigned_to_id: f.assigned_to_id ? Number(f.assigned_to_id) : null,
      }
      if (editing) await api(`/maintenance/${workOrder.log_id}`, { method: 'PUT', body })
      else {
        body.machine_id = Number(f.machine_id)
        if (alert) body.alert_id = alert.alert_id
        if (alert?.prediction_id) body.prediction_id = alert.prediction_id
        await api('/maintenance', { method: 'POST', body })
      }
      onSaved?.(); onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal title={editing ? `Edit work order #${workOrder.log_id}` : 'Create work order'} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy || !f.machine_id}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create work order'}</button></>}>
      {alert && <div className="alert alert-warning py-2 small"><i className="bi bi-bell me-1" />Creating this will also acknowledge alert #{alert.alert_id} ({alert.severity}) and link it to the work order.</div>}
      <div className="row">
        <Field label="Machine" className="col-md-6 mb-3">
          <select className="form-select" value={f.machine_id} onChange={set('machine_id')} disabled={editing || !!machineId}>
            {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}
          </select>
        </Field>
        <Field label="Task" className="col-md-6 mb-3">
          <select className="form-select text-capitalize" value={f.action_type} onChange={set('action_type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        <Field label="Priority" className="col-md-6 mb-3">
          <select className="form-select" value={f.priority} onChange={set('priority')}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
        </Field>
        <Field label="Due" className="col-md-6 mb-3"><input type="datetime-local" className="form-control" value={f.scheduled_for} onChange={set('scheduled_for')} /></Field>
        <Field label="Assign to engineer" className="col-12 mb-3" hint="The engineer is notified and sees this on their dashboard. You can leave it unassigned and assign later.">
          <select className="form-select" value={f.assigned_to_id} onChange={set('assigned_to_id')}>
            <option value="">Unassigned</option>
            {list.map((u) => <option key={u.user_id} value={u.user_id}>{u.full_name || u.username}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Instructions" className="mb-0"><textarea className="form-control" rows={4} value={f.description} onChange={set('description')} placeholder="What needs to be done and why" /></Field>
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}
