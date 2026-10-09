import { useMemo, useState } from 'react'
import { ACTIVE, WorkOrderCard, byUrgency } from '../../components/workorders'
import { Empty, ErrorBox, Spinner } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useLive } from '../../hooks/useLive'
import { api } from '../../services/api'

const TABS = [['active', 'Active'], ['done', 'Completed'], ['all', 'All']]

/** The engineer's work orders: start work, complete it with notes, and look back at finished jobs. */
export default function EngineerWorkOrders() {
  const live = useLive()
  const [tab, setTab] = useState('active')
  const orders = useApi(() => api('/maintenance/history', { params: { limit: 300 } }), [live.notifTick], { interval: 30000 })
  const all = orders.data || []
  const shown = useMemo(() => {
    const list = tab === 'active' ? all.filter((w) => ACTIVE.includes(w.status)) : tab === 'done' ? all.filter((w) => !ACTIVE.includes(w.status)) : all
    return [...list].sort(tab === 'active' ? byUrgency : (a, b) => b.log_id - a.log_id)
  }, [all, tab])
  const count = (t) => (t === 'active' ? all.filter((w) => ACTIVE.includes(w.status)).length : t === 'done' ? all.filter((w) => !ACTIVE.includes(w.status)).length : all.length)

  return (
    <>
      <h1 className="px-page-title mb-1">Work orders</h1>
      <div className="px-page-sub mb-3">Jobs assigned to you</div>
      <div className="px-seg mb-3" role="tablist">
        {TABS.map(([k, label]) => <button key={k} role="tab" className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}<span>{count(k)}</span></button>)}
      </div>
      <ErrorBox error={orders.error} onRetry={orders.reload} />
      {orders.loading && !orders.data ? <Spinner /> : !shown.length ? (
        <div className="px-card"><Empty icon="bi-clipboard-check">{tab === 'active' ? 'No active work orders.' : 'Nothing here yet.'}</Empty></div>
      ) : (
        <div className="d-flex flex-column gap-3">{shown.map((w) => <WorkOrderCard key={w.log_id} wo={w} now={live.now} onChanged={orders.reload} />)}</div>
      )}
    </>
  )
}
