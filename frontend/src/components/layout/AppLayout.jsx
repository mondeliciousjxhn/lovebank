import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, UserPlus, UserRound, ShieldCheck, LogOut, Menu, X, Sun, Moon, KeyRound,
  ClipboardList, Receipt, SlidersHorizontal, History, PanelLeftClose, PanelLeftOpen,
  HandCoins, FilePlus2, Wallet, Inbox, Settings2, Coins, Send, FileBarChart, ScrollText, ArrowLeftRight,
  BadgeCheck, Gift, RotateCcw, Info, ChevronDown, DatabaseBackup, QrCode,
} from 'lucide-react';
import useAuth from '../../hooks/useAuth';
import useTheme from '../../hooks/useTheme';
import useIdleLogout from '../../hooks/useIdleLogout';
import useResponsiveTables from '../../hooks/useResponsiveTables';
import Logo, { Emblem } from '../brand/Logo.jsx';

const IDLE_MINUTES = 30;
const COLLAPSE_KEY = 'amity_sidebar_collapsed';
// Which menu groups are open (dropdowns), remembered on this device.
const OPEN_GROUPS_KEY = 'amity_menu_open_groups';

function readOpenGroups() {
  try {
    const saved = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((g) => typeof g === 'string') : [];
  } catch {
    return [];
  }
}

// Sidebar sections. A section only appears for the roles listed in "roles".
const NAV_SECTIONS = [
  {
    roles: ['admin', 'moderator', 'member'],
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/pay', label: 'Pay by QR', icon: QrCode },
    ],
  },
  {
    heading: 'Members',
    roles: ['admin', 'moderator'],
    items: [
      { to: '/members', label: 'All Members', icon: Users, end: true },
      { to: '/members/new', label: 'Register Member', icon: UserPlus },
    ],
  },
  {
    heading: 'Contributions',
    roles: ['admin', 'moderator'],
    items: [
      { to: '/contributions', label: 'Contribution Monitoring', icon: ClipboardList, end: true },
      { to: '/contributions/records', label: 'Contribution Records', icon: Receipt },
      { to: '/contributions/settings', label: 'Contribution Settings', icon: SlidersHorizontal },
    ],
  },
  {
    heading: 'Loans',
    roles: ['admin', 'moderator'],
    items: [
      { to: '/loans', label: 'All Loans', icon: Wallet, end: true },
      { to: '/loans/new', label: 'Register Loan', icon: FilePlus2 },
      { to: '/loans/applications', label: 'Loan Applications', icon: Inbox },
      { to: '/loans/approvals', label: 'Loan Approvals', icon: BadgeCheck },
      { to: '/loans/payments', label: 'Loan Payments', icon: HandCoins },
      { to: '/loans/settings', label: 'Loan Settings', icon: Settings2 },
    ],
  },
  {
    heading: 'Reports',
    roles: ['admin', 'moderator'],
    items: [
      { to: '/reports', label: 'Reports', icon: FileBarChart },
      { to: '/cycles/payout', label: 'Year-end Payout', icon: Gift },
      { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText },
    ],
  },
  {
    heading: 'My Contributions',
    roles: ['member'],
    items: [
      { to: '/my/contributions', label: 'Contribution Monitoring', icon: ClipboardList, end: true },
      { to: '/my/contributions/history', label: 'Contribution History', icon: History },
    ],
  },
  {
    heading: 'My Loans',
    roles: ['member'],
    items: [
      { to: '/my/loans', label: 'My Loans', icon: Wallet, end: true },
      { to: '/my/loans/apply', label: 'Apply for a Loan', icon: Send },
    ],
  },
  {
    heading: 'My Account',
    roles: ['member'],
    items: [
      { to: '/my/transactions', label: 'My Transactions', icon: ArrowLeftRight },
      { to: '/profile', label: 'My Profile', icon: UserRound },
    ],
  },
  {
    heading: 'Administration',
    roles: ['admin'],
    items: [
      { to: '/settings/users', label: 'User Accounts', icon: ShieldCheck },
      { to: '/cash', label: 'Cash Ledger', icon: Coins },
      { to: '/settings/backups', label: 'Backups', icon: DatabaseBackup },
      { to: '/settings/fresh-start', label: 'Fresh Start', icon: RotateCcw },
    ],
  },
  {
    roles: ['admin', 'moderator', 'member'],
    items: [{ to: '/about', label: 'About', icon: Info }],
  },
];

