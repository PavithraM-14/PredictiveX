import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { FactorBars } from '../components/health'
import { Card, Empty, ErrorBox, PageHeader, RiskBadge, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { RISK_LEVELS, fmtNum, fmtRul, fmtTime } from '../services/format'

export default function Predictions() {
  const live = useLive()
  const [f, setF] = useState({ machine_id: '', risk_level: '', only_anomalies: false })
  const [open, setOpen] = useState(null)
  const machines = useApi(() => api('/machines'), [])
  const preds = useApi(() => api('/predictions', { params: { limit: 150, machine_id: f.machine_id, risk_level: f.risk_level, only_anomalies: f.only_anomalies || '' } }),
    [f.machine_id, f.risk_level, f.only_anomalies], { interval: 15000 })
  const names = Object.fromEntries((machines.data || []).map((m) => [m.machine_id, m.machine_name]))
  const chart = useMemo(() => f.machine_id && preds.data ? [...preds.data].reverse().map((p) => ({ t: new Date(p.timestamp).getTime(), risk: +p.risk_score.toFixed(3), rul: p.rul_hours })) : [], [preds.data, f.machine_id])

  return (
    <>
      <PageHeader title="Predictions" subtitle="History of every stored model evaluation: anomaly, RUL and risk" icon="bi-graph-up-arrow" />
      <Card className="mb-3" bodyClass="py-3">
        <div className="row g-2 align-items-center">
          <div className="col-md-4"><select className="form-select form-select-sm" value={f.machine_id} onChange={(e) => setF({ ...f, machine_id: e.target.value })} aria-label="Machine">
            <option value="">All machines</option>{machines.data?.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_name}</option>)}</select></div>
          <div className="col-md-3"><select className="form-select form-select-sm" value={f.risk_level} onChange={(e) => setF({ ...f, risk_level: e.target.value })} aria-label="Risk level">
            <option value="">All risk levels</option>{RISK_LEVELS.map((l) => <option key={l}>{l}</option>)}</select></div>
          <div className="col-md-3 form-check ms-2"><input className="form-check-input" type="checkbox" id="oa" checked={f.only_anomalies} onChange={(e) => setF({ ...f, only_anomalies: e.target.checked })} />
            <label className="form-check-label small" htmlFor="oa">Anomalies only</label></div>
        </div>
      </Card>

      {chart.length > 2 && (
        <Card title={`Risk score over time — ${names[f.machine_id] || ''}`} icon="bi-graph-up" className="mb-3">
          <div style={{ height: 200 }}><ResponsiveContainer>
            <LineChart data={chart} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#f0e7d8" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(t) => fmtTime(t)} minTickGap={60} tickLine={false} axisLine={false} />
              <YAxis domain={[0, 1]} width={36} tickLine={false} axisLine={false} />
              <Tooltip labelFormatter={(t) => fmtTime(t, true)} contentStyle={{ borderRadius: 10, border: '1px solid #eadfce', fontSize: 12 }} />
              <Line type="monotone" dataKey="risk" name="Risk score" stroke="#d9480f" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart></ResponsiveContainer></div>
        </Card>
      )}

      <ErrorBox error={preds.error} onRetry={preds.reload} />
      <Card flush>
        {preds.loading && !preds.data ? <Spinner /> : !preds.data?.length ? <Empty icon="bi-graph-up">No predictions match. They are stored while machines stream data and models are loaded.</Empty> : (
          <div className="table-responsive">
            <table className="table px-table">
              <thead><tr><th>Time</th><th>Machine</th><th>Risk</th><th>Score</th><th>RUL</th><th>Anomaly</th><th>Recommendation</th><th /></tr></thead>
              <tbody>
                {preds.data.map((p) => (
                  <Fragment key={p.prediction_id}>
                    <tr>
                      <td className="small text-nowrap">{fmtTime(p.timestamp, true)}</td>
                      <td><Link to={`/machines/${p.machine_id}`} className="text-decoration-none">{names[p.machine_id] || p.machine_id}</Link></td>
                      <td><RiskBadge level={p.risk_level} /></td><td>{fmtNum(p.risk_score)}</td><td>{fmtRul(p.rul_hours, p.rul_at_cap, 100)}</td>
                      <td><span className={`px-badge ${p.anomaly_severity}`}>{p.anomaly_severity}</span> <span className="small text-muted">{fmtNum(p.anomaly_score)}</span></td>
                      <td className="small" style={{ maxWidth: 360 }}>{p.recommended_action}</td>
                      <td className="text-end">{p.factors.length > 0 && <button className="btn btn-sm btn-outline-secondary" onClick={() => setOpen(open === p.prediction_id ? null : p.prediction_id)}>
                        <i className={`bi ${open === p.prediction_id ? 'bi-chevron-up' : 'bi-chevron-down'}`} /> Why</button>}</td>
                    </tr>
                    {open === p.prediction_id && <tr><td colSpan={8} style={{ background: '#fffaf3' }}><div className="p-2"><FactorBars factors={p.factors} /></div></td></tr>}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
