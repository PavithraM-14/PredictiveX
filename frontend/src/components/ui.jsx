import { useEffect, useRef } from 'react'

export function RiskBadge({ level, className = '' }) {
  if (!level) return <span className={`px-badge none ${className}`}>NO DATA</span>
  return <span className={`px-badge ${level} ${className}`}>{level}</span>
}

export function SeverityBadge({ severity }) {
  return <span className={`px-badge ${severity}`}>{severity}</span>
}

export function PageHeader({ title, subtitle, children, icon }) {
  return (
    <div className="d-flex flex-wrap align-items-end justify-content-between gap-3 mb-4">
      <div>
        <h1 className="px-page-title">{icon && <i className={`bi ${icon} me-2 text-accent`} />}{title}</h1>
        {subtitle && <div className="px-page-sub mt-1">{subtitle}</div>}
      </div>
      <div className="d-flex flex-wrap gap-2 align-items-center">{children}</div>
    </div>
  )
}

export function Card({ title, icon, actions, children, className = '', bodyClass = '', flush = false }) {
  return (
    <div className={`px-card ${className}`}>
      {(title || actions) && (
        <div className="px-card-h">
          {icon && <i className={`bi ${icon} text-accent`} />}<span>{title}</span>
          <div className="ms-auto d-flex gap-2 align-items-center">{actions}</div>
        </div>
      )}
      <div className={flush ? bodyClass : `px-card-b ${bodyClass}`}>{children}</div>
    </div>
  )
}

export function Stat({ icon, label, value, unit, hint, tone }) {
  return (
    <div className="px-card px-stat h-100">
      <div className="px-stat-icon" style={tone ? { background: `${tone}22`, color: tone } : undefined}><i className={`bi ${icon}`} /></div>
      <div className="min-w-0">
        <div className="px-stat-label">{label}</div>
        <div className="px-stat-value">{value}{unit && <small> {unit}</small>}</div>
        {hint && <div className="small text-muted">{hint}</div>}
      </div>
    </div>
  )
}

export function Empty({ icon = 'bi-inbox', children }) {
  return <div className="px-empty"><i className={`bi ${icon}`} />{children}</div>
}

export function Spinner({ label = 'Loading…' }) {
  return <div className="px-empty"><div className="spinner-border spinner-border-sm text-warning me-2" role="status" />{label}</div>
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="alert alert-danger d-flex align-items-center gap-2 py-2" role="alert">
      <i className="bi bi-exclamation-triangle" /><span className="flex-grow-1">{error.message || String(error)}</span>
      {onRetry && <button className="btn btn-sm btn-outline-danger" onClick={onRetry}>Retry</button>}
    </div>
  )
}

const openModals = [] // Esc closes only the top-most modal (e.g. a confirmation shown over a form)

export function Modal({ title, onClose, children, footer, size }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const token = {}
    openModals.push(token)
    const h = (e) => e.key === 'Escape' && openModals[openModals.length - 1] === token && closeRef.current()
    window.addEventListener('keydown', h)
    return () => { window.removeEventListener('keydown', h); openModals.splice(openModals.indexOf(token), 1) }
  }, [])
  return (
    <div className="px-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`px-modal ${size || ''}`} role="dialog" aria-modal="true">
        <div className="px-modal-h"><span>{title}</span><button className="btn-close" aria-label="Close" onClick={onClose} /></div>
        <div className="px-modal-b">{children}</div>
        {footer && <div className="px-modal-f">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, hint, className = 'mb-3' }) {
  return (
    <div className={className}>
      <label className="form-label small fw-semibold mb-1">{label}</label>
      {children}
      {hint && <div className="form-text">{hint}</div>}
    </div>
  )
}

export function Bar({ value, max = 1, level }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return <div className={`px-bar ${level || ''}`}><span style={{ width: `${pct}%` }} /></div>
}

export function Toasts({ toasts, onDismiss, onOpen }) {
  return (
    <div className="px-toasts" aria-live="assertive">
      {toasts.map(({ id, alert: a }) => (
        <div key={id} className={`px-toast ${a.severity}`}>
          <div className="d-flex align-items-center gap-2 mb-1">
            <span className={`px-badge ${a.severity}`}>{a.severity}</span>
            <strong className="small">{a.machine_name}</strong>
            <button className="btn-close ms-auto" style={{ fontSize: '.6rem' }} aria-label="Dismiss" onClick={() => onDismiss(id)} />
          </div>
          <div className="small">{a.message}</div>
          <button className="btn btn-link btn-sm p-0 mt-1" onClick={() => { onOpen(a); onDismiss(id) }}>Why? View explanation →</button>
        </div>
      ))}
    </div>
  )
}
