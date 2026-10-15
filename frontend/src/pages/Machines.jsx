import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import WorkOrderModal from '../components/WorkOrderModal'
import { useConfirm } from '../components/confirm'
import { Card, Empty, ErrorBox, Field, Modal, PageHeader, RiskBadge, Spinner } from '../components/ui'
import { connState, mergeMachine } from '../hooks/useMachineData'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { LOCATIONS, MACHINE_TYPES, SENSOR_ORDER, SENSORS, clampYear, timeAgo, toIsoLocalInput } from '../services/format'

const OTHER = 'Other'
const MIN_INSTALL = '1990-01-01'
const todayIso = () => toIsoLocalInput(new Date()).slice(0, 10)

function MachineForm({ machine, onClose, onSaved }) {
  const editing = !!machine
  const confirm = useConfirm()
  const known = machine && MACHINE_TYPES.includes(machine.machine_type)
  const [f, setF] = useState({
    machine_name: machine?.machine_name || '', machine_type: machine ? (known ? machine.machine_type : OTHER) : MACHINE_TYPES[0],
    custom_type: machine && !known ? machine.machine_type : '', location: machine?.location || '',
    installation_date: machine?.installation_date || '', status: machine?.status || 'active', sensor_types: SENSOR_ORDER,
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const toggle = (s) => setF((x) => ({ ...x, sensor_types: x.sensor_types.includes(s) ? x.sensor_types.filter((y) => y !== s) : [...x.sensor_types, s] }))
  const typeValue = (f.machine_type === OTHER ? f.custom_type : f.machine_type).trim()
  const today = todayIso()
  const dateErr = f.installation_date && (f.installation_date > today ? 'The installation date cannot be in the future.' : f.installation_date < MIN_INSTALL ? 'Enter a year from 1990 onwards.' : '')
  const locations = machine?.location && !Object.values(LOCATIONS).flat().includes(machine.location) ? [machine.location] : []

  const save = async () => {
    if (!editing && !await confirm({
      title: 'Add machine', tone: 'primary', icon: 'bi-cpu', confirmLabel: 'Add machine', message: <>Add <strong>{f.machine_name.trim()}</strong> to the plant?</>,
      detail: `${typeValue}${f.location ? ` · ${f.location}` : ''} · ${f.sensor_types.length} sensor${f.sensor_types.length === 1 ? '' : 's'} will be created with default normal ranges.`,
    })) return
    setBusy(true); setErr('')
    try {
      const body = { machine_name: f.machine_name.trim(), machine_type: typeValue, location: f.location, status: f.status, installation_date: f.installation_date || null }
      if (editing) await api(`/machines/${machine.machine_id}`, { method: 'PUT', body })
      else await api('/machines', { method: 'POST', body: { ...body, sensor_types: f.sensor_types } })
      onSaved(); onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={editing ? `Edit ${machine.machine_name}` : 'Add machine'} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy || !f.machine_name.trim() || !typeValue || !!dateErr}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add machine'}</button></>}>
      <div className="row">
        <Field label="Machine name" className="col-md-6 mb-3"><input className="form-control" value={f.machine_name} onChange={set('machine_name')} placeholder="e.g. Pump #05" /></Field>
        <Field label="Machine type" className="col-md-6 mb-3">
          <select className="form-select" value={f.machine_type} onChange={set('machine_type')}>{MACHINE_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          {f.machine_type === OTHER && <input className="form-control mt-2" value={f.custom_type} onChange={set('custom_type')} placeholder="Describe the machine type" maxLength={64} />}
        </Field>
        <Field label="Location in the factory" className="col-md-6 mb-3">
          <select className="form-select" value={f.location} onChange={set('location')}>
            <option value="">Not specified</option>
            {locations.map((l) => <option key={l}>{l}</option>)}
            {Object.entries(LOCATIONS).map(([plant, areas]) => <optgroup key={plant} label={plant}>{areas.map((l) => <option key={l}>{l}</option>)}</optgroup>)}
          </select>
        </Field>
        <Field label="Installation date" className="col-md-6 mb-3" hint="Pick a date from the calendar.">
          <input type="date" className={`form-control ${dateErr ? 'is-invalid' : ''}`} value={f.installation_date || ''} min={MIN_INSTALL} max={today}
            onChange={(e) => setF((x) => ({ ...x, installation_date: clampYear(e.target.value) }))} />
          {dateErr && <div className="invalid-feedback d-block">{dateErr}</div>}
        </Field>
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
      {!editing && <div className="form-text mt-3"><i className="bi bi-info-circle me-1" />A new machine shows <strong>Awaiting data</strong> until its sensors send their first readings, then it switches to Online.</div>}
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}

export default function Machines() {
  const live = useLive()
  const { isAdmin } = useAuth()
  const confirm = useConfirm()
  const list = useApi(() => api('/machines'), [])
  const [edit, setEdit] = useState(undefined) // undefined = closed, null = new, object = editing
  const [wo, setWo] = useState(null)
  const [err, setErr] = useState('')
  const rows = useMemo(() => (list.data || []).map((m) => mergeMachine(m, live)), [list.data, live.predictions, live.latest, live.now])

  const remove = async (m) => {
    if (!await confirm({
      title: 'Delete machine', message: <>Delete <strong>{m.machine_name}</strong>?</>, confirmLabel: 'Delete machine',
      detail: 'All of its sensors, readings, predictions, alerts and maintenance history will be permanently removed. This cannot be undone.',
    })) return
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
              <thead><tr><th>Name</th><th>Type</th><th>Location</th><th>Installed</th><th>Sensors</th><th>Status</th><th>Risk</th><th>Last reading</th>{isAdmin && <th>Work in progress</th>}{isAdmin && <th />}</tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.machine_id}>
                    <td><Link to={`/machines/${m.machine_id}`} className="fw-semibold text-decoration-none">{m.machine_name}</Link></td>
                    <td>{m.machine_type}</td><td>{m.location || '—'}</td><td>{m.installation_date || '—'}</td><td>{m.sensor_count}</td>
                    <td><span className="d-inline-flex align-items-center gap-2"><span className={`px-dot ${connState(m).cls}`} />{connState(m).label}</span>
                      <span className="small text-muted text-capitalize ms-2">{m.status}</span></td>
                    <td><RiskBadge level={m.risk_level} /></td>
                    <td className="small text-muted">{timeAgo(m.lastTs, live.now)}</td>
                    {isAdmin && (
                      <td className="small">
                        {m.active_work_orders
                          ? <span><i className="bi bi-clipboard-check text-success me-1" />{m.active_work_orders} open{m.assigned_engineer_name ? ` · ${m.assigned_engineer_name}` : ' · unassigned'}</span>
                          : <span className="text-muted">None</span>}
                      </td>
                    )}
                    {isAdmin && (
                      <td className="text-end text-nowrap">
                        <button className="btn btn-sm btn-outline-primary me-1" onClick={() => setWo(m)} aria-label={`Create work order for ${m.machine_name}`} title="Create work order"><i className="bi bi-clipboard-plus" /></button>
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
      {wo && <WorkOrderModal machines={list.data || []} machineId={wo.machine_id} onClose={() => setWo(null)} onSaved={list.reload} />}
    </>
  )
}
