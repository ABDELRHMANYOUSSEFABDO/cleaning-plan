import { DoorOpen, LayoutDashboard, LogOut, Menu, Moon, ShieldCheck, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/core';
import { useAuth } from '@/features/auth/AuthProvider';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/rooms', label: 'Rooms & schedules', icon: DoorOpen },
  { to: '/proof', label: 'Proof trail', icon: ShieldCheck },
];

function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {
      /* private mode */
    }
    setDark(next);
  };
  return { dark, toggle };
}

export function AppShell() {
  const { profile, signOut } = useAuth();
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 p-3">
      <div className="mb-5 flex items-center gap-2.5 px-2 pt-2">
        <img src="/favicon.svg" alt="" className="size-8" />
        <div className="leading-tight">
          <p className="font-semibold">Cleaning Plan</p>
          <p className="text-xs text-subtle">Admin console</p>
        </div>
      </div>
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              'flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium transition-colors',
              isActive ? 'bg-fg text-bg' : 'text-muted hover:bg-surface-2 hover:text-fg',
            )
          }
        >
          <Icon className="size-[18px]" />
          {label}
        </NavLink>
      ))}
      <div className="mt-auto space-y-1 border-t border-line pt-3">
        <button onClick={toggle} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium text-muted hover:bg-surface-2 hover:text-fg">
          {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
          {dark ? 'Light mode' : 'Dark mode'}
        </button>
        {profile ? (
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <Avatar name={profile.name} size={32} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-semibold">{profile.name}</p>
              <p className="truncate text-xs text-subtle capitalize">{profile.role}</p>
            </div>
            <button onClick={() => void signOut()} aria-label="Sign out" title="Sign out" className="rounded-md p-1.5 text-subtle hover:bg-surface-2 hover:text-danger">
              <LogOut className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr] print:block">
      <aside className="no-print sticky top-0 hidden h-dvh border-r border-line bg-surface lg:block">{sidebar}</aside>

      {/* tablet / small screens: off-canvas */}
      <div className={cn('fixed inset-0 z-40 lg:hidden', open ? '' : 'pointer-events-none')} aria-hidden={!open}>
        <div className={cn('absolute inset-0 bg-black/40 transition-opacity', open ? 'opacity-100' : 'opacity-0')} onClick={() => setOpen(false)} />
        <aside className={cn('absolute inset-y-0 left-0 w-64 border-r border-line bg-surface transition-transform', open ? 'translate-x-0' : '-translate-x-full')}>
          <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute top-4 right-3 rounded-md p-1.5 text-subtle hover:bg-surface-2">
            <X className="size-4" />
          </button>
          {sidebar}
        </aside>
      </div>

      <div className="min-w-0">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-md p-1.5 text-muted hover:bg-surface-2">
            <Menu className="size-5" />
          </button>
          <img src="/favicon.svg" alt="" className="size-7" />
          <span className="font-semibold">Cleaning Plan</span>
        </header>
        <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
