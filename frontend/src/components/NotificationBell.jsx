import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { timeAgo } from '../services/format'
import { Empty } from './ui'

/** Bell + dropdown panel for personal notifications (e.g. "a machine was assigned to you"). */
export default function NotificationBell() {
  const live = useLive()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const list = useApi(() => api('/notifications', { params: { limit: 30 } }), [live.notifTick], { interval: 30000 })
  const unread = list.data?.filter((n) => !n.is_read).length || 0

  const toggle = async () => {
    setOpen((o) => !o)
    if (!open && unread > 0) {
      try { await api('/notifications/read-all', { method: 'POST' }); list.reload() } catch { /* ignore */ }
    }
  }

  const openItem = (n) => {
    setOpen(false)
    if (n.type === 'work_order') nav('/maintenance')
    else if (n.machine_id) nav(`/machines/${n.machine_id}`)
  }

  return (
    <div className="px-notif">
      <button className="btn btn-sm btn-outline-secondary position-relative" onClick={toggle} aria-label="Notifications">
        <i className="bi bi-bell" />
        {unread > 0 && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill text-bg-danger">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="px-notif-backdrop" onClick={() => setOpen(false)} />
          <div className="px-notif-panel">
            <div className="px-notif-panel-h">Notifications</div>
            {!list.data?.length ? <Empty icon="bi-bell-slash">Nothing yet.</Empty> : (
              <ul className="list-group list-group-flush">
                {list.data.map((n) => (
                  <li key={n.notification_id} className={`list-group-item px-clickable ${n.is_read ? '' : 'px-notif-unread'}`} onClick={() => openItem(n)}>
                    <div className="small">{n.message}</div>
                    <div className="small text-muted">{timeAgo(n.created_at, live.now)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
