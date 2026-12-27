import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  FileText,
  GraduationCap,
  Home,
  Languages,
  Library,
  Moon,
  Network,
  PanelLeft,
  PenLine,
  ScanText,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { getAllDocuments } from '../../db/database';
import type { PdfDocumentRecord } from '../../types/workspace';

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    setView,
    openDocument,
    activeDocId,
    setTheme,
    setAnnotationBarOpen,
    setExportModalOpen,
    setLensModalOpen,
    setSearchBarOpen,
    setStudySubTab,
    setLeftOutlineOpen,
    leftOutlineOpen,
    pdfInvert,
    setPdfInvert,
    pageLayout,
    setPageLayout,
    setRightTab,
  } = useWorkspaceStore();

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [docs, setDocs] = useState<PdfDocumentRecord[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    setQuery('');
    setActiveIdx(0);
    getAllDocuments().then(setDocs).catch(() => {});
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [commandPaletteOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    const close = () => setCommandPaletteOpen(false);
    const list: PaletteAction[] = [
      { id: 'nav-home', group: 'Navigate', label: 'Go to Home', icon: Home, run: () => { setView('home'); close(); } },
      { id: 'nav-library', group: 'Navigate', label: 'Go to Library', icon: Library, run: () => { setView('library'); close(); } },
      { id: 'nav-exams', group: 'Navigate', label: 'Go to Mock Exams', icon: GraduationCap, run: () => { setView('exams'); close(); } },
      { id: 'nav-rooms', group: 'Navigate', label: 'Go to Study Rooms', icon: Users, run: () => { setView('rooms'); close(); } },
      { id: 'nav-scan', group: 'Navigate', label: 'Go to Scan Image (OCR)', icon: ScanText, run: () => { setView('scan'); close(); } },
      { id: 'nav-humanizer', group: 'Navigate', label: 'Go to Humanizer', icon: Wand2, run: () => { setView('humanizer'); close(); } },
      { id: 'nav-settings', group: 'Navigate', label: 'Go to Settings', icon: Settings, run: () => { setView('settings'); close(); } },

      { id: 'theme-light', group: 'Theme', label: 'Switch to Light theme', icon: Sun, run: () => { setTheme('light'); close(); } },
      { id: 'theme-dark', group: 'Theme', label: 'Switch to Dark theme', icon: Moon, run: () => { setTheme('dark'); close(); } },
      { id: 'theme-sepia', group: 'Theme', label: 'Switch to Sepia theme', icon: Sparkles, run: () => { setTheme('sepia'); close(); } },
    ];

    if (activeDocId) {
      list.push(
        { id: 'r-annotate', group: 'Reader', label: 'Toggle Annotation Tools', icon: PenLine, run: () => { setView('reader'); setAnnotationBarOpen(true); close(); } },
        { id: 'r-outline', group: 'Reader', label: leftOutlineOpen ? 'Hide Pages & Outline' : 'Show Pages & Outline', icon: PanelLeft, run: () => { setView('reader'); setLeftOutlineOpen(!leftOutlineOpen); close(); } },
        { id: 'r-search', group: 'Reader', label: 'Search inside PDF', hint: 'Ctrl+F', icon: Search, run: () => { setView('reader'); setSearchBarOpen(true); close(); } },
        { id: 'r-invert', group: 'Reader', label: pdfInvert ? 'Disable Dark PDF Invert' : 'Enable Dark PDF Invert', icon: Moon, run: () => { setPdfInvert(!pdfInvert); close(); } },
        { id: 'r-layout', group: 'Reader', label: pageLayout === 'scroll' ? 'Switch to Single-Page View' : 'Switch to Continuous Scroll', icon: BookOpen, run: () => { setPageLayout(pageLayout === 'scroll' ? 'single' : 'scroll'); close(); } },
        { id: 'r-translate', group: 'Reader', label: 'Open Lens Translator', icon: Languages, run: () => { setView('reader'); setLensModalOpen(true); close(); } },
        { id: 'r-diagrams', group: 'Reader', label: 'Open AI Diagrams (Mermaid)', icon: Sparkles, run: () => { setView('reader'); setRightTab('diagrams'); close(); } },
        { id: 'r-graph', group: 'Reader', label: 'Open Knowledge Graph', icon: Network, run: () => { setView('reader'); setStudySubTab('graph'); close(); } },
        { id: 'r-export', group: 'Reader', label: 'Export PDF / .lpdf / Markdown / ZIP', icon: Download, run: () => { setView('reader'); setExportModalOpen(true); close(); } }
      );
    }

    for (const d of docs.slice(0, 10)) {
      list.push({
        id: `doc-${d.id}`,
        group: 'Documents',
        label: d.title,
        hint: `${d.pageCount}p`,
        icon: FileText,
        run: () => {
          openDocument(d.id, 1);
          close();
        },
      });
    }

    return list;
  }, [activeDocId, docs, leftOutlineOpen, pdfInvert, pageLayout]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.hint || '').toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!commandPaletteOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setCommandPaletteOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      filtered[activeIdx].run();
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[70] bg-black/50 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] p-4"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[68vh]"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--fg-muted)' }} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a command or search documents..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={handleKeyDown}
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(false)}
            aria-label="Close command palette"
            className="p-1 rounded hover:opacity-75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--fg-muted)' }}>
              No matching commands.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={item.run}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm cursor-pointer transition"
                  style={{
                    backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                    color: selected ? 'var(--accent)' : 'var(--fg)',
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-85" />
                  <span className="flex-1 truncate font-medium">{item.label}</span>
                  <span className="text-[10px] uppercase tracking-wider opacity-60">
                    {item.hint || item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
