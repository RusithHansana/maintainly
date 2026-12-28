'use client';

import type { UserDto } from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import {
  Building2,
  CalendarClock,
  ClipboardList,
  Clock,
  LayoutDashboard,
  LogOut,
  Users,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

function getNavItems(role: Role): NavItem[] {
  const items: NavItem[] = [];
  if (role === Role.MANAGER || role === Role.ADMIN) {
    items.push({ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard });
  }
  items.push({ href: '/work-orders', label: 'Work orders', icon: ClipboardList });
  if (role === Role.MANAGER || role === Role.ADMIN) {
    items.push({ href: '/assets', label: 'Assets', icon: Building2 });
    items.push({
      href: '/admin/schedules',
      label: 'Schedules',
      icon: CalendarClock,
    });
  }
  if (role === Role.ADMIN) {
    items.push({ href: '/admin/users', label: 'Users', icon: Users });
  }
  if (role === Role.MANAGER || role === Role.ADMIN) {
    items.push({ href: '/admin/sla', label: 'SLA', icon: Clock });
  }
  return items;
}

const ROLE_LABEL: Record<Role, string> = {
  REQUESTER: 'Requester',
  TECHNICIAN: 'Technician',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

export function AppShell({ user, children }: { user: UserDto; children: ReactNode }) {
  const pathname = usePathname();
  const navItems = getNavItems(user.role);

  async function handleSignOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login');
  }

  return (
    <div className="min-h-screen bg-canvas md:flex">
      {/* Desktop sidebar (240px graphite) */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col bg-chrome-bar text-chrome-foreground border-r-2 border-primary">
        <div className="flex h-14 items-center gap-2 px-4 border-b border-zinc-800">
          <Wrench className="h-5 w-5 text-primary" />
          <span className="font-bold tracking-tight text-base">Maintainly</span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-zinc-800 p-3 space-y-2">
          <div className="px-2">
            <p className="text-sm font-medium text-white truncate">{user.name}</p>
            <p className="text-xs text-zinc-400 truncate">{user.email}</p>
            <Badge className="mt-1.5 bg-zinc-800 text-zinc-200 border-zinc-700">
              {ROLE_LABEL[user.role]}
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={handleSignOut}
            className="w-full justify-start text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-h-screen flex-1 flex-col">
        {/* Mobile top bar (56px) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-chrome-bar text-chrome-foreground px-3 border-b-2 border-primary md:hidden">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-primary" />
            <span className="font-bold text-sm tracking-tight">Maintainly</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="bg-zinc-800 text-zinc-200 border-zinc-700 text-xs">
              {ROLE_LABEL[user.role]}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="text-zinc-300 hover:bg-zinc-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <main className="flex-1 px-3 py-4 pb-20 md:px-6 md:py-6 md:pb-6 max-w-7xl w-full mx-auto">
          {children}
        </main>

        {/* Mobile bottom nav (64px) */}
        <nav className="fixed bottom-0 inset-x-0 z-30 flex h-16 items-center justify-around bg-chrome-bar text-chrome-foreground border-t-2 border-primary md:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-1 min-w-[64px] h-11 rounded-md px-2 text-xs font-medium ${
                  active ? 'text-teal-400' : 'text-zinc-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
