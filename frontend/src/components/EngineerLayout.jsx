import { NavLink, Outlet } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { useLive } from '../hooks/useLive'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import NotificationBell from './NotificationBell'

const TABS = [
  { to: '/', icon: 'bi-house-door', label: 'Home', end: true },
  { to: '/maintenance', icon: 'bi-clipboard-check', label: 'Work orders', badge: 'orders' },
  { to: '/machines', icon: 'bi-cpu', label: 'Machines' },
  { to: '/alerts', icon: 'bi-bell', label: 'Alerts', badge: 'alerts' },
]

function LiveDot({ status }) {
  const map = { live: 'on', idle: 'warn', connecting: 'warn', offline: 'off' }
  return <span className={`px-dot ${map[status]}`} title={`Connection: ${status}`} />
}

/** Distinct, mobile-first shell for the Maintenance Engineer role: bottom tab bar instead of the admin sidebar,
 * scoped to only the machines currently assigned to this engineer. */
export default function EngineerLayout() {
  const { user, logout } = useAuth()
  const live = useLive()
  const orders = useApi(() => api('/maintenance/history', { params: { limit: 200 } }), [live.notifTick], { interval: 30000 })
  const alerts = useApi(() => api('/alerts', { params: { acknowledged: false, limit: 200 } }), [live.alertTick], { interval: 30000 })
  const counts = {
    orders: (orders.data || []).filter((w) => w.status === 'scheduled' || w.status === 'in_progress').length,
    alerts: alerts.data?.length || 0,
  }

  return (
    <div className="px-eng-shell">
      <header className="px-eng-topbar">
        <div className="px-brand-logo sm"><i className="bi bi-activity" /></div>
        <div className="min-w-0">
          <div className="fw-bold small">PredictiveX</div>
          <div className="small text-muted d-flex align-items-center gap-1"><LiveDot status={live.status} />{user?.full_name || user?.username}</div>
        </div>
        <div className="ms-auto d-flex align-items-center gap-2">
          <NotificationBell />
          <button className="btn btn-sm btn-outline-secondary" onClick={logout} aria-label="Sign out"><i className="bi bi-box-arrow-right" /></button>
        </div>
      </header>

      <main className="px-eng-content"><Outlet /></main>

      <nav className="px-eng-tabbar">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `px-eng-tab ${isActive ? 'active' : ''}`}>
            <i className={`bi ${t.icon}`} /><span>{t.label}</span>
            {t.badge && counts[t.badge] > 0 && <b className="px-eng-badge">{counts[t.badge]}</b>}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
