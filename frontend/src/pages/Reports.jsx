import { useMemo, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, Empty, ErrorBox, PageHeader, RiskBadge, SeverityBadge, Spinner, Stat } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { api, downloadCsv } from '../services/api'
import { ALERT_TYPES, RISK_LEVELS, alertTypeLabel, fmtTime } from '../services/format'

const COLORS = ['#d9480f', '#1971c2', '#2b8a3e', '#6741d9', '#f08c00', '#0c8599']
const isoLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

const ROI_KEY = 'px_roi_assumptions'
const ROI_DEFAULTS = { downtime_cost_per_hour: 1000, downtime_hours_per_failure: 8, reactive_repair_cost: 5000, planned_repair_cost: 1500,
  failure_share: 0.5, monitoring_cost: 0, baseline_downtime_hours_per_year: 0 }
const ROI_FIELDS = [
  ['downtime_cost_per_hour', 'Cost of downtime per hour'], ['downtime_hours_per_failure', 'Downtime per unplanned failure (h)'],
  ['reactive_repair_cost', 'Repair cost after a failure'], ['planned_repair_cost', 'Planned repair cost'],
  ['failure_share', 'Share of flagged cases that would have failed (0-1)'], ['monitoring_cost', 'Monitoring cost for the period'],
  ['baseline_downtime_hours_per_year', 'Unplanned downtime per year (h), optional'],
]
const loadRoi = () => { try { return { ...ROI_DEFAULTS, ...JSON.parse(localStorage.getItem(ROI_KEY) || '{}') } } catch { return ROI_DEFAULTS } }
const money = (v) => (v == null ? '—' : Math.round(v).toLocaleString())
const hrs = (v) => (v == null ? '—' : `${v.toFixed(1)} h`)

/** Downtime / cost view. "Measured" figures come from stored data; the money estimate comes from the assumptions the user sets. */
function RoiPanel({ query }) {
  const [a, setA] = useState(loadRoi)
  const [applied, setApplied] = useState(a)
  const roi = useApi(() => api('/reports/roi', { params: { ...query, ...applied } }), [query, applied])
  const set = (k) => (e) => setA((x) => ({ ...x, [k]: e.target.value === '' ? '' : Number(e.target.value) }))
  const apply = () => {
    const clean = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v === '' ? 0 : v]))
    try { localStorage.setItem(ROI_KEY, JSON.stringify(clean)) } catch { /* private mode */ }
    setApplied(clean)
  }
  const m = roi.data?.measured, e = roi.data?.estimate

  return (
    <Card title="Downtime & cost impact" icon="bi-cash-coin" className="mb-3">
      <ErrorBox error={roi.error} onRetry={roi.reload} />
      <div className="alert alert-warning py-2 small"><i className="bi bi-info-circle me-1" />
        The money figures are an <strong>estimate from the assumptions below</strong>, not a measured saving. Enter your plant's own numbers.
      </div>
      <div className="row g-2 mb-3">
        {ROI_FIELDS.map(([k, label]) => (
          <div className="col-6 col-lg-3" key={k}><label className="form-label small mb-1">{label}</label>
            <input type="number" min="0" step="any" className="form-control form-control-sm" value={a[k]} onChange={set(k)} /></div>
        ))}
        <div className="col-6 col-lg-3 d-flex align-items-end"><button className="btn btn-primary btn-sm w-100" onClick={apply}>Recalculate</button></div>
      </div>
      {m && e && (
        <div className="row g-3">
          <div className="col-lg-6">
            <div className="small text-uppercase text-muted fw-semibold mb-1">Measured from stored data</div>
            <dl className="row small mb-0">
              <dt className="col-8 fw-normal text-muted">Alerts raised / acknowledged</dt><dd className="col-4 text-end fw-semibold">{m.alerts} / {m.alerts_acknowledged}</dd>
              <dt className="col-8 fw-normal text-muted">Mean time to acknowledge</dt><dd className="col-4 text-end fw-semibold">{hrs(m.mean_hours_to_acknowledge)}</dd>
              <dt className="col-8 fw-normal text-muted">Maintenance completed</dt><dd className="col-4 text-end fw-semibold">{m.maintenance_completed}</dd>
              <dt className="col-8 fw-normal text-muted">Early interventions (high/critical flag)</dt><dd className="col-4 text-end fw-semibold">{m.early_interventions}</dd>
              <dt className="col-8 fw-normal text-muted">Mean warning lead time</dt><dd className="col-4 text-end fw-semibold">{hrs(m.mean_warning_lead_time_hours)}</dd>
              <dt className="col-8 fw-normal text-muted">Mean predicted RUL when flagged</dt><dd className="col-4 text-end fw-semibold">{hrs(m.mean_predicted_rul_at_flag_hours)}</dd>
            </dl>
          </div>
          <div className="col-lg-6">
            <div className="small text-uppercase text-muted fw-semibold mb-1">Estimate (from your assumptions)</div>
            <dl className="row small mb-0">
              <dt className="col-8 fw-normal text-muted">Unplanned failures avoided</dt><dd className="col-4 text-end fw-semibold">{e.avoided_unplanned_failures.toFixed(1)}</dd>
              <dt className="col-8 fw-normal text-muted">Downtime avoided</dt><dd className="col-4 text-end fw-semibold">{hrs(e.avoided_downtime_hours)}</dd>
              <dt className="col-8 fw-normal text-muted">Downtime cost avoided</dt><dd className="col-4 text-end fw-semibold">{money(e.downtime_cost_avoided)}</dd>
              <dt className="col-8 fw-normal text-muted">Repair cost avoided</dt><dd className="col-4 text-end fw-semibold">{money(e.repair_cost_avoided)}</dd>
              <dt className="col-8 fw-normal text-muted">Net benefit</dt><dd className="col-4 text-end fw-bold">{money(e.net_benefit)}</dd>
              <dt className="col-8 fw-normal text-muted">ROI</dt><dd className="col-4 text-end fw-semibold">{e.roi_pct == null ? 'set a monitoring cost' : `${Math.round(e.roi_pct)} %`}</dd>
            </dl>
            {e.downtime_reduction_scenarios.length > 0 && (
              <div className="small mt-2"><span className="text-muted">If unplanned downtime fell by: </span>
                {e.downtime_reduction_scenarios.map((s) => <span key={s.reduction_pct} className="me-3"><strong>{s.reduction_pct}%</strong> ≈ {money(s.value)}</span>)}
                <div className="text-muted">What-if only: this is not a result of this system.</div></div>
            )}
          </div>
          <div className="col-12 small text-muted">{roi.data.disclaimer}</div>
        </div>
      )}
    </Card>
  )
}

