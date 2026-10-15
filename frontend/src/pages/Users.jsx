import { useState } from 'react'
import { useConfirm } from '../components/confirm'
import { Card, ErrorBox, Field, Modal, PageHeader, Spinner } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { fmtTime } from '../services/format'

const ROLE_LABEL = { admin: 'System Administrator', engineer: 'Maintenance Engineer' }

function UserForm({ user, onClose, onSaved }) {
  const editing = !!user
  const [f, setF] = useState({ username: user?.username || '', email: user?.email || '', full_name: user?.full_name || '', role: user?.role || 'engineer', password: '', is_active: user?.is_active ?? true })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const save = async () => {
    setErr('')
    try {
      if (editing) {
        const body = { email: f.email, full_name: f.full_name, role: f.role, is_active: f.is_active }
        if (f.password) body.password = f.password
        await api(`/users/${user.user_id}`, { method: 'PUT', body })
      } else await api('/users', { method: 'POST', body: { username: f.username, email: f.email, full_name: f.full_name, role: f.role, password: f.password } })
      onSaved(); onClose()
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal title={editing ? `Edit ${user.username}` : 'Add user'} onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
      <div className="row">
        <Field label="Username" className="col-md-6 mb-3"><input className="form-control" value={f.username} onChange={set('username')} disabled={editing} autoComplete="off" /></Field>
        <Field label="Full name" className="col-md-6 mb-3"><input className="form-control" value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Email" className="col-md-6 mb-3"><input type="email" className="form-control" value={f.email} onChange={set('email')} /></Field>
        <Field label="Role" className="col-md-6 mb-3"><select className="form-select" value={f.role} onChange={set('role')}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label={editing ? 'New password (leave blank to keep)' : 'Password'} hint="At least 8 characters" className="col-md-6 mb-0"><input type="password" className="form-control" value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>
        {editing && <div className="col-md-6 d-flex align-items-end"><div className="form-check form-switch"><input className="form-check-input" type="checkbox" id="act" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /><label className="form-check-label" htmlFor="act">Active</label></div></div>}
      </div>
      {err && <div className="alert alert-danger py-2 small mt-3 mb-0">{err}</div>}
    </Modal>
  )
}

export default function Users() {
  const { user: me } = useAuth()
  const confirm = useConfirm()
  const users = useApi(() => api('/users'), [])
  const [edit, setEdit] = useState(undefined)
  const [err, setErr] = useState('')
  const remove = async (u) => {
    if (!await confirm({
      title: 'Delete user', message: <>Delete the account <strong>{u.username}</strong>?</>, confirmLabel: 'Delete user',
      detail: 'They will no longer be able to sign in. This cannot be undone.',
    })) return
    try { await api(`/users/${u.user_id}`, { method: 'DELETE' }); users.reload() } catch (e) { setErr(e.message) }
  }
  return (
    <>
      <PageHeader title="Users" subtitle="Administrator and maintenance-engineer accounts" icon="bi-people">
        <button className="btn btn-primary" onClick={() => setEdit(null)}><i className="bi bi-person-plus me-1" />Add user</button>
      </PageHeader>
      <ErrorBox error={users.error || (err && { message: err })} onRetry={users.reload} />
      <Card flush>
        {users.loading && !users.data ? <Spinner /> : (
          <div className="table-responsive"><table className="table px-table">
            <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th /></tr></thead>
            <tbody>{users.data?.map((u) => (
              <tr key={u.user_id}>
                <td><div className="fw-semibold">{u.full_name || u.username}</div><div className="small text-muted">@{u.username}{u.user_id === me.user_id && ' (you)'}</div></td>
                <td>{u.email}</td><td><span className={`px-badge ${u.role === 'admin' ? 'soft' : 'none'}`}>{ROLE_LABEL[u.role]}</span></td>
                <td><span className={`badge ${u.is_active ? 'text-bg-success' : 'text-bg-secondary'}`}>{u.is_active ? 'Active' : 'Disabled'}</span></td>
                <td className="small text-muted">{u.last_login_at ? fmtTime(u.last_login_at, true) : 'never'}</td>
                <td className="text-end text-nowrap">
                  <button className="btn btn-sm btn-outline-secondary me-1" onClick={() => setEdit(u)} aria-label="Edit user"><i className="bi bi-pencil" /></button>
                  <button className="btn btn-sm btn-outline-danger" onClick={() => remove(u)} disabled={u.user_id === me.user_id} aria-label="Delete user"><i className="bi bi-trash" /></button>
                </td>
              </tr>))}</tbody></table></div>
        )}
      </Card>
      {edit !== undefined && <UserForm user={edit} onClose={() => setEdit(undefined)} onSaved={users.reload} />}
    </>
  )
}
