import { Link } from 'react-router-dom'
import { connState } from '../hooks/useMachineData'
import { fmtNum, fmtRul, timeAgo } from '../services/format'
import { Bar, RiskBadge } from './ui'

/** Machine health table used on the dashboard. `horizon` = RUL healthy horizon in hours. */
export function HealthTable({ machines, now, horizon, emptyHint = 'No machines yet. An administrator can add machines under Machines.' }) {
  if (!machines.length) return <div className="px-empty"><i className="bi bi-cpu" />{emptyHint}</div>
  return (
    <div className="table-responsive">
      <table className="table px-table">
        <thead>
          <tr><th>Machine</th><th>Status</th><th>Risk</th><th style={{ minWidth: 150 }}>RUL</th><th>Last reading</th><th className="text-end">Action</th></tr>
        </thead>
        <tbody>
          {machines.map((m) => (
            <tr key={m.machine_id}>
              <td>
                <Link to={`/machines/${m.machine_id}`} className="fw-semibold text-decoration-none">{m.machine_name}</Link>
                <div className="small text-muted">{m.machine_type}</div>
              </td>
              <td>
                <span className="d-inline-flex align-items-center gap-2">
                  <span className={`px-dot ${connState(m).cls}`} />{connState(m).label}
                </span>
                {m.status !== 'active' && <div className="small text-muted text-capitalize">{m.status}</div>}
              </td>
              <td>
                <RiskBadge level={m.risk_level} />
                {m.risk_score != null && <span className="ms-2 small text-muted">{fmtNum(m.risk_score)}</span>}
              </td>
              <td>
                {m.rul_hours != null ? (
                  <>
                    <div className="fw-semibold">{fmtRul(m.rul_hours, m.rul_at_cap, horizon)}</div>
                    <Bar value={m.rul_hours} max={horizon || 100} level={m.risk_level} />
                  </>
                ) : <span className="text-muted small">warming up…</span>}
              </td>
              <td className="text-muted small">{timeAgo(m.lastTs, now)}</td>
              <td className="text-end text-nowrap">
                <Link to={`/machines/${m.machine_id}`} className="btn btn-sm btn-outline-secondary me-1">Details</Link>
                <Link to={`/machines/${m.machine_id}/explanation`} className="btn btn-sm btn-outline-primary">Explain</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Horizontal SHAP contribution bars (values come from the backend explanation). */
export function FactorBars({ factors }) {
  if (!factors?.length) return <div className="text-muted small">No contributing factors: the machine is behaving normally, so nothing needs explaining.</div>
  return (
    <div className="d-flex flex-column gap-3">
      {factors.map((f) => (
        <div key={f.sensor_type}>
          <div className="d-flex justify-content-between align-items-baseline mb-1">
            <span className="fw-semibold">{f.description}</span>
            <span className="fw-bold px-mono">{fmtNum(f.contribution)}</span>
          </div>
          <div className="px-factor-bar"><span style={{ width: `${Math.max(3, f.contribution * 100)}%` }} /></div>
          <div className="small text-muted mt-1">
            {f.sensor_type} · feature <span className="px-mono">{f.feature_name}</span> · SHAP {fmtNum(f.shap_value, 3)}
            {f.z_score != null && <> · deviation {fmtNum(f.z_score, 2)}× range</>}
          </div>
        </div>
      ))}
    </div>
  )
}
