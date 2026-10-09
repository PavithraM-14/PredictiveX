import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, SeverityBadge, Spinner } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useLive } from '../../hooks/useLive'
import { api } from '../../services/api'
import { alertTypeLabel, timeAgo } from '../../services/format'

/** Alerts on the engineer's machines, as readable cards with the recommended action and a one-tap acknowledge. */
export default function EngineerAlerts() {
  const live = useLive()
  const [state, setState] = useState('open')
  const alerts = useApi(() => api('/alerts', { params: { limit: 100, acknowledged: state === 'open' ? false : state === 'acknowledged' ? true : '' } }),
    [state, live.alertTick, live.notifTick], { interval: 30000 })
  const ack = async (a) => { await api(`/alerts/${a.alert_id}/acknowledge`, { method: 'POST' }); alerts.reload() }

  return (
    <>
      <h1 className="px-page-title mb-1">Alerts</h1>
      <div className="px-page-sub mb-3">Raised on the machines you're working on</div>
      <div className="px-seg mb-3" role="tablist">
        {[['open', 'Open'], ['acknowledged', 'Acknowledged'], ['all', 'All']].map(([k, l]) => <button key={k} role="tab" className={state === k ? 'active' : ''} onClick={() => setState(k)}>{l}</button>)}
      </div>
      <ErrorBox error={alerts.error} onRetry={alerts.reload} />
      {alerts.loading && !alerts.data ? <Spinner /> : !alerts.data?.length ? (
        <div className="px-card"><Empty icon="bi-check2-circle">No alerts.</Empty></div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {alerts.data.map((a) => (
            <div key={a.alert_id} className={`px-card px-acard ${a.severity}`}>
              <div className="d-flex align-items-center gap-2 mb-1"><SeverityBadge severity={a.severity} /><strong>{a.machine_name}</strong><span className="ms-auto small text-muted">{timeAgo(a.created_at, live.now)}</span></div>
              <div className="small text-muted">{alertTypeLabel(a.alert_type)}</div>
              <div className="mt-1">{a.message}</div>
              {a.recommendation && <div className="small mt-2 px-wo-notes"><i className="bi bi-lightbulb me-1" />{a.recommendation}</div>}
              <div className="d-flex gap-2 mt-3">
                <Link to={`/alerts/${a.alert_id}`} className="btn btn-outline-primary flex-fill px-wo-btn">Why?</Link>
                {a.acknowledged
                  ? <span className="flex-fill text-center small text-success align-self-center"><i className="bi bi-check-circle-fill me-1" />Acknowledged{a.acknowledged_by_name ? ` by ${a.acknowledged_by_name}` : ''}</span>
                  : <button className="btn btn-primary flex-fill px-wo-btn" onClick={() => ack(a)}>Acknowledge</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
