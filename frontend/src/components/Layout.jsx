import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { fmtTime } from '../services/format'
import { useApi } from '../hooks/useApi'
import { Toasts } from './ui'

const NAV = [
  { to: '/', icon: 'bi-speedometer2', label: 'Dashboard', end: true },
  { to: '/machines', icon: 'bi-cpu', label: 'Machines' },
  { to: '/sensors', icon: 'bi-broadcast', label: 'Sensors' },
  { to: '/alerts', icon: 'bi-bell', label: 'Alerts', badge: true },
  { to: '/predictions', icon: 'bi-graph-up-arrow', label: 'Predictions' },
  { to: '/maintenance', icon: 'bi-tools', label: 'Maintenance' },
  { to: '/reports', icon: 'bi-file-earmark-bar-graph', label: 'Reports' },
  { to: '/users', icon: 'bi-people', label: 'Users', admin: true },
  { to: '/settings', icon: 'bi-gear', label: 'Settings' },
]

function LiveIndicator({ status }) {
  const map = {
    live: ['px-live', 'LIVE', 'on'],
    idle: ['px-live wait', 'NO DATA', 'warn'],
    connecting: ['px-live wait', 'CONNECTING', 'warn'],
    offline: ['px-live off', 'DISCONNECTED', 'off'],
  }
  const [cls, label, dot] = map[status]
  return <span className={cls} title="WebSocket connection to the PredictiveX backend"><span className={`px-dot ${dot}`} />{label}</span>
}

export default function Layout() {
  const { user, logout, isAdmin } = useAuth()
  const live = useLive()
  const nav = useNavigate()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const openAlerts = useApi(() => api('/alerts', { params: { acknowledged: false, limit: 200 } }), [live.alertTick], { interval: 30000 })

  useEffect(() => setOpen(false), [loc.pathname])

  return (
    <div className="px-shell">
      <aside className={`px-sidebar ${open ? 'open' : ''}`}>
        <div className="px-brand">
          <div className="px-brand-logo"><i className="bi bi-activity" /></div>
          <div><div className="px-brand-name">PredictiveX</div><div className="px-brand-sub">AI-Driven Predictive Maintenance</div></div>
        </div>
        <nav className="px-nav">
          {NAV.filter((n) => !n.admin || isAdmin).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              <i className={`bi ${n.icon}`} />{n.label}
              {n.badge && openAlerts.data?.length > 0 && <span className="badge rounded-pill text-bg-danger">{openAlerts.data.length}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="px-sidebar-foot">
          <div className="fw-semibold text-body">{user?.full_name || user?.username}</div>
          <div className="mb-2">{user?.role === 'admin' ? 'System Administrator' : 'Maintenance Engineer'}</div>
          <button className="btn btn-sm btn-outline-secondary w-100" onClick={logout}><i className="bi bi-box-arrow-right me-1" />Sign out</button>
        </div>
      </aside>

      <div className="px-main">
        <header className="px-topbar">
          <button className="btn btn-light d-lg-none" aria-label="Menu" onClick={() => setOpen((o) => !o)}><i className="bi bi-list" /></button>
          <LiveIndicator status={live.status} />
          <span className="small text-muted d-none d-sm-inline">
            <i className="bi bi-clock me-1" />Last updated {live.lastUpdate ? fmtTime(live.lastUpdate) : '—'}
          </span>
          <div className="ms-auto d-flex align-items-center gap-3">
            <button className="btn btn-sm btn-outline-secondary position-relative" onClick={() => nav('/alerts')} aria-label="Alerts">
              <i className="bi bi-bell" />
              {openAlerts.data?.length > 0 && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill text-bg-danger">{openAlerts.data.length}</span>}
            </button>
            <span className="small text-muted d-none d-md-inline"><i className="bi bi-person-circle me-1" />{user?.username}</span>
          </div>
        </header>
        <main className="px-content"><Outlet /></main>
      </div>
      <Toasts toasts={live.toasts} onDismiss={live.dismissToast} onOpen={(a) => nav(`/alerts/${a.alert_id}`)} />
    </div>
  )
}
