import { useState } from 'react'
import { useConfirm } from '../components/confirm'
import { Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { SENSORS, SENSOR_ORDER, fmtNum, timeAgo } from '../services/format'

const DEFAULTS = {
  temperature: ['°C', 40, 80], vibration: ['mm/s', 0.1, 0.5], pressure: ['bar', 2.5, 4.5],
  current: ['A', 8, 16], speed: ['rpm', 1400, 1600], load: ['%', 40, 80],
}

function SensorForm({ sensor, machines, onClose, onSaved }) {
  const editing = !!sensor
  const [f, setF] = useState({
    machine_id: sensor?.machine_id || machines[0]?.machine_id || '', sensor_type: sensor?.sensor_type || 'temperature',
    unit: sensor?.unit || DEFAULTS.temperature[0], normal_min: sensor?.normal_min ?? DEFAULTS.temperature[1],
    normal_max: sensor?.normal_max ?? DEFAULTS.temperature[2], status: sensor?.status || 'active',
  })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const pickType = (e) => { const t = e.target.value; const d = DEFAULTS[t]; setF((x) => ({ ...x, sensor_type: t, unit: d[0], normal_min: d[1], normal_max: d[2] })) }
  const save = async () => {
    setErr('')
    try {
      const nums = { normal_min: Number(f.normal_min), normal_max: Number(f.normal_max) }
      if (editing) await api(`/sensors/${sensor.sensor_id}`, { method: 'PUT', body: { unit: f.unit, status: f.status, ...nums } })
      else await api('/sensors', { method: 'POST', body: { machine_id: Number(f.machine_id), sensor_type: f.sensor_type, unit: f.unit, status: f.status, ...nums } })
      onSaved(); onClose()
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal title={editing ? 'Edit sensor' : 'Add sensor'} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
      <div className="row">
        <Field label="Machine" className="col-md-6 mb-3"><select className="form-select" value={f.machine_id} onChange={set('machine_id')} disabled={editing}>
          {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}</select></Field>
        <Field label="Sensor type" className="col-md-6 mb-3"><select className="form-select" value={f.sensor_type} onChange={pickType} disabled={editing}>
          {SENSOR_ORDER.map((s) => <option key={s} value={s}>{SENSORS[s].label}</option>)}</select></Field>
        <Field label="Unit" className="col-md-4 mb-3"><input className="form-control" value={f.unit} onChange={set('unit')} maxLength={16} /></Field>
        <Field label="Normal min" className="col-md-4 mb-3"><input type="number" step="any" className="form-control" value={f.normal_min} onChange={set('normal_min')} /></Field>
        <Field label="Normal max" className="col-md-4 mb-3"><input type="number" step="any" className="form-control" value={f.normal_max} onChange={set('normal_max')} /></Field>
        <Field label="Status" className="col-md-6 mb-0"><select className="form-select" value={f.status} onChange={set('status')}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
      </div>
      <div className="form-text mt-3">The normal range defines what the models treat as healthy for this sensor (readings are scaled to it), so set it from the machine's specification.</div>
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}

export default function Sensors() {
  const { isAdmin } = useAuth()
  const live = useLive()
  const confirm = useConfirm()
  const [machineId, setMachineId] = useState('')
  const [edit, setEdit] = useState(undefined)
  const [err, setErr] = useState('')
  const machines = useApi(() => api('/machines'), [])
  const sensors = useApi(() => api('/sensors', { params: { machine_id: machineId } }), [machineId])
  const names = Object.fromEntries((machines.data || []).map((m) => [m.machine_id, m.machine_name]))

  const remove = async (s) => {
    if (!await confirm({
      title: 'Delete sensor', message: <>Delete the <strong>{s.sensor_type}</strong> sensor of <strong>{names[s.machine_id]}</strong>?</>, confirmLabel: 'Delete sensor',
      detail: 'All of its readings will be permanently removed. This cannot be undone.',
    })) return
    try { await api(`/sensors/${s.sensor_id}`, { method: 'DELETE' }); sensors.reload() } catch (e) { setErr(e.message) }
  }

  return (
    <>
      <PageHeader title="Sensors" subtitle="One machine → many sensors. Normal ranges drive scaling, anomaly detection and alerts." icon="bi-broadcast">
        <select className="form-select form-select-sm w-auto" value={machineId} onChange={(e) => setMachineId(e.target.value)} aria-label="Machine filter">
          <option value="">All machines</option>{machines.data?.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}
        </select>
        {isAdmin && machines.data && <button className="btn btn-primary" onClick={() => setEdit(null)}><i className="bi bi-plus-lg me-1" />Add sensor</button>}
      </PageHeader>
      <ErrorBox error={sensors.error || (err && { message: err })} onRetry={sensors.reload} />
      <Card flush>
        {sensors.loading && !sensors.data ? <Spinner /> : !sensors.data?.length ? <Empty icon="bi-broadcast">No sensors.</Empty> : (
          <div className="table-responsive">
            <table className="table px-table">
              <thead><tr><th>Machine</th><th>Sensor</th><th>Unit</th><th>Normal range</th><th>Live value</th><th>Status</th>{isAdmin && <th />}</tr></thead>
              <tbody>
                {sensors.data.map((s) => {
                  const v = live.latest[s.machine_id]?.[s.sensor_type]
                  const out = v && (v.value < s.normal_min || v.value > s.normal_max)
                  return (
                    <tr key={s.sensor_id}>
                      <td>{names[s.machine_id]}</td>
                      <td><i className={`bi ${SENSORS[s.sensor_type]?.icon} me-2`} style={{ color: SENSORS[s.sensor_type]?.color }} />{SENSORS[s.sensor_type]?.label}</td>
                      <td>{s.unit}</td><td>{s.normal_min} – {s.normal_max}</td>
                      <td>{v ? <span className={out ? 'text-accent fw-bold' : ''}>{fmtNum(v.value, 2)} <span className="small text-muted">{timeAgo(v.ts, live.now)}</span></span> : <span className="text-muted">—</span>}</td>
                      <td><span className={`badge ${s.status === 'active' ? 'text-bg-success' : 'text-bg-secondary'}`}>{s.status}</span></td>
                      {isAdmin && <td className="text-end text-nowrap">
                        <button className="btn btn-sm btn-outline-secondary me-1" onClick={() => setEdit(s)} aria-label="Edit sensor"><i className="bi bi-pencil" /></button>
                        <button className="btn btn-sm btn-outline-danger" onClick={() => remove(s)} aria-label="Delete sensor"><i className="bi bi-trash" /></button></td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {edit !== undefined && machines.data && <SensorForm sensor={edit} machines={machines.data} onClose={() => setEdit(undefined)} onSaved={sensors.reload} />}
    </>
  )
}
