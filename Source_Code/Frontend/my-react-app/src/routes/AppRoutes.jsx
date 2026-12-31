import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Suspense } from 'react'
import AppLayout from '../components/layout/AppLayout'
import RouteLoader from '../components/common/RouteLoader'
import { HomeGate, PublicOnly, RequireAuth, RequireRole } from './guards'

const Home = lazy(() => import('../pages/public/Home'))
const Login = lazy(() => import('../pages/auth/Login'))
const Register = lazy(() => import('../pages/auth/Register'))
const VerifyEmail = lazy(() => import('../pages/auth/VerifyEmail'))
const ForgotPassword = lazy(() => import('../pages/auth/ForgotPassword'))

const Notifications = lazy(() => import('../pages/shared/Notifications'))
const Profile = lazy(() => import('../pages/shared/Profile'))
const Solutions = lazy(() => import('../pages/shared/Solutions'))
const NotFound = lazy(() => import('../pages/shared/NotFound'))

const CitizenDashboard = lazy(() => import('../pages/citizen/Dashboard'))
const MyGrievances = lazy(() => import('../pages/citizen/MyGrievances'))
const SubmitGrievance = lazy(() => import('../pages/citizen/SubmitGrievance'))
const SubmitChat = lazy(() => import('../pages/citizen/SubmitChat'))
const TrackGrievance = lazy(() => import('../pages/citizen/TrackGrievance'))
const GrievanceDetail = lazy(() => import('../pages/citizen/GrievanceDetail'))
const Rewards = lazy(() => import('../pages/citizen/Rewards'))

const OfficerDashboard = lazy(() => import('../pages/officer/Dashboard'))
const GrievanceQueue = lazy(() => import('../pages/officer/GrievanceQueue'))
const GrievanceReview = lazy(() => import('../pages/officer/GrievanceReview'))
const Analytics = lazy(() => import('../pages/officer/Analytics'))
const AiInsights = lazy(() => import('../pages/officer/AiInsights'))
const OfficerReport = lazy(() => import('../pages/officer/OfficerReport'))
const IncidentList = lazy(() => import('../pages/officer/Incidents').then((m) => ({ default: m.IncidentList })))
const IncidentDetail = lazy(() => import('../pages/officer/Incidents').then((m) => ({ default: m.IncidentDetail })))

const WorkerDashboard = lazy(() => import('../pages/worker/Dashboard'))
const Tasks = lazy(() => import('../pages/worker/Tasks'))
const Earnings = lazy(() => import('../pages/worker/Earnings'))
const WorkerWithdrawals = lazy(() => import('../pages/worker/Withdrawals'))

const AdminDashboard = lazy(() => import('../pages/admin/Dashboard'))
const Users = lazy(() => import('../pages/admin/Users'))
const Departments = lazy(() => import('../pages/admin/Departments'))
const Categories = lazy(() => import('../pages/admin/Categories'))
const AuditLogs = lazy(() => import('../pages/admin/AuditLogs'))
const Withdrawals = lazy(() => import('../pages/admin/Withdrawals'))
const SystemActivity = lazy(() => import('../pages/admin/System'))

export default function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoader full />}>
      <Routes>
        <Route path="/" element={<HomeGate><Home /></HomeGate>} />
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="notifications" element={<Notifications />} />
            <Route path="profile" element={<Profile />} />
            <Route path="solutions" element={<Solutions />} />

            <Route element={<RequireRole roles={['citizen']} />}>
              <Route path="citizen">
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<CitizenDashboard />} />
                <Route path="grievances" element={<MyGrievances />} />
                <Route path="grievances/:id" element={<GrievanceDetail />} />
                <Route path="submit" element={<SubmitChat />} />
                <Route path="submit-form" element={<SubmitGrievance />} />
                <Route path="track" element={<TrackGrievance />} />
                <Route path="rewards" element={<Rewards />} />
              </Route>
            </Route>

            <Route element={<RequireRole roles={['officer']} />}>
              <Route path="officer">
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<OfficerDashboard />} />
                <Route path="grievances" element={<GrievanceQueue mode="officer" />} />
                <Route path="grievances/:id" element={<GrievanceReview mode="officer" />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="ai-insights" element={<AiInsights />} />
                <Route path="report" element={<OfficerReport />} />
                <Route path="incidents" element={<IncidentList />} />
                <Route path="incidents/:id" element={<IncidentDetail />} />
              </Route>
            </Route>

            <Route element={<RequireRole roles={['worker']} />}>
              <Route path="worker">
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<WorkerDashboard />} />
                <Route path="tasks" element={<Tasks />} />
                <Route path="earnings" element={<Earnings />} />
                <Route path="withdrawals" element={<WorkerWithdrawals />} />
              </Route>
            </Route>

            <Route element={<RequireRole roles={['admin']} />}>
              <Route path="admin">
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<AdminDashboard />} />
                <Route path="grievances" element={<GrievanceQueue mode="admin" />} />
                <Route path="grievances/:id" element={<GrievanceReview mode="admin" />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="ai-insights" element={<AiInsights />} />
                <Route path="report" element={<OfficerReport />} />
                <Route path="incidents" element={<IncidentList />} />
                <Route path="incidents/:id" element={<IncidentDetail />} />
                <Route path="users" element={<Users />} />
                <Route path="officers" element={<Users fixedRole="officer" />} />
                <Route path="workers" element={<Users fixedRole="worker" />} />
                <Route path="departments" element={<Departments />} />
                <Route path="categories" element={<Categories />} />
                <Route path="audit-logs" element={<AuditLogs />} />
                <Route path="withdrawals" element={<Withdrawals />} />
                <Route path="system" element={<SystemActivity />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  )
}