import { create } from 'zustand';
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_HIGHLIGHT_COLORS,
  DEFAULT_INK_COLORS,
  TOOLBAR_PRESETS,
  type AiSettings,
  type AnnotationSnapshot,
  type AnnotationTool,
  type AppView,
  type InkPreset,
  type MemoryFact,
  type RightPanelTab,
  type StudySubTab,
  type ThemeMode,
  type ToolbarPresetId,
  type ToolbarToolId,
} from '../types/workspace';
import { createId } from '../utils/id';

const STORAGE_THEME = 'lumina:theme';
const STORAGE_AI = 'lumina:ai-settings';
const STORAGE_PRESETS = 'lumina:ink-presets';
const STORAGE_CUSTOM_COLORS = 'lumina:custom-colors';
const STORAGE_SIDEBAR = 'lumina:sidebar-collapsed';
const STORAGE_MEMORY = 'lumina:memory-facts';
const STORAGE_TOOLBAR_PRESET = 'lumina:toolbar-preset';
const STORAGE_ENABLED_TOOLS = 'lumina:enabled-tools';
const STORAGE_PDF_INVERT = 'lumina:pdf-invert';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

const DEFAULT_INK_PRESETS: InkPreset[] = [
  { id: 'preset-fine-black', name: 'Fine Black', color: '#1f2937', strokeWidth: 1, opacity: 1 },
  { id: 'preset-red-pen', name: 'Red Mark', color: '#ef4444', strokeWidth: 2, opacity: 1 },
  { id: 'preset-blue-note', name: 'Blue Ink', color: '#3b82f6', strokeWidth: 2, opacity: 0.95 },
  { id: 'preset-marker-gold', name: 'Gold Marker', color: '#f59e0b', strokeWidth: 6, opacity: 0.45 },
];

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface WorkspaceState {
  // Navigation
  view: AppView;
  setView: (view: AppView) => void;
  activeDocId: string | null;
  openDocument: (docId: string, page?: number) => void;
  closeDocument: () => void;

  // Reader state
  currentPage: number;
  setCurrentPage: (page: number) => void;
  jumpRequest: { page: number; highlightId?: string; noteId?: string; nonce: number } | null;
  requestJump: (page: number, opts?: { highlightId?: string; noteId?: string }) => void;
  clearJumpRequest: () => void;
  zoom: number;
  setZoom: (zoom: number) => void;
  fitWidthTick: number;
  triggerFitWidth: () => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  installPrompt: { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null;
  setInstallPrompt: (ev: { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null) => void;
  rightPanelOpen: boolean;
  setRightPanelOpen: (open: boolean) => void;
  rightTab: RightPanelTab;
  setRightTab: (tab: RightPanelTab) => void;
  studySubTab: StudySubTab;
  setStudySubTab: (tab: StudySubTab) => void;
  annotationBarOpen: boolean;
  setAnnotationBarOpen: (open: boolean) => void;
  searchBarOpen: boolean;
  setSearchBarOpen: (open: boolean) => void;

  // Annotation tool settings
  activeTool: AnnotationTool;
  setActiveTool: (tool: AnnotationTool) => void;
  inkColor: string;
  setInkColor: (color: string) => void;
  highlightColor: string;
  setHighlightColor: (color: string) => void;
  strokeWidth: number;
  setStrokeWidth: (w: number) => void;
  opacity: number;
  setOpacity: (opacity: number) => void;
  customColors: string[];
  addCustomColor: (color: string) => void;
  removeCustomColor: (color: string) => void;
  savedInkPresets: InkPreset[];
  saveInkPreset: (name: string) => void;
  deleteInkPreset: (id: string) => void;
  applyInkPreset: (preset: InkPreset) => void;

  // Undo / Redo per doc
  undoStacks: Record<string, AnnotationSnapshot[]>;
  redoStacks: Record<string, AnnotationSnapshot[]>;
  pushUndoSnapshot: (docId: string, snap: AnnotationSnapshot) => void;
  popUndoSnapshot: (docId: string, current: AnnotationSnapshot) => AnnotationSnapshot | null;
  popRedoSnapshot: (docId: string, current: AnnotationSnapshot) => AnnotationSnapshot | null;
  clearHistory: (docId: string) => void;

  // Modals / prompts
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  leftOutlineOpen: boolean;
  setLeftOutlineOpen: (open: boolean) => void;
  pdfInvert: boolean;
  setPdfInvert: (invert: boolean) => void;
  pageLayout: 'scroll' | 'single';
  setPageLayout: (layout: 'scroll' | 'single') => void;
  shareModalOpen: boolean;
  setShareModalOpen: (open: boolean) => void;
  exportModalOpen: boolean;
  setExportModalOpen: (open: boolean) => void;
  lensModalOpen: boolean;
  setLensModalOpen: (open: boolean) => void;
  autoExplainModalOpen: boolean;
  setAutoExplainModalOpen: (open: boolean) => void;
  activeRoomCode: string | null;
  activeRoomRole: 'host' | 'guest';
  setActiveRoomCode: (code: string | null, role?: 'host' | 'guest') => void;
  pendingLumiPrompt: { text: string; imageDataUrl?: string; page?: number; nonce: number } | null;
  sendPromptToLumi: (text: string, opts?: { imageDataUrl?: string; page?: number }) => void;
  clearPendingLumiPrompt: () => void;

  // Memory facts & Toolbar customization
  memoryFacts: MemoryFact[];
  addMemoryFact: (text: string) => void;
  deleteMemoryFact: (id: string) => void;
  toolbarPreset: ToolbarPresetId;
  enabledTools: ToolbarToolId[];
  applyToolbarPreset: (preset: ToolbarPresetId) => void;
  toggleToolbarTool: (tool: ToolbarToolId) => void;

  // Theme & AI settings
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  aiSettings: AiSettings;
  updateAiSettings: (patch: Partial<AiSettings>) => void;

  // Focus timer (Pomodoro)
  timerPresetMinutes: number;
  timerRemainingSec: number;
  timerRunning: boolean;
  setTimerPreset: (minutes: number) => void;
  toggleTimer: () => void;
  resetTimer: () => void;
  tickTimer: () => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const initialTheme = (localStorage.getItem(STORAGE_THEME) as ThemeMode) || 'light';
if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('data-theme', initialTheme);
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  view: 'home',
  setView: (view) => set({ view }),
  activeDocId: null,
  openDocument: (docId, page = 1) =>
    set({
      activeDocId: docId,
      currentPage: page,
      jumpRequest: null,
      view: 'reader',
      searchBarOpen: false,
    }),
  closeDocument: () => set({ view: 'library', activeDocId: null, jumpRequest: null }),

  currentPage: 1,
  setCurrentPage: (page) => set({ currentPage: Math.max(1, page) }),
  jumpRequest: null,
  requestJump: (page, opts) =>
    set({
      currentPage: Math.max(1, page),
      jumpRequest: {
        page: Math.max(1, page),
        highlightId: opts?.highlightId,
        noteId: opts?.noteId,
        nonce: Date.now() + Math.random(),
      },
    }),
  clearJumpRequest: () => set({ jumpRequest: null }),
  zoom: 1.15,
  setZoom: (zoom) => set({ zoom: Math.max(0.4, Math.min(3.5, Number(zoom.toFixed(2)))) }),
  fitWidthTick: 0,
  triggerFitWidth: () => set((s) => ({ fitWidthTick: s.fitWidthTick + 1 })),
  sidebarCollapsed: localStorage.getItem(STORAGE_SIDEBAR) === '1',
  toggleSidebar: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      localStorage.setItem(STORAGE_SIDEBAR, next ? '1' : '0');
      return { sidebarCollapsed: next };
    }),
  mobileNavOpen: false,
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  installPrompt: null,
  setInstallPrompt: (ev) => set({ installPrompt: ev }),
  rightPanelOpen: typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  rightTab: 'lumi',
  setRightTab: (tab) => set({ rightTab: tab, rightPanelOpen: true }),
  studySubTab: 'flashcards',
  setStudySubTab: (tab) => set({ studySubTab: tab, rightTab: 'study', rightPanelOpen: true }),
  annotationBarOpen: false,
  setAnnotationBarOpen: (open) => set({ annotationBarOpen: open }),
  searchBarOpen: false,
  setSearchBarOpen: (open) => set({ searchBarOpen: open }),

  activeTool: 'cursor',
  setActiveTool: (tool) => set({ activeTool: tool }),
  inkColor: '#ef4444',
  setInkColor: (color) => set({ inkColor: color }),
  highlightColor: '#facc15',
  setHighlightColor: (color) => set({ highlightColor: color }),
  strokeWidth: 2,
  setStrokeWidth: (w) => set({ strokeWidth: w }),
  opacity: 0.9,
  setOpacity: (opacity) => set({ opacity: Math.max(0.05, Math.min(1, opacity)) }),
  customColors: readJson<string[]>(STORAGE_CUSTOM_COLORS, []),
  addCustomColor: (color) =>
    set((s) => {
      const normalized = color.trim().toLowerCase();
      const presets = [...DEFAULT_INK_COLORS, ...DEFAULT_HIGHLIGHT_COLORS].map((c) => c.toLowerCase());
      if (
        !normalized ||
        presets.includes(normalized) ||
        s.customColors.some((c) => c.toLowerCase() === normalized)
      ) {
        return s;
      }
      const next = [...s.customColors, normalized].slice(-12);
      writeJson(STORAGE_CUSTOM_COLORS, next);
      return { customColors: next };
    }),
  removeCustomColor: (color) =>
    set((s) => {
      const next = s.customColors.filter((c) => c !== color);
      writeJson(STORAGE_CUSTOM_COLORS, next);
      return { customColors: next };
    }),
  savedInkPresets: readJson<InkPreset[]>(STORAGE_PRESETS, DEFAULT_INK_PRESETS),
  saveInkPreset: (name) =>
    set((s) => {
      const preset: InkPreset = {
        id: createId('ink'),
        name: name.trim() || `Ink ${s.savedInkPresets.length + 1}`,
        color: s.inkColor,
        strokeWidth: s.strokeWidth,
        opacity: s.opacity,
      };
      const next = [...s.savedInkPresets, preset];
      writeJson(STORAGE_PRESETS, next);
      return { savedInkPresets: next };
    }),
  deleteInkPreset: (id) =>
    set((s) => {
      const next = s.savedInkPresets.filter((p) => p.id !== id);
      writeJson(STORAGE_PRESETS, next);
      return { savedInkPresets: next };
    }),
  applyInkPreset: (preset) =>
    set({
      inkColor: preset.color,
      strokeWidth: preset.strokeWidth,
      opacity: preset.opacity,
      activeTool: 'pen',
    }),

  undoStacks: {},
  redoStacks: {},
  pushUndoSnapshot: (docId, snap) =>
    set((s) => {
      const stack = s.undoStacks[docId] ?? [];
      return {
        undoStacks: { ...s.undoStacks, [docId]: [...stack.slice(-49), snap] },
        redoStacks: { ...s.redoStacks, [docId]: [] },
      };
    }),
  popUndoSnapshot: (docId, current) => {
    const stack = get().undoStacks[docId] ?? [];
    if (!stack.length) return null;
    const prev = stack[stack.length - 1];
    const redo = get().redoStacks[docId] ?? [];
    set((s) => ({
      undoStacks: { ...s.undoStacks, [docId]: stack.slice(0, -1) },
      redoStacks: { ...s.redoStacks, [docId]: [...redo.slice(-49), current] },
    }));
    return prev;
  },
  popRedoSnapshot: (docId, current) => {
    const redo = get().redoStacks[docId] ?? [];
    if (!redo.length) return null;
    const next = redo[redo.length - 1];
    const undo = get().undoStacks[docId] ?? [];
    set((s) => ({
      redoStacks: { ...s.redoStacks, [docId]: redo.slice(0, -1) },
      undoStacks: { ...s.undoStacks, [docId]: [...undo.slice(-49), current] },
    }));
    return next;
  },
  clearHistory: (docId) =>
    set((s) => ({
      undoStacks: { ...s.undoStacks, [docId]: [] },
      redoStacks: { ...s.redoStacks, [docId]: [] },
    })),

  commandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  leftOutlineOpen: false,
  setLeftOutlineOpen: (open) => set({ leftOutlineOpen: open }),
  pdfInvert: localStorage.getItem(STORAGE_PDF_INVERT) === '1',
  setPdfInvert: (invert) => {
    localStorage.setItem(STORAGE_PDF_INVERT, invert ? '1' : '0');
    set({ pdfInvert: invert });
  },
  pageLayout: 'scroll',
  setPageLayout: (layout) => set({ pageLayout: layout }),
  shareModalOpen: false,
  setShareModalOpen: (open) => set({ shareModalOpen: open }),
  exportModalOpen: false,
  setExportModalOpen: (open) => set({ exportModalOpen: open }),
  lensModalOpen: false,
  setLensModalOpen: (open) => set({ lensModalOpen: open }),
  autoExplainModalOpen: false,
  setAutoExplainModalOpen: (open) => set({ autoExplainModalOpen: open }),
  activeRoomCode: null,
  activeRoomRole: 'host',
  setActiveRoomCode: (code, role = 'host') =>
    set({ activeRoomCode: code, activeRoomRole: role }),
  pendingLumiPrompt: null,
  sendPromptToLumi: (text, opts) =>
    set({
      rightTab: 'lumi',
      rightPanelOpen: true,
      pendingLumiPrompt: {
        text,
        imageDataUrl: opts?.imageDataUrl,
        page: opts?.page,
        nonce: Date.now() + Math.random(),
      },
    }),
  clearPendingLumiPrompt: () => set({ pendingLumiPrompt: null }),

  memoryFacts: readJson<MemoryFact[]>(STORAGE_MEMORY, []),
  addMemoryFact: (text) =>
    set((s) => {
      const clean = text.trim();
      if (!clean) return s;
      const next = [...s.memoryFacts, { id: createId('mem'), text: clean, createdAt: Date.now() }];
      writeJson(STORAGE_MEMORY, next);
      return { memoryFacts: next };
    }),
  deleteMemoryFact: (id) =>
    set((s) => {
      const next = s.memoryFacts.filter((m) => m.id !== id);
      writeJson(STORAGE_MEMORY, next);
      return { memoryFacts: next };
    }),
  toolbarPreset: (localStorage.getItem(STORAGE_TOOLBAR_PRESET) as ToolbarPresetId) || 'everything',
  enabledTools: readJson<ToolbarToolId[]>(
    STORAGE_ENABLED_TOOLS,
    TOOLBAR_PRESETS.everything.tools
  ),
  applyToolbarPreset: (preset) => {
    const tools = [...TOOLBAR_PRESETS[preset].tools];
    localStorage.setItem(STORAGE_TOOLBAR_PRESET, preset);
    writeJson(STORAGE_ENABLED_TOOLS, tools);
    set({ toolbarPreset: preset, enabledTools: tools });
  },
  toggleToolbarTool: (tool) =>
    set((s) => {
      const exists = s.enabledTools.includes(tool);
      const next = exists
        ? s.enabledTools.filter((t) => t !== tool)
        : [...s.enabledTools, tool];
      writeJson(STORAGE_ENABLED_TOOLS, next);
      return { enabledTools: next };
    }),

  theme: initialTheme,
  setTheme: (theme) => {
    localStorage.setItem(STORAGE_THEME, theme);
    document.documentElement.setAttribute('data-theme', theme);
    set({ theme });
  },
  aiSettings: {
    ...DEFAULT_AI_SETTINGS,
    ...readJson<Partial<AiSettings>>(STORAGE_AI, {}),
  },
  updateAiSettings: (patch) =>
    set((s) => {
      const next = { ...s.aiSettings, ...patch };
      writeJson(STORAGE_AI, next);
      return { aiSettings: next };
    }),

  timerPresetMinutes: 25,
  timerRemainingSec: 25 * 60,
  timerRunning: false,
  setTimerPreset: (minutes) =>
    set({
      timerPresetMinutes: minutes,
      timerRemainingSec: minutes * 60,
      timerRunning: false,
    }),
  toggleTimer: () => set((s) => ({ timerRunning: !s.timerRunning })),
  resetTimer: () =>
    set((s) => ({ timerRemainingSec: s.timerPresetMinutes * 60, timerRunning: false })),
  tickTimer: () =>
    set((s) => {
      if (!s.timerRunning) return s;
      if (s.timerRemainingSec <= 1) {
        return { timerRemainingSec: 0, timerRunning: false };
      }
      return { timerRemainingSec: s.timerRemainingSec - 1 };
    }),

  toasts: [],
  pushToast: (text, tone = 'info') => {
    const id = createId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3600);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