export default function Reports() {
  const [f, setF] = useState({ machine_id: '', risk_level: '', alert_type: '', date_from: isoLocal(new Date(Date.now() - 24 * 3600 * 1000)), date_to: isoLocal(new Date()) })
  const [applied, setApplied] = useState(f)
  const machines = useApi(() => api('/machines'), [])
  const q = (x) => ({ machine_id: x.machine_id, risk_level: x.risk_level, alert_type: x.alert_type,
    date_from: x.date_from ? new Date(x.date_from).toISOString() : '', date_to: x.date_to ? new Date(x.date_to).toISOString() : '' })
  const rep = useApi(() => api('/reports', { params: q(applied) }), [applied])
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const s = rep.data?.summary

  const { rows, keys } = useMemo(() => {
    if (!rep.data) return { rows: [], keys: [] }
    const series = rep.data.trend.series, names = rep.data.trend.machine_names
    const byBucket = {}
    Object.entries(series).forEach(([mid, pts]) => pts.forEach((p) => { (byBucket[p.bucket] ||= { t: new Date(p.bucket).getTime() })[names[mid]] = +p.avg_risk_score.toFixed(3) }))
    return { rows: Object.values(byBucket).sort((a, b) => a.t - b.t), keys: Object.values(names) }
  }, [rep.data])

  const roiQuery = useMemo(() => { const x = q(applied); return { machine_id: x.machine_id, date_from: x.date_from, date_to: x.date_to } }, [applied])
  const exportCsv = (kind) => downloadCsv('/reports/export', { ...q(applied), kind }, `predictivex_${kind}.csv`)

  return (
    <>
      <PageHeader title="Reports" subtitle="Computed from stored predictions, alerts and maintenance records" icon="bi-file-earmark-bar-graph">
        {['alerts', 'predictions', 'maintenance'].map((k) => <button key={k} className="btn btn-outline-secondary btn-sm" onClick={() => exportCsv(k)}><i className="bi bi-download me-1" />CSV · {k}</button>)}
      </PageHeader>

      <Card className="mb-3" bodyClass="py-3">
        <div className="row g-2 align-items-end">
          <div className="col-md-3"><label className="form-label small mb-1">Machine</label><select className="form-select form-select-sm" value={f.machine_id} onChange={set('machine_id')}>
            <option value="">All machines</option>{machines.data?.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}</select></div>
          <div className="col-md-2"><label className="form-label small mb-1">From</label><input type="datetime-local" className="form-control form-control-sm" value={f.date_from} onChange={set('date_from')} /></div>
          <div className="col-md-2"><label className="form-label small mb-1">To</label><input type="datetime-local" className="form-control form-control-sm" value={f.date_to} onChange={set('date_to')} /></div>
          <div className="col-md-2"><label className="form-label small mb-1">Risk level</label><select className="form-select form-select-sm" value={f.risk_level} onChange={set('risk_level')}>
            <option value="">Any</option>{RISK_LEVELS.map((l) => <option key={l}>{l}</option>)}</select></div>
          <div className="col-md-2"><label className="form-label small mb-1">Alert type</label><select className="form-select form-select-sm" value={f.alert_type} onChange={set('alert_type')}>
            <option value="">Any</option>{ALERT_TYPES.map((t) => <option key={t} value={t}>{alertTypeLabel(t)}</option>)}</select></div>
          <div className="col-md-1"><button className="btn btn-primary btn-sm w-100" onClick={() => setApplied(f)}>Apply</button></div>
        </div>
      </Card>

      <ErrorBox error={rep.error} onRetry={rep.reload} />
      <RoiPanel query={roiQuery} />
      {rep.loading && !rep.data ? <Spinner /> : s && (
        <>
          <div className="row g-3 mb-3">
            <div className="col-6 col-xl-3"><Stat icon="bi-shield-exclamation" label="Anomalies" value={s.anomalies} hint={`of ${s.evaluations} stored evaluations`} /></div>
            <div className="col-6 col-xl-3"><Stat icon="bi-bell" label="Alerts" value={s.alerts} hint={`${s.alerts_acknowledged} acknowledged`} tone="#d9480f" /></div>
            <div className="col-6 col-xl-3"><Stat icon="bi-hourglass-split" label="Average RUL" value={s.average_rul_hours != null ? Math.round(s.average_rul_hours) : '—'} unit={s.average_rul_hours != null ? 'h' : ''}
              hint={s.average_rul_uncapped_hours != null ? `${Math.round(s.average_rul_uncapped_hours)} h while degrading` : 'no degradation in range'} /></div>
            <div className="col-6 col-xl-3"><Stat icon="bi-tools" label="Maintenance actions" value={s.maintenance_actions} hint={`${s.maintenance_completed} completed`} tone="#2b8a3e" /></div>
          </div>

          <div className="row g-3 mb-3">
            <div className="col-xl-8">
              <Card title={`Machine health trend (average risk score per ${rep.data.trend.bucket_hours === 1 ? 'hour' : 'day'})`} icon="bi-graph-up">
                {rows.length < 2 ? <Empty icon="bi-graph-up">Not enough data in this range.</Empty> : (
                  <div style={{ height: 260 }}><ResponsiveContainer>
                    <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#f0e7d8" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(t) => fmtTime(t)} minTickGap={60} tickLine={false} axisLine={false} />
                      <YAxis domain={[0, 1]} width={36} tickLine={false} axisLine={false} />
                      <Tooltip labelFormatter={(t) => fmtTime(t, true)} contentStyle={{ borderRadius: 10, border: '1px solid #eadfce', fontSize: 12 }} /><Legend />
                      {keys.map((k, i) => <Line key={k} type="monotone" dataKey={k} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />)}
                    </LineChart></ResponsiveContainer></div>
                )}
              </Card>
            </div>
            <div className="col-xl-4">
              <Card title="Breakdown" icon="bi-pie-chart" className="h-100">
                <div className="small text-uppercase text-muted fw-semibold mb-1">Evaluations by risk level</div>
                <div className="d-flex flex-wrap gap-2 mb-3">{RISK_LEVELS.map((l) => <span key={l} className="d-inline-flex align-items-center gap-1"><RiskBadge level={l} /> <strong>{s.evaluations_by_risk_level[l] || 0}</strong></span>)}</div>
                <div className="small text-uppercase text-muted fw-semibold mb-1">Alerts by type</div>
                {Object.keys(s.alerts_by_type).length ? Object.entries(s.alerts_by_type).map(([t, n]) => <div key={t} className="d-flex justify-content-between small"><span>{alertTypeLabel(t)}</span><strong>{n}</strong></div>) : <div className="small text-muted">none</div>}
              </Card>
            </div>
          </div>

          <div className="row g-3">
            <div className="col-xl-7"><Card title="Alerts" icon="bi-bell" flush>
              {rep.data.alerts.length ? <div className="table-responsive" style={{ maxHeight: 360 }}><table className="table px-table"><thead><tr><th>Time</th><th>Machine</th><th>Severity</th><th>Message</th></tr></thead>
                <tbody>{rep.data.alerts.map((a) => <tr key={a.alert_id}><td className="small text-nowrap">{fmtTime(a.created_at, true)}</td><td>{a.machine}</td><td><SeverityBadge severity={a.severity} /></td><td className="small">{a.message}</td></tr>)}</tbody></table></div>
                : <Empty icon="bi-bell">No alerts in range</Empty>}</Card></div>
            <div className="col-xl-5"><Card title="Maintenance history" icon="bi-tools" flush>
              {rep.data.maintenance.length ? <div className="table-responsive" style={{ maxHeight: 360 }}><table className="table px-table"><thead><tr><th>Machine</th><th>Action</th><th>Status</th><th>Created</th></tr></thead>
                <tbody>{rep.data.maintenance.map((m) => <tr key={m.log_id}><td>{m.machine}</td><td className="text-capitalize">{m.action_type}<div className="small text-muted">{m.description}</div></td><td className="text-capitalize small">{m.status.replace('_', ' ')}</td><td className="small">{fmtTime(m.created_at, true)}</td></tr>)}</tbody></table></div>
                : <Empty icon="bi-tools">No maintenance in range</Empty>}</Card></div>
          </div>
        </>
      )}
    </>
  )
}
