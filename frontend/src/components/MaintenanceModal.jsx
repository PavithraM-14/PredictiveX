import { useState } from 'react'
import { api } from '../services/api'
import { toIsoLocalInput } from '../services/format'
import { Field, Modal } from './ui'

const TYPES = ['inspection', 'repair', 'replacement', 'lubrication', 'calibration', 'other']

/** Schedule / log a maintenance action. If `alert` is given the alert is acknowledged and linked. */
export default function MaintenanceModal({ machines, machineId, alert, suggestion, onClose, onSaved }) {
  const [f, setF] = useState({
    machine_id: machineId || machines[0]?.machine_id || '',
    action_type: suggestion?.type || 'inspection',
    description: suggestion?.text || '',
    scheduled_for: toIsoLocalInput(new Date(Date.now() + 2 * 3600 * 1000)),
    status: 'scheduled',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  const save = async () => {
    setBusy(true); setErr('')
    try {
      const body = {
        machine_id: Number(f.machine_id), action_type: f.action_type, description: f.description, status: f.status,
        scheduled_for: f.scheduled_for ? new Date(f.scheduled_for).toISOString() : null,
      }
      if (alert) body.alert_id = alert.alert_id
      if (alert?.prediction_id) body.prediction_id = alert.prediction_id
      const r = await api('/maintenance', { method: 'POST', body })
      onSaved?.(r); onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal title="Schedule maintenance" onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy || !f.machine_id}>{busy ? 'Saving…' : 'Save maintenance action'}</button></>}>
      {alert && <div className="alert alert-warning py-2 small"><i className="bi bi-bell me-1" />Saving will also acknowledge alert #{alert.alert_id} ({alert.severity}) and link it to this action.</div>}
      <div className="row">
        <Field label="Machine" className="col-md-6 mb-3">
          <select className="form-select" value={f.machine_id} onChange={set('machine_id')} disabled={!!machineId}>
            {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}
          </select>
        </Field>
        <Field label="Action type" className="col-md-6 mb-3">
          <select className="form-select text-capitalize" value={f.action_type} onChange={set('action_type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        <Field label="Scheduled for" className="col-md-6 mb-3"><input type="datetime-local" className="form-control" value={f.scheduled_for} onChange={set('scheduled_for')} /></Field>
        <Field label="Status" className="col-md-6 mb-3">
          <select className="form-select" value={f.status} onChange={set('status')}>
            <option value="scheduled">Scheduled</option><option value="in_progress">In progress</option><option value="completed">Completed</option>
          </select>
        </Field>
      </div>
      <Field label="Description" className="mb-0"><textarea className="form-control" rows={4} value={f.description} onChange={set('description')} placeholder="What will be done and why" /></Field>
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}
