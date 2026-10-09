import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Field, Modal, PageHeader, RiskBadge, Spinner } from '../components/ui'
import { mergeMachine } from '../hooks/useMachineData'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { SENSOR_ORDER, SENSORS, timeAgo } from '../services/format'

function AssignForm({ machine, engineers, onClose, onSaved }) {
  const [engineerId, setEngineerId] = useState(machine.assigned_engineer_id || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true); setErr('')
    try {
      await api(`/machines/${machine.machine_id}/assign`, { method: 'POST', body: { engineer_id: engineerId ? Number(engineerId) : null } })
      onSaved(); onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal title={`Assign ${machine.machine_name}`} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <Field label="Engineer responsible for maintenance" hint="The engineer will be notified and will see this machine on their dashboard until the maintenance is completed.">
        <select className="form-select" value={engineerId} onChange={(e) => setEngineerId(e.target.value)}>
          <option value="">Unassigned</option>
          {engineers.map((u) => <option key={u.user_id} value={u.user_id}>{u.full_name || u.username}</option>)}
        </select>
      </Field>
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}

function MachineForm({ machine, onClose, onSaved }) {
  const editing = !!machine
  const [f, setF] = useState({
    machine_name: machine?.machine_name || '', machine_type: machine?.machine_type || 'Centrifugal Pump', location: machine?.location || '',
    installation_date: machine?.installation_date || '', status: machine?.status || 'active', sensor_types: SENSOR_ORDER,
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const toggle = (s) => setF((x) => ({ ...x, sensor_types: x.sensor_types.includes(s) ? x.sensor_types.filter((y) => y !== s) : [...x.sensor_types, s] }))

  const save = async () => {
    setBusy(true); setErr('')
    try {
      const body = { machine_name: f.machine_name.trim(), machine_type: f.machine_type.trim(), location: f.location, status: f.status, installation_date: f.installation_date || null }
      if (editing) await api(`/machines/${machine.machine_id}`, { method: 'PUT', body })
      else await api('/machines', { method: 'POST', body: { ...body, sensor_types: f.sensor_types } })
      onSaved(); onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={editing ? `Edit ${machine.machine_name}` : 'Add machine'} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy || !f.machine_name.trim() || !f.machine_type.trim()}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="row">
        <Field label="Machine name" className="col-md-6 mb-3"><input className="form-control" value={f.machine_name} onChange={set('machine_name')} placeholder="e.g. Pump #05" /></Field>
        <Field label="Machine type" className="col-md-6 mb-3"><input className="form-control" value={f.machine_type} onChange={set('machine_type')} /></Field>
        <Field label="Location" className="col-md-6 mb-3"><input className="form-control" value={f.location} onChange={set('location')} /></Field>
        <Field label="Installation date" className="col-md-6 mb-3"><input type="date" className="form-control" value={f.installation_date || ''} onChange={set('installation_date')} /></Field>
        <Field label="Status" className="col-md-6 mb-3">
          <select className="form-select" value={f.status} onChange={set('status')}><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive</option></select>
        </Field>
      </div>
      {!editing && (
        <Field label="Create sensors with default normal ranges" hint="Ranges and units can be changed later under Sensors." className="mb-0">
          <div className="d-flex flex-wrap gap-3">
            {SENSOR_ORDER.map((s) => (
              <div className="form-check" key={s}>
                <input className="form-check-input" type="checkbox" id={`s-${s}`} checked={f.sensor_types.includes(s)} onChange={() => toggle(s)} />
                <label className="form-check-label" htmlFor={`s-${s}`}><i className={`bi ${SENSORS[s].icon} me-1`} />{SENSORS[s].label}</label>
              </div>
            ))}
          </div>
        </Field>
      )}
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}

export default function Machines() {
  const live = useLive()
  const { isAdmin } = useAuth()
  const list = useApi(() => api('/machines'), [])
  const engineers = useApi(() => (isAdmin ? api('/users') : Promise.resolve([])), [isAdmin])
  const [edit, setEdit] = useState(undefined) // undefined = closed, null = new, object = editing
  const [assign, setAssign] = useState(null)
  const [err, setErr] = useState('')
  const rows = useMemo(() => (list.data || []).map((m) => mergeMachine(m, live)), [list.data, live.predictions, live.latest, live.now])
  const activeEngineers = (engineers.data || []).filter((u) => u.role === 'engineer' && u.is_active)

  const remove = async (m) => {
    if (!window.confirm(`Delete ${m.machine_name}? All of its sensors, readings, predictions, alerts and maintenance history will be removed.`)) return
    try { await api(`/machines/${m.machine_id}`, { method: 'DELETE' }); list.reload() } catch (e) { setErr(e.message) }
  }

  return (
    <>
      <PageHeader title="Machines" subtitle="Registered equipment and its current condition" icon="bi-cpu">
        {isAdmin && <button className="btn btn-primary" onClick={() => setEdit(null)}><i className="bi bi-plus-lg me-1" />Add machine</button>}
      </PageHeader>
      <ErrorBox error={list.error || (err && { message: err })} onRetry={list.reload} />
      <Card flush>
        {list.loading && !list.data ? <Spinner /> : !rows.length ? (
          <Empty icon="bi-cpu">{isAdmin ? 'No machines registered.' : 'No machines are currently assigned to you.'}</Empty>
        ) : (
          <div className="table-responsive">
            <table className="table px-table">
              <thead><tr><th>Name</th><th>Type</th><th>Location</th><th>Installed</th><th>Sensors</th><th>Status</th><th>Risk</th><th>Last reading</th>{isAdmin && <th>Assigned to</th>}{isAdmin && <th />}</tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.machine_id}>
                    <td><Link to={`/machines/${m.machine_id}`} className="fw-semibold text-decoration-none">{m.machine_name}</Link></td>
                    <td>{m.machine_type}</td><td>{m.location || '—'}</td><td>{m.installation_date || '—'}</td><td>{m.sensor_count}</td>
                    <td><span className="d-inline-flex align-items-center gap-2"><span className={`px-dot ${m.online ? 'on' : 'off'}`} />{m.online ? 'Online' : 'Offline'}</span>
                      <span className="small text-muted text-capitalize ms-2">{m.status}</span></td>
                    <td><RiskBadge level={m.risk_level} /></td>
                    <td className="small text-muted">{timeAgo(m.lastTs, live.now)}</td>
                    {isAdmin && (
                      <td className="small">
                        {m.assigned_engineer_name
                          ? <span><i className="bi bi-person-check-fill text-success me-1" />{m.assigned_engineer_name}</span>
                          : <span className="text-muted">Unassigned</span>}
                      </td>
                    )}
                    {isAdmin && (
                      <td className="text-end text-nowrap">
                        <button className="btn btn-sm btn-outline-primary me-1" onClick={() => setAssign(m)} aria-label={`Assign ${m.machine_name}`}><i className="bi bi-person-gear" /></button>
                        <button className="btn btn-sm btn-outline-secondary me-1" onClick={() => setEdit(m)} aria-label={`Edit ${m.machine_name}`}><i className="bi bi-pencil" /></button>
                        <button className="btn btn-sm btn-outline-danger" onClick={() => remove(m)} aria-label={`Delete ${m.machine_name}`}><i className="bi bi-trash" /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {edit !== undefined && <MachineForm machine={edit} onClose={() => setEdit(undefined)} onSaved={list.reload} />}
      {assign && <AssignForm machine={assign} engineers={activeEngineers} onClose={() => setAssign(null)} onSaved={list.reload} />}
    </>
  )
}
