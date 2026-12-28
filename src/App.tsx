import React, { useEffect } from 'react';
import { Download, Menu, Search, X } from 'lucide-react';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { AppSidebar } from './components/layout/AppSidebar';
import { CommandPalette } from './components/layout/CommandPalette';
import { HomeView } from './components/home/HomeView';
import { LibraryView } from './components/library/LibraryView';
import { ReaderView } from './components/reader/ReaderView';
import { ExamsView } from './components/exams/ExamsView';
import { RoomsView } from './components/rooms/RoomsView';
import { ScanOcrView } from './components/scan/ScanOcrView';
import { HumanizerView } from './components/humanizer/HumanizerView';
import { SettingsView } from './components/settings/SettingsView';

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 1.25);
  } catch {
    // ignore audio block
  }
}

export function App() {
  const {
    view,
    toggleSidebar,
    setMobileNavOpen,
    installPrompt,
    setInstallPrompt,
    commandPaletteOpen,
    setCommandPaletteOpen,
    timerRunning,
    timerRemainingSec,
    tickTimer,
    pushToast,
    toasts,
    dismissToast,
  } = useWorkspaceStore();

  // Capture PWA install prompt (Android / Chrome / Edge)
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: string }>;
        }
      );
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, [setInstallPrompt]);

  // Global keyboard shortcuts: Ctrl+\ sidebar, Ctrl+K command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar, commandPaletteOpen, setCommandPaletteOpen]);

  // Global Focus Timer interval
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      tickTimer();
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, tickTimer]);

  // Notify when timer hits 0
  useEffect(() => {
    if (timerRemainingSec === 0 && !timerRunning) {
      playChime();
      pushToast('Focus session complete! Take a short break.', 'success');
    }
  }, [timerRemainingSec, timerRunning]);

  return (
    <div className="h-screen w-screen flex flex-col md:flex-row overflow-hidden" style={{ backgroundColor: 'var(--bg)', color: 'var(--fg)' }}>
      {/* Mobile top bar */}
      <header
        className="no-print md:hidden relative z-30 h-12 px-3 border-b flex items-center gap-2 shrink-0"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
      >
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => setMobileNavOpen(true)}
          className="p-1.5 rounded-lg cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-semibold text-sm flex-1 truncate">Lumina PDF</span>
        {installPrompt && (
          <button
            type="button"
            onClick={async () => {
              await installPrompt.prompt();
              setInstallPrompt(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Download className="w-3.5 h-3.5" /> Install
          </button>
        )}
        <button
          type="button"
          aria-label="Quick search"
          onClick={() => setCommandPaletteOpen(true)}
          className="p-1.5 rounded-lg cursor-pointer"
        >
          <Search className="w-4 h-4" />
        </button>
      </header>

      <AppSidebar />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {view === 'home' && <HomeView />}
        {view === 'library' && <LibraryView />}
        {view === 'reader' && <ReaderView />}
        {view === 'exams' && <ExamsView />}
        {view === 'rooms' && <RoomsView />}
        {view === 'scan' && <ScanOcrView />}
        {view === 'humanizer' && <HumanizerView />}
        {view === 'settings' && <SettingsView />}
      </main>

      <CommandPalette />

      {/* Toasts */}
      <div className="no-print fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="rounded-xl border shadow-lg px-3.5 py-2.5 text-xs font-medium flex items-center gap-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor:
                t.tone === 'error'
                  ? 'var(--danger)'
                  : t.tone === 'success'
                  ? 'var(--success)'
                  : t.tone === 'warning'
                  ? 'var(--warning)'
                  : 'var(--border)',
            }}
          >
            <span className="flex-1">{t.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
