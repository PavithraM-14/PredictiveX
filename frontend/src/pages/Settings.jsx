import { useEffect, useState } from 'react'
import { Bar, Card, Empty, ErrorBox, Field, PageHeader, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { fmtNum, fmtTime } from '../services/format'

// ------------------------------------------------------------------ profile
function Profile() {
  const { user, setUser } = useAuth()
  const [f, setF] = useState({ full_name: user.full_name, email: user.email })
  const [pw, setPw] = useState({ current_password: '', new_password: '' })
  const [msg, setMsg] = useState(null)
  const [msg2, setMsg2] = useState(null)
  const save = async () => { try { setUser(await api('/auth/me', { method: 'PUT', body: f })); setMsg({ ok: 'Profile updated' }) } catch (e) { setMsg({ err: e.message }) } }
  const change = async () => {
    try { await api('/auth/change-password', { method: 'POST', body: pw }); setPw({ current_password: '', new_password: '' }); setMsg2({ ok: 'Password changed' }) } catch (e) { setMsg2({ err: e.message }) }
  }
  const Note = ({ m }) => m && <div className={`alert py-2 small mt-3 mb-0 ${m.ok ? 'alert-success' : 'alert-danger'}`}>{m.ok || m.err}</div>
  return (
    <div className="row g-3">
      <div className="col-lg-6"><Card title="Profile" icon="bi-person-circle">
        <dl className="row small"><dt className="col-4 text-muted fw-normal">Username</dt><dd className="col-8">{user.username}</dd>
          <dt className="col-4 text-muted fw-normal">Role</dt><dd className="col-8">{user.role === 'admin' ? 'System Administrator' : 'Maintenance Engineer'}</dd></dl>
        <Field label="Full name"><input className="form-control" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" className="form-control" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <button className="btn btn-primary" onClick={save}>Save profile</button><Note m={msg} />
      </Card></div>
      <div className="col-lg-6"><Card title="Change password" icon="bi-key">
        <Field label="Current password"><input type="password" className="form-control" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
        <Field label="New password" hint="At least 8 characters"><input type="password" className="form-control" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
        <button className="btn btn-outline-primary" onClick={change} disabled={!pw.current_password || pw.new_password.length < 8}>Change password</button><Note m={msg2} />
      </Card></div>
    </div>
  )
}

// ------------------------------------------------------------------ thresholds
const NumField = ({ label, value, onChange, step = 'any', hint }) => (
  <Field label={label} hint={hint} className="col-md-4 mb-3"><input type="number" step={step} className="form-control form-control-sm" value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} /></Field>
)

