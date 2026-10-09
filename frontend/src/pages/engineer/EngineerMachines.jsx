import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, Empty, ErrorBox, RiskBadge, Spinner } from '../../components/ui'
import { mergeMachine } from '../../hooks/useMachineData'
import { useApi } from '../../hooks/useApi'
import { useLive } from '../../hooks/useLive'
import { api } from '../../services/api'
import { fmtRul, timeAgo } from '../../services/format'

/** Machines the engineer currently has an open work order on. */
export default function EngineerMachines() {
  const live = useLive()
  const list = useApi(() => api('/machines'), [live.notifTick], { interval: 30000 })
  const rows = useMemo(() => (list.data || []).map((m) => mergeMachine(m, live)), [list.data, live.predictions, live.latest, live.now])

  return (
    <>
      <h1 className="px-page-title mb-1">My machines</h1>
      <div className="px-page-sub mb-3">Machines you have an open work order on</div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Spinner /> : !rows.length ? (
        <div className="px-card"><Empty icon="bi-cpu">No machines right now. They appear here when a work order is assigned to you.</Empty></div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {rows.map((m) => (
            <Link key={m.machine_id} to={`/machines/${m.machine_id}`} className="px-card px-mcard text-decoration-none text-body">
              <div className="d-flex align-items-center gap-2">
                <span className={`px-dot ${m.online ? 'on' : 'off'}`} /><strong className="fs-6">{m.machine_name}</strong>
                <span className="ms-auto"><RiskBadge level={m.risk_level} /></span>
              </div>
              <div className="small text-muted">{m.machine_type}{m.location ? ` · ${m.location}` : ''}</div>
              {m.rul_hours != null && (
                <div className="mt-2"><div className="d-flex justify-content-between small"><span className="text-muted">Remaining life</span><strong>{fmtRul(m.rul_hours, m.rul_at_cap, 100)}</strong></div>
                  <Bar value={m.rul_hours} max={100} level={m.risk_level} /></div>
              )}
              <div className="small text-muted mt-2 d-flex gap-3">
                <span><i className="bi bi-bell me-1" />{m.open_alerts} open alert{m.open_alerts === 1 ? '' : 's'}</span>
                <span className="text-capitalize"><i className="bi bi-activity me-1" />{m.status}</span>
                <span className="ms-auto">{timeAgo(m.lastTs, live.now)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
