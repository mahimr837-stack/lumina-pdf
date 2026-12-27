export type AppView =
  | 'home'
  | 'library'
  | 'reader'
  | 'exams'
  | 'rooms'
  | 'scan'
  | 'humanizer'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | 'sepia';

export type RightPanelTab = 'lumi' | 'highlights' | 'notes' | 'diagrams' | 'notebook' | 'study';

export type DiagramType = 'flowchart' | 'mindmap' | 'sequence' | 'timeline';

export interface AiDiagramRecord {
  id: string;
  docId: string;
  page: number;
  title: string;
  diagramType: DiagramType;
  mermaidCode: string;
  svg: string;
  createdAt: number;
}

export interface MemoryFact {
  id: string;
  text: string;
  createdAt: number;
}

export type ToolbarPresetId =
  | 'everything'
  | 'essentials'
  | 'deep-study'
  | 'speed-reader'
  | 'researcher'
  | 'language-learner'
  | 'minimal';

export type ToolbarToolId =
  | 'document-search'
  | 'pen'
  | 'bookmark-page'
  | 'rotate-pages'
  | 'blank-page'
  | 'page-ocr'
  | 'audio'
  | 'ai-screenshot'
  | 'lens-translate'
  | 'summary'
  | 'study-mode'
  | 'mnemonic'
  | 'knowledge-graph'
  | 'timer'
  | 'auto-explain'
  | 'share'
  | 'export';

export const ALL_TOOLBAR_TOOLS: Array<{ id: ToolbarToolId; label: string }> = [
  { id: 'document-search', label: 'Search document' },
  { id: 'pen', label: 'Annotation tools' },
  { id: 'bookmark-page', label: 'Bookmark page' },
  { id: 'rotate-pages', label: 'Rotate pages' },
  { id: 'blank-page', label: 'Insert blank page' },
  { id: 'page-ocr', label: 'OCR current page' },
  { id: 'audio', label: 'Read aloud' },
  { id: 'ai-screenshot', label: 'Vision screenshot' },
  { id: 'lens-translate', label: 'Lens translator' },
  { id: 'summary', label: 'Whole-PDF summary' },
  { id: 'study-mode', label: 'Study mode' },
  { id: 'mnemonic', label: 'Mnemonics' },
  { id: 'knowledge-graph', label: 'Knowledge graph' },
  { id: 'timer', label: 'Focus timer' },
  { id: 'auto-explain', label: 'Auto-explain settings' },
  { id: 'share', label: 'Share / Room' },
  { id: 'export', label: 'Export' },
];

export const TOOLBAR_PRESETS: Record<
  ToolbarPresetId,
  { label: string; blurb: string; tools: ToolbarToolId[] }
> = {
  everything: {
    label: 'Everything on',
    blurb: 'Show every reader tool in the toolbar.',
    tools: ALL_TOOLBAR_TOOLS.map((t) => t.id),
  },
  essentials: {
    label: 'Essentials',
    blurb: 'Annotate, screenshot to AI, search, study mode, and export.',
    tools: ['document-search', 'pen', 'bookmark-page', 'ai-screenshot', 'study-mode', 'share', 'export'],
  },
  'deep-study': {
    label: 'Deep study',
    blurb: 'Active recall: quizzes, mnemonics, knowledge graph, timer, and annotations.',
    tools: ['pen', 'bookmark-page', 'ai-screenshot', 'study-mode', 'mnemonic', 'knowledge-graph', 'timer', 'export'],
  },
  'speed-reader': {
    label: 'Speed reader',
    blurb: 'Skim fast with whole-PDF summary, read aloud, and bookmarks.',
    tools: ['document-search', 'bookmark-page', 'audio', 'summary', 'export'],
  },
  researcher: {
    label: 'Researcher',
    blurb: 'Search, knowledge graph, page OCR, rotate, blank pages, and export.',
    tools: ['document-search', 'pen', 'bookmark-page', 'rotate-pages', 'blank-page', 'page-ocr', 'summary', 'knowledge-graph', 'share', 'export'],
  },
  'language-learner': {
    label: 'Language learner',
    blurb: 'Lens translator, read aloud, page OCR, explain style, and annotation.',
    tools: ['pen', 'page-ocr', 'audio', 'lens-translate', 'auto-explain', 'export'],
  },
  minimal: {
    label: 'Just reading',
    blurb: 'Distraction-free — only pen and export stay in the toolbar.',
    tools: ['pen', 'export'],
  },
};

export type StudySubTab = 'flashcards' | 'quiz' | 'mnemonics' | 'graph' | 'timer';

export type PaperStyle = 'white' | 'ruled' | 'grid' | 'engineering';

