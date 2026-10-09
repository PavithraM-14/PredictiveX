import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../services/auth'

export default function Login() {
  const { login } = useAuth()
  const nav = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await login(username.trim(), password); nav('/', { replace: true }) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="px-login">
      <div className="px-card px-login-card">
        <div className="d-flex align-items-center gap-3 mb-4">
          <div className="px-brand-logo" style={{ width: 46, height: 46, fontSize: '1.5rem' }}><i className="bi bi-activity" /></div>
          <div>
            <div className="h4 fw-bold m-0" style={{ letterSpacing: '-.02em' }}>PredictiveX</div>
            <div className="small text-muted">AI-Driven Predictive Maintenance System</div>
          </div>
        </div>
        <form onSubmit={submit}>
          <div className="mb-3">
            <label className="form-label small fw-semibold" htmlFor="u">Username</label>
            <input id="u" className="form-control" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </div>
          <div className="mb-3">
            <label className="form-label small fw-semibold" htmlFor="p">Password</label>
            <input id="p" type="password" className="form-control" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <div className="alert alert-danger py-2 small" role="alert"><i className="bi bi-exclamation-circle me-1" />{error}</div>}
          <button className="btn btn-primary w-100" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <hr />
        <div className="px-arch">
          <span>Sensors</span><i className="bi bi-chevron-right" /><span>MQTT</span><i className="bi bi-chevron-right" /><span>Anomaly</span><i className="bi bi-chevron-right" />
          <span>RUL</span><i className="bi bi-chevron-right" /><span>SHAP</span><i className="bi bi-chevron-right" /><span>Alerts</span>
        </div>
      </div>
    </div>
  )
}
