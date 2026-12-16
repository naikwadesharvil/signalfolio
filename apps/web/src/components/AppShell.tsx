import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Box,
  ChevronLeft,
  ChevronRight,
  Command,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { AuthUser, NavDestination } from '../types.js';

interface AppShellProps {
  user: AuthUser;
  activeNav: NavDestination;
  headerTitle?: string;
  aiLabel?: string;
  aiKind?: 'mock' | 'ollama' | 'hosted';
  onNavigate: (dest: NavDestination) => void;
  onOpenCommandPalette: () => void;
  onNewPortfolio: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavDestination;
  label: string;
  shortLabel: string;
  shortcut: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', shortcut: 'G O', icon: LayoutDashboard },
  { id: 'portfolios', label: 'Portfolios', shortLabel: 'Sites', shortcut: 'G P', icon: FolderKanban },
  {
    id: 'career-profile',
    label: 'Career Profile',
    shortLabel: 'Profile',
    shortcut: 'G C',
    icon: FileText,
  },
  { id: 'import', label: 'Import Resume', shortLabel: 'Import', shortcut: 'G I', icon: Plus },
  { id: 'templates', label: 'Templates', shortLabel: '3D', shortcut: 'G T', icon: Box },
  { id: 'ai-studio', label: 'AI Studio', shortLabel: 'AI', shortcut: 'G U', icon: Sparkles },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Stats', shortcut: 'G A', icon: BarChart3 },
  { id: 'settings', label: 'Settings', shortLabel: 'Config', shortcut: 'G S', icon: Settings },
];

export function AppShell({
  user,
  activeNav,
  headerTitle,
  aiLabel,
  aiKind = 'mock',
  onNavigate,
  onOpenCommandPalette,
  onNewPortfolio,
  onLogout,
  children,
}: AppShellProps) {
  const collapsedInit = false;
  const [collapsed, setCollapsed] = useState(collapsedInit);
  const visibleNavItems =
    user.role === 'admin'
      ? [
          ...NAV_ITEMS,
          {
            id: 'admin' as NavDestination,
            label: 'Admin',
            shortLabel: 'Admin',
            shortcut: 'G X',
            icon: Shield,
          },
        ]
      : NAV_ITEMS;

  // Two-key "g + <letter>" navigation shortcuts (when not typing in an input)
  useEffect(() => {
    let gPressedAt = 0;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      const now = Date.now();
      if (key === 'g') {
        gPressedAt = now;
        return;
      }
      if (now - gPressedAt < 900) {
        if (key === 'o') onNavigate('overview');
        else if (key === 'p') onNavigate('portfolios');
        else if (key === 'c') onNavigate('career-profile');
        else if (key === 'i') onNavigate('import');
        else if (key === 't') onNavigate('templates');
        else if (key === 'u') onNavigate('ai-studio');
        else if (key === 'a') onNavigate('analytics');
        else if (key === 's') onNavigate('settings');
        else if (key === 'x' && user.role === 'admin') onNavigate('admin');
        gPressedAt = 0;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onNavigate, user.role]);

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop 240px collapsible sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 border-r border-[var(--border)] bg-[var(--surface-1)] transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[240px]'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--border)]">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--signal)] shrink-0" />
            {!collapsed && (
              <span className="font-semibold tracking-tight text-sm truncate">SignalFolio</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={onNewPortfolio}
            className={`w-full flex items-center justify-center gap-2 rounded-lg py-2 px-3 text-xs font-semibold transition-transform active:scale-[0.98] ${
              collapsed ? 'px-0' : ''
            }`}
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!collapsed && <span>New portfolio</span>}
          </button>
        </div>

        <nav className="flex-1 px-2.5 space-y-1" aria-label="Workspace navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={collapsed ? `${item.label} (${item.shortcut})` : undefined}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm transition-colors ${
                  active
                    ? 'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border-strong)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--signal)]' : ''}`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && (
                  <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                    {item.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">{user.name}</div>
              <div className="font-mono-data text-[10px] text-[var(--text-muted)] truncate">
                @{user.handle} · {user.plan.toUpperCase()}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-2)] transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        <header className="h-14 px-4 sm:px-6 border-b border-[var(--border)] flex items-center justify-between gap-4 bg-[var(--bg)]/80 sticky top-0 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <span className="md:hidden h-2 w-2 rounded-full bg-[var(--signal)]" />
            <span className="text-sm font-medium capitalize truncate">
              {headerTitle ?? visibleNavItems.find((i) => i.id === activeNav)?.label ?? 'Workspace'}
            </span>
            {user.isDemo && (
              <span className="hidden lg:inline-flex font-mono-data text-[10px] px-2 py-0.5 rounded-full border border-[var(--signal)]/40 text-[var(--signal)] whitespace-nowrap shrink-0">
                DEMO WORKSPACE
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {aiLabel && (
              <span
                data-testid="active-ai-badge"
                className={`hidden sm:inline-flex items-center gap-1.5 font-mono-data text-[10px] px-2.5 py-1 rounded-full border ${
                  aiKind === 'ollama'
                    ? 'border-[var(--ok)]/40 text-[var(--ok)] bg-[var(--surface-1)]'
                    : 'border-[var(--border)] text-[var(--text-muted)] bg-[var(--surface-1)]'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      aiKind === 'ollama' ? 'var(--ok)' : 'var(--text-muted)',
                  }}
                />
                {aiLabel}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] hover:border-[var(--border-strong)] text-xs text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Command palette</span>
              <kbd className="font-mono-data text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)]">
                Ctrl+K
              </kbd>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6">{children}</main>
      </div>

      {/* Mobile bottom 5-item tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface-1)]/95 backdrop-blur-md grid grid-cols-5 h-14"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
                active ? 'text-[var(--signal)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
