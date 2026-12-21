import { Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider'
import { StudentAuthProvider } from './context/StudentAuthProvider'
import { LangProvider } from './context/LangProvider'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import StudentLayout from './components/StudentLayout'
import ErrorBoundary from './components/ErrorBoundary'
import ErrorReporter from './components/ErrorReporter'
import UpdateNotice from './components/UpdateNotice'
import { useQuotaExceeded } from './lib/quotaStatus'
import { t } from './lib/i18n'
import { lazyPage } from './lib/lazyPage'

// Each page is its own file that is downloaded when it is first opened, so the
// first screen loads faster on a weak connection.
const Login = lazyPage(() => import('./pages/Login'))
const Teams = lazyPage(() => import('./pages/Teams'))
const Dashboard = lazyPage(() => import('./pages/Dashboard'))
const Students = lazyPage(() => import('./pages/Students'))
const StudentProfile = lazyPage(() => import('./pages/StudentProfile'))
const Trainings = lazyPage(() => import('./pages/Trainings'))
const Certifications = lazyPage(() => import('./pages/Certifications'))
const Community = lazyPage(() => import('./pages/Community'))
const Sessions = lazyPage(() => import('./pages/Sessions'))
const Inventory = lazyPage(() => import('./pages/Inventory'))
const Borrowing = lazyPage(() => import('./pages/Borrowing'))
const Orders = lazyPage(() => import('./pages/Orders'))
const PurchaseLog = lazyPage(() => import('./pages/PurchaseLog'))
const Systems = lazyPage(() => import('./pages/Systems'))
const Tasks = lazyPage(() => import('./pages/Tasks'))
const Competition = lazyPage(() => import('./pages/Competition'))
const Batteries = lazyPage(() => import('./pages/Batteries'))
const MyBatteries = lazyPage(() => import('./pages/MyBatteries'))
const Settings = lazyPage(() => import('./pages/settings/Settings'))
const SystemLog = lazyPage(() => import('./pages/SystemLog'))
const StudentLogin = lazyPage(() => import('./pages/StudentLogin'))
const CommunityHours = lazyPage(() => import('./pages/CommunityHours'))
const RequestOrder = lazyPage(() => import('./pages/RequestOrder'))
const MySystems = lazyPage(() => import('./pages/MySystems'))
const Guide = lazyPage(() => import('./pages/Guide'))
const Help = lazyPage(() => import('./pages/Help'))
const MyProfile = lazyPage(() => import('./pages/MyProfile'))
const MyTasks = lazyPage(() => import('./pages/MyTasks'))
const Streaks = lazyPage(() => import('./pages/Streaks'))
const QuotaExceeded = lazyPage(() => import('./pages/QuotaExceeded'))

const QUOTA_PATH = '/quota-exceeded'

// Bounces every route to the quota page while Firestore's usage limit is
// hit (see quotaStatus.js) - QuotaExceeded itself is what clears the flag
// again, via its own polling, so there's no path back out of here except
// through it.
function QuotaGate({ children }) {
  const exceeded = useQuotaExceeded()
  const location = useLocation()
  if (exceeded && location.pathname !== QUOTA_PATH) {
    return <Navigate to={QUOTA_PATH} replace />
  }
  return children
}

// A crash on one screen shows a message and a way back; going to another page tries again.
function Guarded({ children }) {
  const { pathname } = useLocation()
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <StudentAuthProvider>
          <LangProvider>
          <ErrorReporter />
          <UpdateNotice />
          <QuotaGate>
            <Guarded>
            <Suspense fallback={<div className="page-loading">{t('Loading…')}</div>}>
            <Routes>
              <Route path={QUOTA_PATH} element={<QuotaExceeded />} />
              <Route path="/login" element={<Login />} />
              <Route path="/teams" element={<Teams />} />
              <Route path="/student-login" element={<StudentLogin />} />
              <Route element={<StudentLayout />}>
                <Route path="/log-hours" element={<CommunityHours />} />
                <Route path="/request-order" element={<RequestOrder />} />
                <Route path="/my-systems" element={<MySystems />} />
                <Route path="/my-tasks" element={<MyTasks />} />
                <Route path="/my-batteries" element={<MyBatteries />} />
                <Route path="/help" element={<Help />} />
                <Route path="/my-profile" element={<MyProfile />} />
                <Route path="/streaks" element={<Streaks />} />
              </Route>
              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<Dashboard />} />
                <Route path="/students" element={<Students />} />
                <Route path="/students/:studentId" element={<StudentProfile />} />
                <Route path="/trainings" element={<Trainings />} />
                <Route path="/certifications" element={<Certifications />} />
                <Route path="/community" element={<Community />} />
                <Route path="/sessions" element={<Sessions />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/competition" element={<Competition />} />
                <Route path="/batteries" element={<Batteries />} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/borrowing" element={<Borrowing />} />
                <Route path="/orders" element={<Orders />} />
                <Route path="/orders/purchases" element={<PurchaseLog />} />
                <Route path="/systems" element={<Systems />} />
                <Route path="/guide" element={<Guide />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/settings/log" element={<SystemLog />} />
              </Route>
            </Routes>
            </Suspense>
            </Guarded>
          </QuotaGate>
          </LangProvider>
        </StudentAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
