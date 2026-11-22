import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import DocumentTitle from './components/DocumentTitle.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import AppLayout from './components/layout/AppLayout.jsx'
import { CHANGE_PASSWORD_PATH, routes } from './config/routes.js'
import { AuthProvider } from './context/AuthContext.jsx'
import AccountsPage from './pages/AccountsPage.jsx'
import AnalyticsPage from './pages/AnalyticsPage.jsx'
import ApplicationsPage from './pages/ApplicationsPage.jsx'
import AuditLogPage from './pages/AuditLogPage.jsx'
import ChangePasswordPage from './pages/ChangePasswordPage.jsx'
import CompaniesPage from './pages/CompaniesPage.jsx'
import ComponentsPage from './pages/ComponentsPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import DebarmentsPage from './pages/DebarmentsPage.jsx'
import DeclarationPage from './pages/DeclarationPage.jsx'
import DriveDetailPage from './pages/DriveDetailPage.jsx'
import DriveFormPage from './pages/DriveFormPage.jsx'
import DrivesPage from './pages/DrivesPage.jsx'
import ExperiencesPage from './pages/ExperiencesPage.jsx'
import ForbiddenPage from './pages/ForbiddenPage.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import ImportStudentsPage from './pages/ImportStudentsPage.jsx'
import InterviewStatusPage from './pages/InterviewStatusPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import NotificationsPage from './pages/NotificationsPage.jsx'
import OffersPage from './pages/OffersPage.jsx'
import OrganizationPage from './pages/OrganizationPage.jsx'
import PlaceholderPage from './pages/PlaceholderPage.jsx'
import PolicyPage from './pages/PolicyPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import QueuePage from './pages/QueuePage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import ResultsPage from './pages/ResultsPage.jsx'
import ResumePage from './pages/ResumePage.jsx'
import ReviewsPage from './pages/ReviewsPage.jsx'
import StudentsPage from './pages/StudentsPage.jsx'
import TrainingPage from './pages/TrainingPage.jsx'

const BUILT_PAGES = {
  '/dashboard': DashboardPage,
  '/profile': ProfilePage,
  '/declaration': DeclarationPage,
  '/students': StudentsPage,
  '/students/import': ImportStudentsPage,
  '/companies': CompaniesPage,
  '/drives': DrivesPage,
  '/drives/new': DriveFormPage,
  '/drives/:id': DriveDetailPage,
  '/drives/:id/edit': DriveFormPage,
  '/applications': ApplicationsPage,
  '/offers': OffersPage,
  '/results': ResultsPage,
  '/reviews': ReviewsPage,
  '/debarments': DebarmentsPage,
  '/queue': QueuePage,
  '/interview-status': InterviewStatusPage,
  '/notifications': NotificationsPage,
  '/resume': ResumePage,
  '/experiences': ExperiencesPage,
  '/training': TrainingPage,
  '/analytics': AnalyticsPage,
  '/audit': AuditLogPage,
  '/org': OrganizationPage,
  '/policy': PolicyPage,
  '/accounts': AccountsPage,
  [CHANGE_PASSWORD_PATH]: ChangePasswordPage,
}

function pageFor(route) {
  const Page = BUILT_PAGES[route.path]
  return Page ? <Page /> : <PlaceholderPage route={route} />
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DocumentTitle />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            {routes.map((route) => (
              <Route
                key={route.path}
                path={route.path}
                element={<ProtectedRoute roles={route.roles}>{pageFor(route)}</ProtectedRoute>}
              />
            ))}
          </Route>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />
          {import.meta.env.DEV && <Route path="/dev/components" element={<ComponentsPage />} />}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
