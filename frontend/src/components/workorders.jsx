import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import { Modal } from './ui'

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
export const priorityRank = (p) => PRIORITIES.indexOf(p)
export const ACTIVE = ['scheduled', 'in_progress']
export const STATUS_LABEL = { scheduled: 'To do', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' }
const STATUS_CLASS = { scheduled: 'text-bg-primary', in_progress: 'text-bg-warning', completed: 'text-bg-success', cancelled: 'text-bg-secondary' }

export const PriorityBadge = ({ priority }) => <span className={`px-badge ${priority}`}>{priority}</span>
export const StatusBadge = ({ status }) => <span className={`badge ${STATUS_CLASS[status] || 'text-bg-light'}`}>{STATUS_LABEL[status] || status}</span>

export const isOverdue = (wo, now = Date.now()) => ACTIVE.includes(wo.status) && wo.scheduled_for && new Date(wo.scheduled_for).getTime() < now
export const fmtDue = (ts) => (ts ? new Date(ts).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : 'No due date')

/** Most urgent first: priority, then earliest due date. */
export const byUrgency = (a, b) => priorityRank(b.priority) - priorityRank(a.priority)
  || (a.scheduled_for ? new Date(a.scheduled_for).getTime() : Infinity) - (b.scheduled_for ? new Date(b.scheduled_for).getTime() : Infinity)

function CompleteModal({ wo, onClose, onDone }) {
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    setBusy(true); setErr('')
    try { await api(`/maintenance/${wo.log_id}`, { method: 'PUT', body: { status: 'completed', completion_notes: notes.trim() || undefined } }); onDone(); onClose() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Complete work order #${wo.log_id}`} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Back</button>
        <button className="btn btn-success" onClick={save} disabled={busy}><i className="bi bi-check2-circle me-1" />{busy ? 'Saving…' : 'Mark as completed'}</button></>}>
      <div className="small text-muted mb-2">{wo.machine_name} · <span className="text-capitalize">{wo.action_type}</span></div>
      <label className="form-label small fw-semibold mb-1">What was done? (optional)</label>
      <textarea className="form-control" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Replaced worn bearing, vibration back to normal" />
      <div className="form-text">Completing returns the machine to service and removes it from your list. This record stays in your history.</div>
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}

/** One work order as a card: what, where, how urgent, and the next action for the engineer. */
export function WorkOrderCard({ wo, now, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const overdue = isOverdue(wo, now)

  const start = async () => {
    setBusy(true); setErr('')
    try { await api(`/maintenance/${wo.log_id}`, { method: 'PUT', body: { status: 'in_progress' } }); onChanged() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <div className={`px-wo ${wo.priority} ${overdue ? 'overdue' : ''}`}>
      <div className="d-flex align-items-center gap-2 mb-1">
        <PriorityBadge priority={wo.priority} />
        <StatusBadge status={wo.status} />
        {overdue && <span className="badge text-bg-danger">Overdue</span>}
        <span className="ms-auto small text-muted">#{wo.log_id}</span>
      </div>
      <div className="px-wo-title">
        {wo.status === 'completed' || wo.status === 'cancelled'
          ? <span>{wo.machine_name}</span>
          : <Link to={`/machines/${wo.machine_id}`} className="text-decoration-none">{wo.machine_name}</Link>}
        <span className="text-muted fw-normal"> · {wo.machine_type}</span>
      </div>
      <div className="small"><i className="bi bi-wrench-adjustable me-1 text-accent" /><span className="text-capitalize fw-semibold">{wo.action_type}</span></div>
      {wo.description && <div className="small mt-1">{wo.description}</div>}
      <div className="small text-muted mt-2 d-flex flex-wrap gap-3">
        <span><i className="bi bi-calendar-event me-1" />Due {fmtDue(wo.scheduled_for)}</span>
        {wo.started_at && <span><i className="bi bi-play-circle me-1" />Started {fmtDue(wo.started_at)}</span>}
        {wo.completed_at && <span className="text-success"><i className="bi bi-check-circle me-1" />Done {fmtDue(wo.completed_at)}</span>}
        {wo.assigned_to_name && <span><i className="bi bi-person me-1" />{wo.assigned_to_name}</span>}
      </div>
      {wo.completion_notes && <div className="small mt-2 px-wo-notes"><i className="bi bi-chat-left-text me-1" />{wo.completion_notes}</div>}
      {err && <div className="alert alert-danger py-1 small mt-2 mb-0">{err}</div>}
      {wo.status === 'scheduled' && (
        <button className="btn btn-primary w-100 mt-3 px-wo-btn" onClick={start} disabled={busy}><i className="bi bi-play-fill me-1" />{busy ? 'Starting…' : 'Start work'}</button>
      )}
      {wo.status === 'in_progress' && (
        <button className="btn btn-success w-100 mt-3 px-wo-btn" onClick={() => setDone(true)}><i className="bi bi-check2-circle me-1" />Complete</button>
      )}
      {done && <CompleteModal wo={wo} onClose={() => setDone(false)} onDone={onChanged} />}
    </div>
  )
}
