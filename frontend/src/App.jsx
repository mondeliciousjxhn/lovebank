import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { PageSkeleton } from './components/common/Skeleton.jsx';
import ProtectedRoute from './routes/ProtectedRoute.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import ChangePasswordPage from './pages/auth/ChangePasswordPage.jsx';
import DashboardPage from './pages/dashboard/DashboardPage.jsx';
import UsersPage from './pages/settings/UsersPage.jsx';
import MembersListPage from './pages/members/MembersListPage.jsx';
import RegisterMemberPage from './pages/members/RegisterMemberPage.jsx';
import MemberDetailsPage from './pages/members/MemberDetailsPage.jsx';
import MyProfilePage from './pages/members/MyProfilePage.jsx';
import ContributionMonitoringPage from './pages/contributions/ContributionMonitoringPage.jsx';
import ContributionRecordsPage from './pages/contributions/ContributionRecordsPage.jsx';
import ContributionDetailsPage from './pages/contributions/ContributionDetailsPage.jsx';
import ContributionSettingsPage from './pages/contributions/ContributionSettingsPage.jsx';
import MyContributionsPage from './pages/contributions/MyContributionsPage.jsx';
import MyContributionHistoryPage from './pages/contributions/MyContributionHistoryPage.jsx';
import LoansListPage from './pages/loans/LoansListPage.jsx';
import RegisterLoanPage from './pages/loans/RegisterLoanPage.jsx';
import LoanDetailsPage from './pages/loans/LoanDetailsPage.jsx';
import LoanPaymentsPage from './pages/loans/LoanPaymentsPage.jsx';
import LoanApplicationsPage from './pages/loans/LoanApplicationsPage.jsx';
import LoanApprovalsPage from './pages/loans/LoanApprovalsPage.jsx';
import YearEndPayoutPage from './pages/cycles/YearEndPayoutPage.jsx';
import FreshStartPage from './pages/system/FreshStartPage.jsx';
import BackupsPage from './pages/system/BackupsPage.jsx';
import AboutRoute from './pages/about/AboutRoute.jsx';
import AboutPage from './pages/about/AboutPage.jsx';
import LoanSettingsPage from './pages/loans/LoanSettingsPage.jsx';
import MyLoansPage from './pages/loans/MyLoansPage.jsx';
import ApplyLoanPage from './pages/loans/ApplyLoanPage.jsx';
import MyLoanDetailsPage from './pages/loans/MyLoanDetailsPage.jsx';
import CashEntriesPage from './pages/cash/CashEntriesPage.jsx';
import PayByQrPage from './pages/payments/PayByQrPage.jsx';

// Report pages load only when opened (keeps the first page load small).
const ReportsPage = lazy(() => import('./pages/reports/ReportsPage.jsx'));
const MyTransactionsPage = lazy(() => import('./pages/reports/MyTransactionsPage.jsx'));
const AuditLogsPage = lazy(() => import('./pages/audit/AuditLogsPage.jsx'));
const lazyPage = (Page) => <Suspense fallback={<PageSkeleton />}><Page /></Suspense>;

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          {/* Public: anyone, signed in or not */}
          <Route path="/about" element={<AboutRoute />}>
            <Route index element={<AboutPage />} />
          </Route>

          {/* Any logged-in user */}
          <Route element={<ProtectedRoute />}>
            <Route path="/change-password" element={<ChangePasswordPage />} />

            <Route element={<AppLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/pay" element={<PayByQrPage />} />

              {/* Admin and Moderator */}
              <Route element={<ProtectedRoute roles={['admin', 'moderator']} />}>
                <Route path="/members" element={<MembersListPage />} />
                <Route path="/members/new" element={<RegisterMemberPage />} />
                <Route path="/members/:id" element={<MemberDetailsPage />} />
                <Route path="/contributions" element={<ContributionMonitoringPage />} />
                <Route path="/contributions/records" element={<ContributionRecordsPage />} />
                <Route path="/contributions/settings" element={<ContributionSettingsPage />} />
                <Route path="/contributions/:id" element={<ContributionDetailsPage />} />
                <Route path="/loans" element={<LoansListPage />} />
                <Route path="/loans/new" element={<RegisterLoanPage />} />
                <Route path="/loans/payments" element={<LoanPaymentsPage />} />
                <Route path="/loans/applications" element={<LoanApplicationsPage />} />
                <Route path="/loans/approvals" element={<LoanApprovalsPage />} />
                <Route path="/cycles/payout" element={<YearEndPayoutPage />} />
                <Route path="/loans/settings" element={<LoanSettingsPage />} />
                <Route path="/loans/:id" element={<LoanDetailsPage />} />
                <Route path="/reports" element={lazyPage(ReportsPage)} />
                <Route path="/audit-logs" element={lazyPage(AuditLogsPage)} />
              </Route>

              {/* Members only */}
              <Route element={<ProtectedRoute roles={['member']} />}>
                <Route path="/profile" element={<MyProfilePage />} />
                <Route path="/my/contributions" element={<MyContributionsPage />} />
                <Route path="/my/contributions/history" element={<MyContributionHistoryPage />} />
                <Route path="/my/loans" element={<MyLoansPage />} />
                <Route path="/my/loans/apply" element={<ApplyLoanPage />} />
                <Route path="/my/loans/:id" element={<MyLoanDetailsPage />} />
                <Route path="/my/transactions" element={lazyPage(MyTransactionsPage)} />
              </Route>

              {/* Admin only */}
              <Route element={<ProtectedRoute roles={['admin']} />}>
                <Route path="/settings/users" element={<UsersPage />} />
                <Route path="/cash" element={<CashEntriesPage />} />
                <Route path="/settings/backups" element={<BackupsPage />} />
                <Route path="/settings/fresh-start" element={<FreshStartPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
