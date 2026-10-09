import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FactorBars } from '../components/health'
import WorkOrderModal from '../components/WorkOrderModal'
import { Card, Empty, ErrorBox, PageHeader, RiskBadge, SeverityBadge, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { fmtNum, fmtRul, fmtTime } from '../services/format'
import { normalizePrediction } from '../services/normalize'

/**
 * Alert & explanation page. Two entry points:
 *   /alerts/:alertId            -> the state that triggered that alert (stored prediction + SHAP factors)
 *   /machines/:id/explanation   -> the machine's CURRENT state, updating live over the WebSocket
 * Every number comes from the backend / model (SHAP), nothing is hardcoded.
 */
export default function Explanation() {
  const { alertId, id } = useParams()
  const live = useLive()
  const { isAdmin } = useAuth()
  const nav = useNavigate()
  const machines = useApi(() => api('/machines'), [])
  const data = useApi(
    () => (alertId ? api(`/alerts/${alertId}/explanation`) : api(`/machines/${id}/explanation`)),
    [alertId, id, live.alertTick],
  )
  const [schedule, setSchedule] = useState(false)
  const [busy, setBusy] = useState(false)

  const machineId = data.data?.machine?.machine_id
  const stored = data.data?.prediction
  const livePred = machineId ? live.predictions[machineId] : null
  const isLive = !alertId
  const pred = useMemo(() => normalizePrediction(isLive && livePred ? livePred : stored), [isLive, livePred, stored])
  const alert = data.data?.alert

  const ack = async () => {
    setBusy(true)
    try { await api(`/alerts/${alert.alert_id}/acknowledge`, { method: 'POST' }); data.reload() } finally { setBusy(false) }
  }

  if (data.loading && !data.data) return <Spinner />
  if (data.error?.status === 404) return (
    <>
      <PageHeader title="Explanation" icon="bi-lightbulb" />
      <Card><Empty icon="bi-hourglass">{data.error.message}. Explanations appear once the machine has sent enough sensor data.</Empty></Card>
    </>
  )
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />
  if (!pred) return (
    <>
      <PageHeader title="Explanation" icon="bi-lightbulb" />
      <Card><Empty icon="bi-lightbulb">This alert has no stored model explanation.</Empty></Card>
    </>
  )

  const horizon = 100
  const level = pred.risk_level

  return (
    <>
      <PageHeader title={alertId ? `Alert #${alertId} explanation` : 'Live explanation'} icon="bi-lightbulb"
        subtitle={alertId ? 'The model state that triggered this alert' : 'Why the model currently rates this machine as it does · updates live'}>
        <Link to={`/machines/${machineId}`} className="btn btn-outline-secondary btn-sm"><i className="bi bi-cpu me-1" />Machine details</Link>
        {alertId && <Link to={`/machines/${machineId}/explanation`} className="btn btn-outline-primary btn-sm"><i className="bi bi-broadcast me-1" />Current live state</Link>}
      </PageHeader>

      <div className="row g-3">
        <div className="col-lg-8">
          <div className={`px-card px-risk-hero ${level}`}>
            <div className="px-card-b">
              <div className="d-flex flex-wrap justify-content-between align-items-start gap-3">
                <div>
                  <div className="d-flex align-items-center gap-2 mb-2">
                    <RiskBadge level={level} className="fs-6 px-3 py-2" />
                    <span className="text-muted small">risk score <strong className="text-body">{fmtNum(pred.risk_score)}</strong></span>
                  </div>
                  <div className="text-muted small text-uppercase fw-semibold" style={{ letterSpacing: '.05em' }}>Asset</div>
                  <div className="h3 fw-bold m-0">{data.data.machine.machine_name}</div>
                  <div className="text-muted small">{data.data.machine.machine_type} · evaluated {fmtTime(pred.timestamp, true)}</div>
                </div>
                <div className="text-md-end">
                  <div className="text-muted small text-uppercase fw-semibold" style={{ letterSpacing: '.05em' }}>Predicted RUL</div>
                  <div className="px-rul-big">{fmtRul(pred.rul_hours, pred.rul_at_cap, horizon)}</div>
                  {pred.rul_low != null && !pred.rul_at_cap && (
                    <div className="small text-muted">likely between {Math.round(pred.rul_low)}–{Math.round(pred.rul_high)} h · confidence {fmtNum(pred.rul_confidence)}</div>
                  )}
                </div>
              </div>

              <hr />
              <div className="text-uppercase fw-bold small mb-3" style={{ letterSpacing: '.06em' }}>Main contributing factors <span className="text-muted fw-normal text-lowercase">(SHAP on the anomaly model)</span></div>
              <FactorBars factors={pred.factors} />

              <div className="mt-4 p-3 rounded-3" style={{ background: 'var(--px-accent-soft)', border: '1px solid #ffd7b5' }}>
                <div className="fw-bold small text-uppercase mb-1" style={{ letterSpacing: '.06em', color: 'var(--px-accent-dark)' }}><i className="bi bi-tools me-1" />Recommended action</div>
                <div>{pred.recommended_action || 'Normal monitoring.'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-4 d-flex flex-column gap-3">
          {alert && (
            <Card title="Alert" icon="bi-bell">
              <div className="d-flex align-items-center gap-2 mb-2"><SeverityBadge severity={alert.severity} /><span className="small text-muted">{alert.alert_type.replace(/_/g, ' ')}</span></div>
              <div className="mb-2">{alert.message}</div>
              <div className="small text-muted mb-3">Raised {fmtTime(alert.created_at, true)}</div>
              {alert.acknowledged ? (
                <div className="small"><i className="bi bi-check-circle-fill text-success me-1" />Acknowledged by <strong>{alert.acknowledged_by_name || 'user'}</strong> at {fmtTime(alert.acknowledged_at, true)}</div>
              ) : (
                <button className="btn btn-primary w-100" onClick={ack} disabled={busy}><i className="bi bi-check2-circle me-1" />Acknowledge alert</button>
              )}
            </Card>
          )}
          {isAdmin ? (
            <Card title="Next step" icon="bi-calendar-check">
              <p className="small text-muted">Create a work order for the recommended maintenance and assign an engineer. It is stored with this prediction and appears in reports.</p>
              <button className="btn btn-outline-primary w-100" onClick={() => setSchedule(true)}><i className="bi bi-clipboard-plus me-1" />Create work order</button>
            </Card>
          ) : (
            <Card title="Your work" icon="bi-clipboard-check">
              <p className="small text-muted mb-2">Start and complete the work order for this machine from your Work orders tab.</p>
              <Link to="/maintenance" className="btn btn-outline-primary w-100"><i className="bi bi-clipboard-check me-1" />Open my work orders</Link>
            </Card>
          )}
          <Card title="Model signals" icon="bi-cpu">
            <dl className="row small mb-0">
              <dt className="col-7 fw-normal text-muted">Anomaly score</dt><dd className="col-5 text-end fw-semibold">{fmtNum(pred.anomaly_score)}</dd>
              <dt className="col-7 fw-normal text-muted">Anomaly severity</dt><dd className="col-5 text-end"><span className={`px-badge ${pred.anomaly_severity}`}>{pred.anomaly_severity}</span></dd>
              {Object.entries(pred.values || {}).map(([k, v]) => (
                <div key={k} className="d-contents">
                  <dt className="col-7 fw-normal text-muted text-capitalize">{k}</dt><dd className="col-5 text-end px-mono">{fmtNum(v, 2)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>

      {isAdmin && schedule && machines.data && (
        <WorkOrderModal machines={machines.data} machineId={machineId} alert={alert && !alert.acknowledged ? alert : alert}
          suggestion={{ text: pred.recommended_action, type: level === 'CRITICAL' ? 'repair' : 'inspection' }}
          onClose={() => setSchedule(false)} onSaved={() => { data.reload(); nav('/maintenance') }} />
      )}
    </>
  )
}
