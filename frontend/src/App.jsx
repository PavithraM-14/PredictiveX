import { Navigate, Route, Routes } from 'react-router-dom'
import EngineerLayout from './components/EngineerLayout'
import Layout from './components/Layout'
import { LiveProvider } from './hooks/useLive'
import { useAuth } from './services/auth'
import Alerts from './pages/Alerts'
import Dashboard from './pages/Dashboard'
import Explanation from './pages/Explanation'
import EngineerAlerts from './pages/engineer/EngineerAlerts'
import EngineerHome from './pages/engineer/EngineerHome'
import EngineerMachines from './pages/engineer/EngineerMachines'
import EngineerWorkOrders from './pages/engineer/EngineerWorkOrders'
import Login from './pages/Login'
import MachineDetail from './pages/MachineDetail'
import Machines from './pages/Machines'
import Maintenance from './pages/Maintenance'
import Predictions from './pages/Predictions'
import Reports from './pages/Reports'
import Sensors from './pages/Sensors'
import Settings from './pages/Settings'
import Users from './pages/Users'

function Protected({ children, admin }) {
  const { user, loading, isAdmin } = useAuth()
  if (loading) return <div className="px-empty mt-5"><div className="spinner-border text-warning" /></div>
  if (!user) return <Navigate to="/login" replace />
  if (admin && !isAdmin) return <Navigate to="/" replace />
  return children
}

/** Engineers get their own mobile-first shell with only the modules they need: dashboard, their assigned
 * machines, their alerts and maintenance actions. Admins keep the full sidebar app. */
function RoleShell() {
  const { isAdmin } = useAuth()
  return (
    <LiveProvider>
      {isAdmin ? <Layout /> : <EngineerLayout />}
    </LiveProvider>
  )
}

export default function App() {
  const { user, loading, isAdmin } = useAuth()
  if (loading) return <div className="px-empty mt-5"><div className="spinner-border text-warning" /></div>
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route element={<Protected><RoleShell /></Protected>}>
        <Route index element={isAdmin ? <Dashboard /> : <EngineerHome />} />
        <Route path="machines" element={isAdmin ? <Machines /> : <EngineerMachines />} />
        <Route path="machines/:id" element={<MachineDetail />} />
        <Route path="machines/:id/explanation" element={<Explanation />} />
        <Route path="alerts" element={isAdmin ? <Alerts /> : <EngineerAlerts />} />
        <Route path="alerts/:alertId" element={<Explanation />} />
        <Route path="maintenance" element={isAdmin ? <Maintenance /> : <EngineerWorkOrders />} />
        {isAdmin && <Route path="sensors" element={<Sensors />} />}
        {isAdmin && <Route path="predictions" element={<Predictions />} />}
        {isAdmin && <Route path="reports" element={<Reports />} />}
        {isAdmin && <Route path="users" element={<Users />} />}
        {isAdmin && <Route path="settings" element={<Settings />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
