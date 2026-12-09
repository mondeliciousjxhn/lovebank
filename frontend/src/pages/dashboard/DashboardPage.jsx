import { lazy, Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import useAuth from '../../hooks/useAuth';

// Loaded only when opened, so the login page stays small and fast.
const StaffDashboard = lazy(() => import('./StaffDashboard.jsx'));
const MemberDashboard = lazy(() => import('./MemberDashboard.jsx'));

export default function DashboardPage() {
  const { user } = useAuth();
  return (
    <Suspense fallback={<p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}>
      {user.role === 'member' ? <MemberDashboard /> : <StaffDashboard />}
    </Suspense>
  );
}