const ROLE_LABELS = { admin: 'Admin', moderator: 'Moderator', member: 'Member' };

// The section heading of the page that is open, shown in the top bar ("Loans", "Reports"...).
const isItemActive = (item, pathname) =>
  (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));

function currentSection(sections, pathname) {
  let best = null;
  for (const section of sections) {
    for (const item of section.items) {
      const match = isItemActive(item, pathname);
      if (match && (!best || item.to.length > best.item.to.length)) best = { section, item };
    }
  }
  return best ? best.section.heading || best.item.label : '';
}

function SidebarContent({ sections, collapsed, onNavigate, user }) {
  const { pathname } = useLocation();
  // The group of the page that is open opens by itself (you can still close it).
  const activeGroup = sections.find((s) => s.heading && s.items.some((i) => isItemActive(i, pathname)))?.heading;
  const [openGroups, setOpenGroups] = useState(() => {
    const saved = readOpenGroups();
    return activeGroup && !saved.includes(activeGroup) ? [...saved, activeGroup] : saved;
  });
  useEffect(() => {
    if (activeGroup) setOpenGroups((g) => (g.includes(activeGroup) ? g : [...g, activeGroup]));
  }, [activeGroup]);
  useEffect(() => {
    localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(openGroups));
  }, [openGroups]);
  const toggle = (heading) =>
    setOpenGroups((g) => (g.includes(heading) ? g.filter((x) => x !== heading) : [...g, heading]));

  const linkClass = ({ isActive }) =>
    `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition duration-150 ${
      collapsed ? 'lg:justify-center lg:px-0' : ''
    } ${
      isActive
        ? 'bg-gradient-to-r from-white/[0.16] to-white/[0.05] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_16px_-8px_rgb(0_0_0/0.5)] before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:bg-gold-300 before:content-[""]'
        : 'text-brand-100/75 hover:bg-white/[0.05] hover:text-white'
    }`;

  return (
    <nav className="space-y-3" aria-label="Main">
      {sections.map((section, index) => {
        const open = !section.heading || openGroups.includes(section.heading);
        const listId = `menu-group-${index}`;
        return (
        <div key={section.heading || index} className="space-y-0.5">
          {section.heading && (
            <button
              type="button"
              onClick={() => toggle(section.heading)}
              aria-expanded={open}
              aria-controls={listId}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-gold-300/70 transition hover:bg-white/[0.05] hover:text-gold-300 ${collapsed ? 'lg:sr-only' : ''}`}
            >
              {section.heading}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
          )}
          {/* When the sidebar is collapsed to icons, every icon stays visible. */}
          <div id={listId} className={`space-y-0.5 ${open ? '' : 'hidden'} ${collapsed ? 'lg:block' : ''}`}>
          {section.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass} onClick={onNavigate} title={collapsed ? label : undefined}>
              {({ isActive }) => (
                <>
                  <Icon className={`h-[1.15rem] w-[1.15rem] shrink-0 transition ${isActive ? 'text-gold-300' : 'text-brand-200/70 group-hover:text-brand-100'}`} strokeWidth={1.8} />
                  <span className={collapsed ? 'lg:sr-only' : ''}>{label}</span>
                </>
              )}
            </NavLink>
          ))}
          </div>
        </div>
        );
      })}
      <span className="sr-only">Signed in as {user.username}</span>
    </nav>
  );
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const mainRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const signOutIdle = useCallback(
    () => logout(`You were signed out after ${IDLE_MINUTES} minutes without activity.`),
    [logout]
  );
  useIdleLogout(signOutIdle, IDLE_MINUTES);
  useResponsiveTables(mainRef);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  // Mobile drawer: close with Escape, and keep the page behind it still
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const sections = NAV_SECTIONS.filter((section) => section.roles.includes(user.role));
  const sectionTitle = currentSection(sections, location.pathname);
  const initials = (user.username || '?').slice(0, 2).toUpperCase();
  const iconButton =
    'inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-slate-600 shadow-sm ring-1 ring-white transition hover:bg-white hover:text-brand-800 dark:bg-white/[0.06] dark:text-slate-300 dark:ring-white/10 dark:hover:bg-white/[0.12] dark:hover:text-white';

  return (
    <div className="av-canvas min-h-screen text-slate-900 dark:text-slate-100">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-brand-800">
        Skip to content
      </a>
      {open && (
        <div className="av-backdrop fixed inset-0 z-30 bg-brand-950/60 lg:hidden" onClick={() => setOpen(false)} />
      )}

      <aside
        className={`av-lattice fixed inset-y-0 left-0 z-40 flex w-[17rem] flex-col border-r border-white/5 text-white transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:inset-y-4 lg:left-4 lg:translate-x-0 lg:overflow-hidden lg:rounded-[1.75rem] lg:border lg:border-white/10 lg:bg-brand-900/90 lg:shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_24px_60px_-20px_rgb(37_16_71/0.55)] lg:backdrop-blur-xl ${
          open ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        } ${collapsed ? 'lg:w-[5.25rem]' : ''}`}
      >
        <div className={`flex h-[4.5rem] shrink-0 items-center justify-between px-5 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
          <Link to="/" onClick={() => setOpen(false)} className="rounded-lg">
            <span className={collapsed ? 'lg:hidden' : ''}><Logo tone="onDark" size="sm" /></span>
            <span className={`hidden ${collapsed ? 'lg:inline' : ''}`}><Emblem className="h-9 w-9" title="Amity Velora" /></span>
          </Link>
          <button className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mx-5 h-px bg-gradient-to-r from-gold-300/50 via-white/10 to-transparent" />

        <div className="flex-1 overflow-y-auto px-3 py-5 [scrollbar-color:rgb(255_255_255/0.15)_transparent] [scrollbar-width:thin]">
          <SidebarContent sections={sections} collapsed={collapsed} onNavigate={() => setOpen(false)} user={user} />
        </div>

        <div className={`shrink-0 border-t border-white/10 p-3 ${collapsed ? 'lg:px-2' : ''}`}>
          <div className={`flex items-center gap-3 rounded-xl px-2 py-2 ${collapsed ? 'lg:justify-center' : ''}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-300 to-gold-500 text-xs font-bold text-brand-900" aria-hidden="true">
              {initials}
            </span>
            <span className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <span className="block truncate text-sm font-semibold">{user.username}</span>
              <span className="block text-xs text-brand-100/60">{ROLE_LABELS[user.role]}</span>
            </span>
          </div>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="mt-1 hidden w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-brand-100/70 transition hover:bg-white/[0.06] hover:text-white lg:flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
          </button>
        </div>
      </aside>

      <div className={`transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${collapsed ? 'lg:pl-[7.75rem]' : 'lg:pl-[19.5rem]'}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-white/70 bg-white/60 px-4 backdrop-blur-xl sm:px-6 dark:border-white/[0.07] dark:bg-slate-900/60 lg:top-4 lg:mx-8 lg:mt-4 lg:rounded-2xl lg:border lg:shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_14px_34px_-18px_rgb(57_28_112/0.3)] dark:lg:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_14px_34px_-18px_rgb(0_0_0/0.6)]">
          <button className={`${iconButton} -ml-2 lg:hidden`} onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-gold-700 dark:text-gold-300">
              {sectionTitle || 'Amity Velora'}
            </p>
            <p className={`hidden truncate text-sm text-slate-500 dark:text-slate-400 ${location.pathname === '/' ? '' : 'sm:block'}`}>
              Welcome back, <span className="font-medium text-slate-800 dark:text-slate-100">{user.username}</span>
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
            <button onClick={toggleTheme} className={iconButton} aria-label="Toggle light and dark theme" title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <div className="mx-1 hidden h-8 w-px bg-slate-200 sm:block dark:bg-slate-700" />
            <div className="hidden text-right text-sm md:block">
              <p className="font-semibold leading-tight">{user.username}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{ROLE_LABELS[user.role]}</p>
            </div>
            <Link to="/change-password" className={iconButton} aria-label="Change password" title="Change password">
              <KeyRound className="h-5 w-5" />
            </Link>
            <button
              onClick={logout}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-red-700 transition hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/25"
            >
              <LogOut className="h-4 w-4" /> <span>Logout</span>
            </button>
          </div>
        </header>
        <main id="main" ref={mainRef} className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className="av-page">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
