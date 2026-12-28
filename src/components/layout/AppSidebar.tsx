import React from 'react';
import {
  BookOpen,
  Download,
  FileText,
  GraduationCap,
  Home,
  Library,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ScanText,
  Search,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { AppView, ThemeMode } from '../../types/workspace';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'exams', label: 'Exams', icon: GraduationCap },
  { id: 'rooms', label: 'Study Rooms', icon: Users },
  { id: 'scan', label: 'Scan OCR', icon: ScanText },
  { id: 'humanizer', label: 'Humanizer', icon: Wand2 },
];

export const AppSidebar: React.FC = () => {
  const {
    view,
    setView,
    activeDocId,
    sidebarCollapsed,
    toggleSidebar,
    mobileNavOpen,
    setMobileNavOpen,
    installPrompt,
    setInstallPrompt,
    theme,
    setTheme,
    timerRunning,
    timerRemainingSec,
    setStudySubTab,
    setCommandPaletteOpen,
  } = useWorkspaceStore();

  const nextTheme: Record<ThemeMode, ThemeMode> = {
    light: 'dark',
    dark: 'sepia',
    sepia: 'light',
  };

  const mins = Math.floor(timerRemainingSec / 60);
  const secs = timerRemainingSec % 60;

  const handleNav = (id: AppView) => {
    setView(id);
    setMobileNavOpen(false);
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  return (
    <>
      {mobileNavOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-40 bg-black/45"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside
        className={`no-print flex flex-col shrink-0 border-r transition-all duration-200 select-none fixed inset-y-0 left-0 z-50 md:static md:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarCollapsed ? 'md:w-16 w-64' : 'w-64 md:w-60'}`}
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Brand */}
        <div className="h-14 flex items-center justify-between gap-2 px-3.5 border-b" style={{ borderColor: 'var(--border)' }}>
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            title="Lumina PDF Home"
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <BookOpen className="w-4 h-4" />
            </div>
            {(!sidebarCollapsed || mobileNavOpen) && (
              <div className="min-w-0 text-left">
                <div className="font-semibold text-sm leading-tight truncate">Lumina PDF</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                  AI Study Workspace
                </div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="md:hidden p-1.5 rounded-lg cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

      {/* Nav */}
      <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            setCommandPaletteOpen(true);
            setMobileNavOpen(false);
          }}
          title="Command palette (Ctrl+K)"
          className="w-full flex items-center gap-2 px-2.5 py-2 mb-1.5 rounded-lg border text-xs transition cursor-pointer"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--border)',
            color: 'var(--fg-muted)',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          {(!sidebarCollapsed || mobileNavOpen) && (
            <>
              <span className="flex-1 text-left truncate">Quick jump...</span>
              <kbd className="px-1 py-0.5 rounded text-[10px] border" style={{ borderColor: 'var(--border)' }}>
                Ctrl+K
              </kbd>
            </>
          )}
        </button>

        {(!sidebarCollapsed || mobileNavOpen) && (
          <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
            Workspace
          </div>
        )}
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNav(id)}
              title={label}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--fg)',
              }}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {(!sidebarCollapsed || mobileNavOpen) && <span className="truncate">{label}</span>}
            </button>
          );
        })}

        {activeDocId && (
          <button
            type="button"
            onClick={() => handleNav('reader')}
            title="Active Reader"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer mt-2"
            style={{
              backgroundColor: view === 'reader' ? 'var(--accent-soft)' : 'transparent',
              color: view === 'reader' ? 'var(--accent)' : 'var(--fg)',
              border: '1px dashed var(--border)',
            }}
          >
            <FileText className="w-4 h-4 shrink-0" />
            {(!sidebarCollapsed || mobileNavOpen) && <span className="truncate">Active PDF Reader</span>}
          </button>
        )}

        {installPrompt && (
          <button
            type="button"
            onClick={handleInstall}
            title="Install Lumina PDF App"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer mt-2"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Download className="w-4 h-4 shrink-0" />
            {(!sidebarCollapsed || mobileNavOpen) && <span className="truncate">Install App</span>}
          </button>
        )}

        {timerRunning && (
          <button
            type="button"
            onClick={() => {
              if (activeDocId) {
                setView('reader');
                setStudySubTab('timer');
                setMobileNavOpen(false);
              }
            }}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-mono font-semibold mt-3 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            title="Focus Timer running"
          >
            <Timer className="w-4 h-4 shrink-0 animate-pulse" />
            {(!sidebarCollapsed || mobileNavOpen) && (
              <span>
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')} Focus
              </span>
            )}
          </button>
        )}
      </nav>

      {/* Bottom controls */}
      <div className="p-2 border-t space-y-1" style={{ borderColor: 'var(--border)' }}>
        <button
          type="button"
          onClick={() => setTheme(nextTheme[theme])}
          title={`Switch theme (current: ${theme})`}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors cursor-pointer hover:opacity-85"
          style={{ color: 'var(--fg-muted)' }}
        >
          {theme === 'light' ? (
            <Sun className="w-4 h-4 shrink-0" />
          ) : theme === 'dark' ? (
            <Moon className="w-4 h-4 shrink-0" />
          ) : (
            <Sparkles className="w-4 h-4 shrink-0" />
          )}
          {(!sidebarCollapsed || mobileNavOpen) && <span className="capitalize">Theme: {theme}</span>}
        </button>

        <button
          type="button"
          onClick={() => handleNav('settings')}
          title="Settings"
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer"
          style={{
            backgroundColor: view === 'settings' ? 'var(--accent-soft)' : 'transparent',
            color: view === 'settings' ? 'var(--accent)' : 'var(--fg)',
          }}
        >
          <Settings className="w-4 h-4 shrink-0" />
          {(!sidebarCollapsed || mobileNavOpen) && <span>Settings</span>}
        </button>

        <button
          type="button"
          onClick={toggleSidebar}
          title="Collapse sidebar (Ctrl+\)"
          className="hidden md:flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer"
          style={{ color: 'var(--fg-muted)' }}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left">Collapse</span>
              <kbd className="px-1.5 py-0.5 rounded text-[10px] border" style={{ borderColor: 'var(--border)' }}>
                Ctrl+\
              </kbd>
            </>
          )}
        </button>
      </div>
    </aside>
    </>
  );
};
