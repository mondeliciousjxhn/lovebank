import { Link, Outlet } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import useAuth from '../../hooks/useAuth';
import AppLayout from '../../components/layout/AppLayout.jsx';
import Logo from '../../components/brand/Logo.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';

// /about: inside the app (with the menu) when signed in; a simple public page before signing in.
export default function AboutRoute() {
  const { user, loading } = useAuth();
  if (loading) return <PageSkeleton />;
  if (user) return <AppLayout />;
  return (
    <div className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-10 dark:bg-slate-900 dark:text-slate-100">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Logo size="md" />
          <Link to="/login" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
            <ArrowLeft className="h-4 w-4" /> Back to sign in
          </Link>
        </div>
        <Outlet />
      </div>
    </div>
  );
}