function Thresholds() {
  const cfg = useApi(() => api('/settings/runtime'), [])
  const [f, setF] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { if (cfg.data) setF(JSON.parse(JSON.stringify(cfg.data))) }, [cfg.data])
  if (!f) return cfg.error ? <ErrorBox error={cfg.error} /> : <Spinner />
  const setR = (k, v) => setF((x) => ({ ...x, risk: { ...x.risk, [k]: v } }))
  const setW = (k, v) => setF((x) => ({ ...x, risk: { ...x.risk, weights: { ...x.risk.weights, [k]: v } } }))
  const setA = (k, v) => setF((x) => ({ ...x, alerts: { ...x.alerts, [k]: v } }))
  const save = async () => { try { setF(await api('/settings/runtime', { method: 'PUT', body: f })); setMsg({ ok: 'Thresholds saved. They apply to the next evaluation.' }) } catch (e) { setMsg({ err: e.message }) } }
  const reset = async () => { try { setF(await api('/settings/runtime/reset', { method: 'POST' })); setMsg({ ok: 'Restored defaults' }) } catch (e) { setMsg({ err: e.message }) } }
  return (
    <>
      <Card title="Risk engine" icon="bi-shield-check" className="mb-3">
        <div className="small text-muted mb-3">risk score = weighted mean of anomaly score, RUL risk and sensor-deviation risk. The level is decided by the thresholds below; RUL limits force a minimum level when corroborated.</div>
        <div className="row">
          <NumField label="Weight: anomaly" value={f.risk.weights.anomaly} onChange={(v) => setW('anomaly', v)} step={0.05} />
          <NumField label="Weight: RUL" value={f.risk.weights.rul} onChange={(v) => setW('rul', v)} step={0.05} />
          <NumField label="Weight: deviation" value={f.risk.weights.deviation} onChange={(v) => setW('deviation', v)} step={0.05} />
          <NumField label="MEDIUM at risk ≥" value={f.risk.medium_threshold} onChange={(v) => setR('medium_threshold', v)} step={0.05} />
          <NumField label="HIGH at risk ≥" value={f.risk.high_threshold} onChange={(v) => setR('high_threshold', v)} step={0.05} />
          <NumField label="CRITICAL at risk ≥" value={f.risk.critical_threshold} onChange={(v) => setR('critical_threshold', v)} step={0.05} />
          <NumField label="HIGH if RUL ≤ (hours)" value={f.risk.high_rul_hours} onChange={(v) => setR('high_rul_hours', v)} />
          <NumField label="CRITICAL if RUL ≤ (hours)" value={f.risk.critical_rul_hours} onChange={(v) => setR('critical_rul_hours', v)} />
        </div>
      </Card>
      <Card title="Alert rules" icon="bi-bell" className="mb-3">
        <div className="small text-muted mb-3">Sensor deviations are in normal-range units: 1.0 = at the edge of the sensor's normal range.</div>
        <div className="row">
          <NumField label="Sensor alert (MEDIUM) at |dev| ≥" value={f.alerts.sensor_z_threshold} onChange={(v) => setA('sensor_z_threshold', v)} step={0.1} />
          <NumField label="HIGH at |dev| ≥" value={f.alerts.sensor_high_z} onChange={(v) => setA('sensor_high_z', v)} step={0.1} />
          <NumField label="CRITICAL at |dev| ≥" value={f.alerts.sensor_critical_z} onChange={(v) => setA('sensor_critical_z', v)} step={0.1} />
          <NumField label="Instability (rolling std) ≥" value={f.alerts.instability_std_threshold} onChange={(v) => setA('instability_std_threshold', v)} step={0.05} />
          <NumField label="Frames before a sensor alert" value={f.alerts.persistence_frames} onChange={(v) => setA('persistence_frames', v)} step={1} />
          <NumField label="Frames before an anomaly alert" value={f.alerts.anomaly_min_frames} onChange={(v) => setA('anomaly_min_frames', v)} step={1} />
          <NumField label="Cooldown after acknowledge (min)" value={f.alerts.cooldown_minutes} onChange={(v) => setA('cooldown_minutes', v)} />
        </div>
      </Card>
      <div className="d-flex gap-2"><button className="btn btn-primary" onClick={save}>Save thresholds</button><button className="btn btn-outline-secondary" onClick={reset}>Restore defaults</button></div>
      {msg && <div className={`alert py-2 small mt-3 ${msg.ok ? 'alert-success' : 'alert-danger'}`}>{msg.ok || msg.err}</div>}
    </>
  )
}