export type AnnotationTool =
  | 'cursor'
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'region-highlight'
  | 'underline'
  | 'strike'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'sticky'
  | 'stamp'
  | 'eraser'
  | 'ai-screenshot';

export interface NormPoint {
  x: number;
  y: number;
}

export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type HighlightKind = 'highlight' | 'underline' | 'strike' | 'region';

export interface HighlightAnnotation {
  id: string;
  docId: string;
  page: number;
  kind: HighlightKind;
  rects: NormRect[];
  text: string;
  color: string;
  opacity: number;
  createdAt: number;
}

export type StrokeKind = 'ink' | 'rect' | 'ellipse' | 'arrow';

export interface StrokeAnnotation {
  id: string;
  docId: string;
  page: number;
  /** Optional blank-page ID or notebook-page ID if drawn on a non-PDF surface */
  surfaceId?: string;
  kind: StrokeKind;
  points?: NormPoint[];
  start?: NormPoint;
  end?: NormPoint;
  color: string;
  strokeWidth: number;
  opacity: number;
  createdAt: number;
}

export interface StickyNoteAnnotation {
  id: string;
  docId: string;
  page: number;
  x: number;
  y: number;
  text: string;
  color: string;
  tags: string[];
  origin: 'user' | 'ai';
  createdAt: number;
}

export interface ImageStampAnnotation {
  id: string;
  docId: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  dataUrl: string;
  label?: string;
  createdAt: number;
}

export interface BlankPageRecord {
  id: string;
  afterPage: number;
  paper: PaperStyle;
  strokes: StrokeAnnotation[];
  createdAt: number;
}

export interface NotebookPageRecord {
  id: string;
  docId: string;
  index: number;
  paper: PaperStyle;
  strokes: StrokeAnnotation[];
  createdAt: number;
}

export interface PdfDocumentRecord {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  pdfBytes: ArrayBuffer;
  extractedTextByPage: Record<number, string>;
  ocrTextByPage: Record<number, string>;
  rotations: Record<number, number>;
  bookmarks: number[];
  blankPages: BlankPageRecord[];
  createdAt: number;
  lastOpenedAt: number;
}

export interface ChatMessage {
  id: string;
  docId: string;
  role: 'user' | 'assistant';
  content: string;
  pageRef?: number;
  citations?: number[];
  imageDataUrl?: string;
  isLocalFallback?: boolean;
  createdAt: number;
}

export interface FlashcardRecord {
  id: string;
  docId: string;
  front: string;
  back: string;
  page?: number;
  createdAt: number;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  page?: number;
}

export interface MnemonicItem {
  id: string;
  concept: string;
  hook: string;
  explanation: string;
  style: string;
  page?: number;
}

export interface GraphNode {
  id: string;
  label: string;
  category: 'concept' | 'term' | 'section';
  page: number;
  weight: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface KnowledgeGraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  generatedAt: number;
}

export interface InkPreset {
  id: string;
  name: string;
  color: string;
  strokeWidth: number;
  opacity: number;
}

export type AiProvider = 'gemini' | 'openai' | 'openrouter' | 'ollama';

export type ExplainStyle = 'concise' | 'detailed' | 'beginner' | 'exam';

export interface AiSettings {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  explainStyle: ExplainStyle;
  targetLanguage: string;
}

export interface AnnotationSnapshot {
  highlights: HighlightAnnotation[];
  strokes: StrokeAnnotation[];
  notes: StickyNoteAnnotation[];
  stamps: ImageStampAnnotation[];
}

export interface StorageStats {
  docCount: number;
  pdfBytes: number;
  highlightsCount: number;
  strokesCount: number;
  notesCount: number;
  stampsCount: number;
  diagramsCount: number;
  notebookPagesCount: number;
  chatsCount: number;
  flashcardsCount: number;
}

export const DEFAULT_HIGHLIGHT_COLORS = [
  '#facc15', // Yellow
  '#4ade80', // Green
  '#60a5fa', // Blue
  '#f472b6', // Pink
  '#fb923c', // Orange
  '#c084fc', // Purple
];

export const DEFAULT_INK_COLORS = [
  '#1f2937', // Slate Black
  '#ef4444', // Red
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#a855f7', // Violet
];

export const DEFAULT_NOTE_COLORS = [
  '#fef08a',
  '#bbf7d0',
  '#bfdbfe',
  '#fbcfe8',
  '#fed7aa',
  '#e9d5ff',
];

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'gemini',
  apiKey: '',
  model: 'gemini-2.5-flash',
  baseUrl: '',
  explainStyle: 'detailed',
  targetLanguage: 'English',
};
