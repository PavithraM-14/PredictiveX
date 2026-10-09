import { useMemo, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, Empty, ErrorBox, PageHeader, RiskBadge, SeverityBadge, Spinner, Stat } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { api, downloadCsv } from '../services/api'
import { ALERT_TYPES, RISK_LEVELS, alertTypeLabel, fmtTime } from '../services/format'

const COLORS = ['#d9480f', '#1971c2', '#2b8a3e', '#6741d9', '#f08c00', '#0c8599']
const isoLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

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