// ------------------------------------------------------------------ simulator
function Simulator() {
  const live = useLive()
  const st = useApi(() => api('/simulator/status'), [], { interval: 10000 })
  const [life, setLife] = useState(120)
  const [fault, setFault] = useState('')
  const [msg, setMsg] = useState(null)
  const status = live.sim || st.data?.status
  const send = async (machine_id, mode) => {
    setMsg(null)
    try {
      const body = { machine_id, mode }
      if (mode === 'degradation') body.life_frames = Number(life)
      if (fault) body.fault_type = fault
      await api('/simulator/control', { method: 'POST', body })
      setMsg({ ok: `Sent "${mode}" to ${machine_id === 'all' ? 'all machines' : `machine ${machine_id}`}` })
    } catch (e) { setMsg({ err: e.message }) }
  }
  return (
    <>
      <div className="alert alert-warning small"><i className="bi bi-info-circle me-1" /><strong>Demo only.</strong> These controls talk to the sensor <em>simulator</em> over MQTT. With real IoT devices there is no simulator and this page has no effect. The dashboard, models and alerts behave identically either way.</div>
      <Card title="Simulator control" icon="bi-sliders" className="mb-3">
        <div className="row g-3 align-items-end mb-3">
          <Field label="Frames from onset to failure" hint="1 frame = the configured operating hours (HOURS_PER_FRAME)" className="col-md-3 mb-0"><input type="number" min="20" className="form-control form-control-sm" value={life} onChange={(e) => setLife(e.target.value)} /></Field>
          <Field label="Fault type" className="col-md-3 mb-0"><select className="form-select form-select-sm" value={fault} onChange={(e) => setFault(e.target.value)}>
            <option value="">Machine default</option><option value="bearing">Bearing wear (vibration ↑)</option><option value="overheat">Overheating (temperature ↑)</option><option value="pressure">Pressure instability</option></select></Field>
          <div className="col-md-6 d-flex gap-2 flex-wrap justify-content-md-end">
            <span className="align-self-center small text-muted">All machines:</span>
            {['normal', 'degradation', 'failure'].map((m) => <button key={m} className="btn btn-sm btn-outline-primary text-capitalize" onClick={() => send('all', m)}>{m}</button>)}
          </div>
        </div>
        {!st.data?.mqtt_connected && <div className="alert alert-danger py-2 small">MQTT broker not connected: commands cannot be delivered.</div>}
        {msg && <div className={`alert py-2 small ${msg.ok ? 'alert-success' : 'alert-danger'}`}>{msg.ok || msg.err}</div>}
        {!status?.machines?.length ? <Empty icon="bi-cpu">No simulator is publishing status. Start it with <code>python -m simulator.run</code>.</Empty> : (
          <div className="table-responsive"><table className="table px-table">
            <thead><tr><th>Machine</th><th>Simulated mode</th><th>State</th><th>Fault type</th><th style={{ minWidth: 140 }}>Degradation progress</th><th /></tr></thead>
            <tbody>{status.machines.map((m) => (
              <tr key={m.machine_id}><td className="fw-semibold">{m.name}</td><td className="text-capitalize">{m.mode}</td>
                <td><span className={`badge ${m.sim_state === 'failed' ? 'text-bg-danger' : m.sim_state === 'degrading' ? 'text-bg-warning' : 'text-bg-success'}`}>{m.sim_state}</span></td>
                <td className="small text-capitalize">{m.fault_type}</td><td><Bar value={m.progress} /></td>
                <td className="text-end text-nowrap">{['normal', 'degradation', 'failure'].map((mode) => (
                  <button key={mode} className={`btn btn-sm me-1 text-capitalize ${m.mode === mode ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => send(m.machine_id, mode)}>{mode}</button>))}</td></tr>))}</tbody></table></div>
        )}
        {status?.time && <div className="small text-muted mt-2">Simulator heartbeat {fmtTime(status.time, true)} · interval {status.interval}s</div>}
      </Card>
    </>
  )
}

// ------------------------------------------------------------------ model analytics
const Metric = ({ label, value, fmt = (v) => fmtNum(v, 3), hint }) => (
  <div className="px-tile h-100"><div className="small text-muted">{label}</div><div className="v">{value == null ? '—' : fmt(value)}</div>{hint && <div className="small text-muted">{hint}</div>}</div>
)

/** Results on public / real datasets, produced by ml/training/train_rul_cmapss.py and train_anomaly_metropt3.py. */
function Benchmarks({ data }) {
  const cm = ['FD001', 'FD002', 'FD003', 'FD004'].map((s) => [s, data[`rul_cmapss_${s.toLowerCase()}`]]).filter((r) => r[1])
  const mp = data.anomaly_metropt3
  if (!cm.length && !mp) return null
  return (
    <>
      {mp && (
        <Card title="Real-data anomaly detection — MetroPT-3 (metro-train compressor)" icon="bi-patch-check" className="mb-3">
          <div className="small text-muted mb-2">{mp.dataset}. {mp.labels}. Split: {mp.split}. Window {mp.window}; alarm = {mp.alarm_rule}.</div>
          <div className="table-responsive"><table className="table px-table">
            <thead><tr><th>Model</th><th>ROC-AUC</th><th>Precision</th><th>Recall</th><th>F1</th><th>Failures detected</th><th>False alarms / day</th></tr></thead>
            <tbody>{[['Isolation Forest', mp.isolation_forest], ['Baseline: control chart (max |z|)', mp.baseline_control_chart]].map(([n, r]) => (
              <tr key={n} className={n.startsWith('Baseline') ? 'text-muted' : ''}><td className="fw-semibold">{n}</td><td>{fmtNum(r.roc_auc, 3)}</td><td>{fmtNum(r.precision, 3)}</td><td>{fmtNum(r.recall, 3)}</td>
                <td>{fmtNum(r.f1, 3)}</td><td>{r.events_detected} / {r.events.length}</td><td>{fmtNum(r.false_alarms_per_normal_day, 2)}</td></tr>))}</tbody></table></div>
          <div className="small fw-semibold mb-1">Isolation Forest, per documented failure</div>
          {mp.isolation_forest.events.map((e) => (
            <div key={e.start} className="small d-flex gap-3"><span style={{ width: 150 }}>{e.start.slice(0, 16)}</span>
              <span>{e.detected ? <span className="text-success">detected</span> : <span className="text-danger">missed</span>}{e.lead_hours_before_failure_start != null && (e.lead_hours_before_failure_start >= 0
                ? ` · first alarm ${fmtNum(e.lead_hours_before_failure_start, 1)} h before the documented failure began`
                : ` · first alarm ${Math.round(-e.lead_hours_before_failure_start * 60)} min after the documented failure began`)}</span></div>))}
          <div className="small text-muted mt-2">Trained only on data recorded before the first failure; threshold taken from the training data, not tuned on the test period. Separate from the live pipeline's default (simulation-trained) model.</div>
        </Card>
      )}
      {cm.length > 0 && (
        <Card title="Public RUL benchmark — NASA C-MAPSS turbofan" icon="bi-bar-chart" className="mb-3">
          <div className="small text-muted mb-2">Random-forest RUL with the same windowed-feature method, on the official test engines. Independent of the simulator (NASA-generated data, 21 sensors). Lower is better.</div>
          <div className="table-responsive"><table className="table px-table">
            <thead><tr><th>Subset</th><th>Test engines</th><th>RMSE (cycles)</th><th>RMSE, capped truth</th><th>MAE (cycles)</th><th>NASA score</th></tr></thead>
            <tbody>{cm.map(([s, m]) => (
              <tr key={s}><td className="fw-semibold">{s}</td><td>{m.test.n_test_engines}</td><td>{fmtNum(m.test.rmse_cycles_uncapped_truth ?? m.test.rmse_cycles, 2)}</td><td>{fmtNum(m.test.rmse_cycles, 2)}</td>
                <td>{fmtNum(m.test.mae_cycles_uncapped_truth ?? m.test.mae_cycles, 2)}</td><td>{fmtNum(m.test.nasa_score, 0)}</td></tr>))}</tbody></table></div>
          <div className="small text-muted">"Capped truth" limits the reference RUL to 125 cycles, which is more lenient. The first RMSE column is against the official uncapped RUL.</div>
        </Card>
      )}
    </>
  )
}

function ModelAnalytics() {
  const metrics = useApi(() => api('/models/metrics'), [])
  const status = useApi(() => api('/models/status'), [])
  if (metrics.loading) return <Spinner />
  const a = metrics.data?.anomaly
  const rf = metrics.data?.rul_forest
  const gru = metrics.data?.rul_gru
  const active = status.data?.rul?.algorithm
  const cm = a?.test.confusion_matrix
  return (
    <>
      <ErrorBox error={metrics.error || status.error} />
      <div className="row g-3 mb-3">
        {[['Anomaly model', status.data?.anomaly], ['RUL model', status.data?.rul], ['Explainability', status.data?.explainability]].map(([t, s]) => (
          <div className="col-md-4" key={t}><Card title={t} icon="bi-cpu" className="h-100">
            {s?.loaded ? <><span className="badge text-bg-success mb-2">Loaded</span><div className="small">{s.algorithm || s.method}</div>
              {s.metadata?.trained_at && <div className="small text-muted">trained {fmtTime(s.metadata.trained_at, true)}</div>}</>
              : <><span className="badge text-bg-danger mb-2">Not available</span><div className="small text-muted">{status.data?.errors?.[t.startsWith('Anomaly') ? 'anomaly' : 'rul'] || 'Not loaded'}</div></>}
          </Card></div>))}
      </div>
      {!metrics.data || !Object.keys(metrics.data).length ? (
        <Card><Empty icon="bi-clipboard-data">No evaluation results yet. Train the models — metrics are written to <code>models/metrics.json</code> and shown here. No numbers are shown until they have been measured.</Empty></Card>
      ) : (
        <>
          <div className="alert alert-warning small"><i className="bi bi-exclamation-triangle me-1" />
            {a?.caveat || rf?.caveat} The anomaly and RUL figures in the first two cards were measured on held-out <strong>simulated</strong> machines from the same
            generator that produced the training data. The <strong>benchmarks</strong> card at the bottom uses public / real datasets.</div>
          {a && (
            <Card title="Anomaly detection — Isolation Forest" icon="bi-shield-exclamation" className="mb-3">
              <div className="small text-muted mb-3">Test split: {a.data.test.runs} machines · {a.data.test.frames} frames ({a.data.test.anomalous_frames} anomalous). Label: {a.label_definition}. Trained on {a.hyperparameters.train_rows} healthy frames only.</div>
              <div className="row g-3">
                <div className="col-6 col-lg-2"><Metric label="Precision" value={a.test.precision} /></div>
                <div className="col-6 col-lg-2"><Metric label="Recall" value={a.test.recall} /></div>
                <div className="col-6 col-lg-2"><Metric label="F1-score" value={a.test.f1} /></div>
                <div className="col-6 col-lg-2"><Metric label="False-alarm rate" value={a.test.false_alarm_rate_healthy} fmt={(v) => `${(v * 100).toFixed(1)}%`} hint="healthy frames flagged" /></div>
                <div className="col-lg-4">
                  <table className="table table-sm text-center mb-0" style={{ fontSize: '.85rem' }}><thead><tr><th /><th>Pred. normal</th><th>Pred. anomaly</th></tr></thead>
                    <tbody><tr><th>Actual normal</th><td>{cm.tn}</td><td className="text-danger">{cm.fp}</td></tr><tr><th>Actual anomaly</th><td className="text-danger">{cm.fn}</td><td className="fw-bold">{cm.tp}</td></tr></tbody></table>
                  <div className="small text-muted text-center">Confusion matrix (frames)</div>
                </div>
              </div>
              <div className="mt-3 small fw-semibold">Detection rate by simulated health band</div>
              {a.test.detection_by_health_band.map((b) => (
                <div key={b.health_from} className="d-flex align-items-center gap-3 small mb-1"><span style={{ width: 130 }}>health {b.health_from}–{b.health_to}</span><div className="flex-grow-1"><Bar value={b.detected_fraction} level="LOW" /></div><span style={{ width: 48 }} className="text-end">{(b.detected_fraction * 100).toFixed(0)}%</span></div>))}
              <div className="small text-muted mt-2">Threshold calibration (validation split): score 0 at {fmtNum(a.threshold_calibration.lo, 3)}, anomaly at ≥ {fmtNum(a.threshold_calibration.threshold, 3)}, score 1 at {fmtNum(a.threshold_calibration.hi, 3)} (raw isolation score).</div>
            </Card>
          )}
          {(rf || gru) && (
            <Card title="Remaining useful life" icon="bi-hourglass-split" className="mb-3">
              <div className="small text-muted mb-3">Errors on the test split, in frames and operating hours (assuming {rf?.test.hours_per_frame_assumed} h/frame). RUL is capped at 200 frames. Baselines show what predicting a constant would score.</div>
              <div className="table-responsive"><table className="table px-table">
                <thead><tr><th>Model</th><th>MAE (frames)</th><th>RMSE (frames)</th><th>MAE (h)</th><th>RMSE (h)</th><th>MAE near failure (&lt;50 fr.)</th><th /></tr></thead>
                <tbody>
                  {[['Random forest (window features)', rf, 'random_forest'], ['GRU (Keras)', gru, 'gru']].filter((r) => r[1]).map(([n, m, key]) => (
                    <tr key={n}><td className="fw-semibold">{n}</td><td>{fmtNum(m.test.mae_frames, 1)}</td><td>{fmtNum(m.test.rmse_frames, 1)}</td><td>{fmtNum(m.test.mae_hours, 1)}</td><td>{fmtNum(m.test.rmse_hours, 1)}</td><td>{fmtNum(m.test.mae_frames_near_failure, 1)}</td>
                      <td>{active === key && <span className="badge text-bg-success">in use</span>}</td></tr>))}
                  {rf && Object.entries(rf.naive_baselines_on_test).map(([k, m]) => (
                    <tr key={k} className="text-muted"><td>Baseline: {k.replace(/_/g, ' ')}</td><td>{fmtNum(m.mae_frames, 1)}</td><td>{fmtNum(m.rmse_frames, 1)}</td><td>{fmtNum(m.mae_hours, 1)}</td><td>{fmtNum(m.rmse_hours, 1)}</td><td>{fmtNum(m.mae_frames_near_failure, 1)}</td><td /></tr>))}
                </tbody></table></div>
              <div className="small text-muted">Test set: {rf?.data.test.runs} machines, {rf?.test.n_eval} windows.</div>
            </Card>
          )}
          <Benchmarks data={metrics.data} />
        </>
      )}
    </>
  )
}

const TABS = [
  { id: 'profile', label: 'Profile', icon: 'bi-person' },
  { id: 'thresholds', label: 'Thresholds', icon: 'bi-sliders2', admin: true },
  { id: 'simulator', label: 'Simulator', icon: 'bi-play-circle', admin: true },
  { id: 'models', label: 'Model analytics', icon: 'bi-clipboard-data', admin: true },
]

export default function Settings() {
  const { isAdmin } = useAuth()
  const [tab, setTab] = useState('profile')
  return (
    <>
      <PageHeader title="Settings" subtitle={isAdmin ? 'Profile, thresholds, simulator and model analytics' : 'Your profile'} icon="bi-gear" />
      <ul className="nav nav-pills mb-3 gap-1">
        {TABS.filter((t) => !t.admin || isAdmin).map((t) => (
          <li className="nav-item" key={t.id}><button className={`nav-link ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}><i className={`bi ${t.icon} me-1`} />{t.label}</button></li>))}
      </ul>
      {tab === 'profile' && <Profile />}
      {tab === 'thresholds' && isAdmin && <Thresholds />}
      {tab === 'simulator' && isAdmin && <Simulator />}
      {tab === 'models' && isAdmin && <ModelAnalytics />}
    </>
  )
}
