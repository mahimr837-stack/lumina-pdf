import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Brain,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Eraser,
  FilePlus2,
  Highlighter,
  ImagePlus,
  Languages,
  Lightbulb,
  Loader2,
  Maximize2,
  Minus,
  Moon,
  MousePointer2,
  Network,
  Palette,
  PanelLeft,
  PenLine,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  ScanEye,
  ScanText,
  ScrollText,
  Search,
  Settings2,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Strikethrough,
  Timer,
  Trash2,
  Underline,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  DEFAULT_HIGHLIGHT_COLORS,
  DEFAULT_INK_COLORS,
  type AnnotationTool,
  type PaperStyle,
  type PdfDocumentRecord,
  type ToolbarToolId,
} from '../../types/workspace';

interface ReaderToolbarProps {
  doc: PdfDocumentRecord;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRotatePage: (delta: number) => void;
  onToggleBookmark: () => void;
  onInsertBlankPage: (paper: PaperStyle) => void;
  onStampImageSelected: (dataUrl: string) => void;
  isSpeaking: boolean;
  onToggleReadAloud: () => void;
  onSummarizePdf: () => void;
  onOpenRoomShare: () => void;
  isOcrBusy: boolean;
  onOcrCurrentPage: () => void;
}

export const ReaderToolbar: React.FC<ReaderToolbarProps> = ({
  doc,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onRotatePage,
  onToggleBookmark,
  onInsertBlankPage,
  onStampImageSelected,
  isSpeaking,
  onToggleReadAloud,
  onSummarizePdf,
  onOpenRoomShare,
  isOcrBusy,
  onOcrCurrentPage,
}) => {
  const {
    closeDocument,
    currentPage,
    requestJump,
    zoom,
    setZoom,
    triggerFitWidth,
    leftOutlineOpen,
    setLeftOutlineOpen,
    pdfInvert,
    setPdfInvert,
    pageLayout,
    setPageLayout,
    enabledTools,
    searchBarOpen,
    setSearchBarOpen,
    annotationBarOpen,
    setAnnotationBarOpen,
    activeTool,
    setActiveTool,
    inkColor,
    setInkColor,
    highlightColor,
    setHighlightColor,
    strokeWidth,
    setStrokeWidth,
    opacity,
    setOpacity,
    customColors,
    addCustomColor,
    removeCustomColor,
    savedInkPresets,
    saveInkPreset,
    deleteInkPreset,
    applyInkPreset,
    setExportModalOpen,
    setLensModalOpen,
    setAutoExplainModalOpen,
    setStudySubTab,
    rightPanelOpen,
    setRightPanelOpen,
    activeRoomCode,
  } = useWorkspaceStore();

  const [pageInput, setPageInput] = useState(String(currentPage));
  const [moreOpen, setMoreOpen] = useState(false);
  const [blankMenuOpen, setBlankMenuOpen] = useState(false);
  const [blankMenuPos, setBlankMenuPos] = useState<{ top: number; left: number }>({ top: 96, left: 16 });
  const [moreMenuTop, setMoreMenuTop] = useState<number>(96);
  const [presetName, setPresetName] = useState('');
  const [newColor, setNewColor] = useState('#0ea5e9');
  const stampInputRef = useRef<HTMLInputElement>(null);
  const blankTriggerRef = useRef<HTMLButtonElement>(null);
  const blankMenuRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const updateBlankMenuPos = () => {
    const rect = blankTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 176;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
    const top = Math.max(8, Math.min(window.innerHeight - 190, rect.bottom + 4));
    setBlankMenuPos({ top, left });
  };

  const updateMoreMenuTop = () => {
    const rect = moreTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMoreMenuTop(Math.max(48, Math.min(window.innerHeight - 220, rect.bottom + 6)));
  };

  useEffect(() => {
    if (!blankMenuOpen && !moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        blankMenuOpen &&
        !blankMenuRef.current?.contains(target) &&
        !blankTriggerRef.current?.contains(target)
      ) {
        setBlankMenuOpen(false);
      }
      if (
        moreOpen &&
        !moreMenuRef.current?.contains(target) &&
        !moreTriggerRef.current?.contains(target)
      ) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBlankMenuOpen(false);
        setMoreOpen(false);
      }
    };
    const onViewportChange = () => {
      if (blankMenuOpen) updateBlankMenuPos();
      if (moreOpen) updateMoreMenuTop();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
    };
  }, [blankMenuOpen, moreOpen]);

  const hasTool = (id: ToolbarToolId) => enabledTools.includes(id);

  const isBookmarked = doc.bookmarks?.includes(currentPage);
  const isInkTool =
    activeTool === 'pen' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'arrow';
  const currentColor = isInkTool ? inkColor : highlightColor;
  const palette = isInkTool ? DEFAULT_INK_COLORS : DEFAULT_HIGHLIGHT_COLORS;

  const jumpTo = (page: number) => {
    const clamped = Math.max(1, Math.min(doc.pageCount, page));
    requestJump(clamped);
    setPageInput(String(clamped));
  };

  const commitPageInput = () => {
    const num = parseInt(pageInput, 10);
    if (!Number.isNaN(num)) {
      jumpTo(num);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleToolClick = (tool: AnnotationTool) => {
    if (tool === 'stamp') {
      stampInputRef.current?.click();
      setActiveTool('stamp');
      return;
    }
    setActiveTool(tool);
  };

  const iconBtn = (active = false) =>
    `inline-flex items-center justify-center h-8 min-w-8 px-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 disabled:opacity-35 ${
      active ? 'shadow-sm' : 'hover:opacity-80'
    }`;

  const iconBtnStyle = (active = false): React.CSSProperties => ({
    backgroundColor: active ? 'var(--accent)' : 'transparent',
    color: active ? 'var(--accent-fg)' : 'var(--fg)',
  });

  const subTools: Array<{ id: AnnotationTool; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'select', label: 'Select & move', icon: MousePointer2 },
    { id: 'pen', label: 'Pen', icon: PenLine },
    { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
    { id: 'region-highlight', label: 'Region highlight', icon: ScanEye },
    { id: 'underline', label: 'Underline', icon: Underline },
    { id: 'strike', label: 'Strikethrough', icon: Strikethrough },
    { id: 'rect', label: 'Rectangle', icon: Square },
    { id: 'ellipse', label: 'Ellipse', icon: Circle },
    { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
    { id: 'sticky', label: 'Sticky note', icon: StickyNote },
    { id: 'stamp', label: 'Image stamp', icon: ImagePlus },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
  ];

  return (
    <div className="no-print shrink-0 border-b z-30" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}>
      {/* Main toolbar */}
      <div className="h-12 px-2 flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={closeDocument}
          title="Back to Library"
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-label="Pages and outline"
          title="Thumbnails, Outline & Bookmarks"
          onClick={() => setLeftOutlineOpen(!leftOutlineOpen)}
          className={iconBtn(leftOutlineOpen)}
          style={iconBtnStyle(leftOutlineOpen)}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="hidden sm:block max-w-[130px] truncate text-sm font-semibold px-1 shrink-0" title={doc.title}>
          {doc.title}
        </div>

        <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

        {/* Pagination */}
        <button
          type="button"
          aria-label="Previous page"
          disabled={currentPage <= 1}
          onClick={() => jumpTo(currentPage - 1)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-1 text-xs shrink-0 whitespace-nowrap">
          <input
            aria-label="Current page"
            type="text"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={commitPageInput}
            onKeyDown={(e) => e.key === 'Enter' && commitPageInput()}
            className="w-10 h-7 text-center rounded-md border text-xs font-medium outline-none shrink-0"
            style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
          />
          <span className="shrink-0 whitespace-nowrap" style={{ color: 'var(--fg-muted)' }}>/ {doc.pageCount}</span>
        </div>
        <button
          type="button"
          aria-label="Next page"
          disabled={currentPage >= doc.pageCount}
          onClick={() => jumpTo(currentPage + 1)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

        {/* Zoom */}
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out (−)"
          onClick={() => setZoom(zoom - 0.15)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono w-10 text-center select-none shrink-0 whitespace-nowrap">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in (+)"
          onClick={() => setZoom(zoom + 0.15)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Fit width"
          title="Fit width"
          onClick={triggerFitWidth}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Toggle single page view"
          title={pageLayout === 'scroll' ? 'Switch to single-page view' : 'Switch to continuous scroll'}
          onClick={() => setPageLayout(pageLayout === 'scroll' ? 'single' : 'scroll')}
          className={iconBtn(pageLayout === 'single')}
          style={iconBtnStyle(pageLayout === 'single')}
        >
          <ScrollText className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Invert PDF dark mode"
          title={pdfInvert ? 'Disable dark PDF invert filter' : 'Enable dark PDF invert filter'}
          onClick={() => setPdfInvert(!pdfInvert)}
          className={iconBtn(pdfInvert)}
          style={iconBtnStyle(pdfInvert)}
        >
          <Moon className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

        {/* Core tools */}
        {hasTool('document-search') && (
        <button
          type="button"
          aria-label="Search document"
          title="Search document (Ctrl+F)"
          onClick={() => setSearchBarOpen(!searchBarOpen)}
          className={iconBtn(searchBarOpen)}
          style={iconBtnStyle(searchBarOpen)}
        >
          <Search className="w-4 h-4" />
        </button>
        )}

        {hasTool('pen') && (
        <button
          type="button"
          aria-label="Annotation tools"
          title="Annotation tools (Pen, Highlighter, Shapes, Sticky, Stamp, Eraser)"
          onClick={() => {
            const next = !annotationBarOpen;
            setAnnotationBarOpen(next);
            if (!next) setActiveTool('cursor');
            else if (activeTool === 'cursor') setActiveTool('pen');
          }}
          className={`${iconBtn(annotationBarOpen)} gap-1.5 px-2.5`}
          style={iconBtnStyle(annotationBarOpen)}
        >
          <PenLine className="w-4 h-4" />
          <span className="hidden xl:inline">Annotate</span>
        </button>
        )}

        {hasTool('bookmark-page') && (
        <button
          type="button"
          aria-label="Bookmark page"
          title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
          onClick={onToggleBookmark}
          className={iconBtn(isBookmarked)}
          style={iconBtnStyle(isBookmarked)}
        >
          <Bookmark className="w-4 h-4" />
        </button>
        )}

        {hasTool('rotate-pages') && (
        <>
        <button
          type="button"
          aria-label="Rotate page left"
          title="Rotate left 90° (Q or [)"
          onClick={() => onRotatePage(-90)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Rotate page right"
          title="Rotate right 90° (E or ])"
          onClick={() => onRotatePage(90)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <RotateCw className="w-4 h-4" />
        </button>
        </>
        )}

        {/* Insert blank page */}
        {hasTool('blank-page') && (
        <div className="relative shrink-0">
          <button
            ref={blankTriggerRef}
            type="button"
            aria-label="Insert blank page"
            title="Insert blank note page after current"
            onClick={() => {
              setBlankMenuOpen((v) => {
                const next = !v;
                if (next) updateBlankMenuPos();
                return next;
              });
            }}
            className={`${iconBtn(blankMenuOpen)} gap-0.5`}
            style={iconBtnStyle(blankMenuOpen)}
          >
            <FilePlus2 className="w-4 h-4" />
            <ChevronDown className="w-3 h-3" />
          </button>
          {blankMenuOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={blankMenuRef}
                className="no-print fixed w-44 rounded-xl border shadow-lg p-1.5 z-50"
                style={{
                  top: `${blankMenuPos.top}px`,
                  left: `${blankMenuPos.left}px`,
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border)',
                }}
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  Insert paper after p.{currentPage}
                </div>
                {(['white', 'ruled', 'grid', 'engineering'] as PaperStyle[]).map((paper) => (
                  <button
                    key={paper}
                    type="button"
                    onClick={() => {
                      onInsertBlankPage(paper);
                      setBlankMenuOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs capitalize cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--fg)' }}
                  >
                    {paper} paper
                  </button>
                ))}
              </div>,
              document.body
            )}
        </div>
        )}

        {hasTool('page-ocr') && (
        <button
          type="button"
          aria-label="OCR current page"
          title="Run OCR on current page (EN + BN)"
          disabled={isOcrBusy}
          onClick={onOcrCurrentPage}
          className={iconBtn(isOcrBusy)}
          style={iconBtnStyle(isOcrBusy)}
        >
          {isOcrBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanText className="w-4 h-4" />}
        </button>
        )}

        <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

        {/* Reading & AI tools */}
        {hasTool('audio') && (
        <button
          type="button"
          aria-label="Read aloud"
          title={isSpeaking ? 'Stop reading aloud' : 'Read current page aloud'}
          onClick={onToggleReadAloud}
          className={iconBtn(isSpeaking)}
          style={iconBtnStyle(isSpeaking)}
        >
          {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        )}

        {hasTool('ai-screenshot') && (
        <button
          type="button"
          aria-label="Send screenshot to AI"
          title="Vision screenshot — drag any diagram or formula to ask Lumi"
          onClick={() => setActiveTool(activeTool === 'ai-screenshot' ? 'cursor' : 'ai-screenshot')}
          className={iconBtn(activeTool === 'ai-screenshot')}
          style={iconBtnStyle(activeTool === 'ai-screenshot')}
        >
          <Camera className="w-4 h-4" />
        </button>
        )}

        {hasTool('lens-translate') && (
        <button
          type="button"
          aria-label="Lens translator"
          title="Lens Translator — translate this page"
          onClick={() => setLensModalOpen(true)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <Languages className="w-4 h-4" />
        </button>
        )}

        {hasTool('summary') && (
        <button
          type="button"
          aria-label="Whole-PDF summary"
          title="Whole-PDF summary"
          onClick={onSummarizePdf}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <Sparkles className="w-4 h-4" />
        </button>
        )}

        {hasTool('study-mode') && (
        <button
          type="button"
          aria-label="Study mode"
          title="Study Mode — Quizzes & Flashcards"
          onClick={() => setStudySubTab('flashcards')}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <BookOpen className="w-4 h-4" />
        </button>
        )}

        {hasTool('mnemonic') && (
        <button
          type="button"
          aria-label="Mnemonics"
          title="Mnemonics for this page"
          onClick={() => setStudySubTab('mnemonics')}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <Lightbulb className="w-4 h-4" />
        </button>
        )}

        {hasTool('knowledge-graph') && (
        <button
          type="button"
          aria-label="Knowledge graph"
          title="Knowledge Graph — concept map"
          onClick={() => setStudySubTab('graph')}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <Network className="w-4 h-4" />
        </button>
        )}

        {hasTool('timer') && (
        <button
          type="button"
          aria-label="Focus timer"
          title="Focus Timer (25 / 45 / 90 min)"
          onClick={() => setStudySubTab('timer')}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <Timer className="w-4 h-4" />
        </button>
        )}

        {hasTool('auto-explain') && (
        <button
          type="button"
          aria-label="Auto-explain settings"
          title="Auto-explain AI settings"
          onClick={() => setAutoExplainModalOpen(true)}
          className={iconBtn()}
          style={iconBtnStyle()}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        )}

        <div className="flex-1 min-w-1" />

        {/* Right actions */}
        {hasTool('share') && (
        <button
          type="button"
          aria-label="Share study room"
          title={activeRoomCode ? `Active Room: ${activeRoomCode}` : 'Share / Study Room'}
          onClick={onOpenRoomShare}
          className={`${iconBtn(!!activeRoomCode)} gap-1 px-2`}
          style={iconBtnStyle(!!activeRoomCode)}
        >
          {activeRoomCode ? <Users className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
          {activeRoomCode && <span className="font-mono text-[11px]">{activeRoomCode}</span>}
        </button>
        )}

        {hasTool('export') && (
        <button
          type="button"
          aria-label="Export"
          title="Export PDF, .lpdf bundle, Markdown, or PNG ZIP"
          onClick={() => setExportModalOpen(true)}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer shadow-sm shrink-0 whitespace-nowrap"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
        )}

        <button
          type="button"
          aria-label="Toggle right panel"
          title="Toggle side panel"
          onClick={() => setRightPanelOpen(!rightPanelOpen)}
          className={iconBtn(rightPanelOpen)}
          style={{
            backgroundColor: rightPanelOpen ? 'var(--accent-soft)' : 'transparent',
            color: rightPanelOpen ? 'var(--accent)' : 'var(--fg)',
          }}
        >
          <Brain className="w-4 h-4" />
        </button>
      </div>

      {/* Expandable Annotation Sub-Toolbar */}
      {annotationBarOpen && (
        <div
          className="px-2.5 py-1.5 border-t flex items-center gap-1 overflow-x-auto relative"
          style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            aria-label="Text cursor"
            title="Normal text selection cursor"
            onClick={() => setActiveTool('cursor')}
            className="h-8 px-2 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            style={iconBtnStyle(activeTool === 'cursor')}
          >
            Text
          </button>

          <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

          {subTools.map(({ id, label, icon: Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => handleToolClick(id)}
                className="relative h-8 w-8 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0"
                style={iconBtnStyle(active)}
              >
                <Icon className="w-4 h-4" />
                {active && (id === 'pen' || id === 'highlighter') && (
                  <span
                    className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full border border-white"
                    style={{ backgroundColor: id === 'pen' ? inkColor : highlightColor }}
                  />
                )}
              </button>
            );
          })}

          <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

          {/* Quick color swatches */}
          <div className="flex items-center gap-1 px-1 shrink-0">
            {palette.slice(0, 5).map((c) => {
              const selected = currentColor === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  onClick={() => (isInkTool ? setInkColor(c) : setHighlightColor(c))}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform shrink-0 ${
                    selected ? 'scale-110 ring-2 ring-offset-1' : 'opacity-85 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              );
            })}
          </div>

          <div className="w-px h-5 mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border)' }} />

          {/* Undo / Redo */}
          <button
            type="button"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            disabled={!canUndo}
            onClick={onUndo}
            className={iconBtn()}
            style={iconBtnStyle()}
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            disabled={!canRedo}
            onClick={onRedo}
            className={iconBtn()}
            style={iconBtnStyle()}
          >
            <Redo2 className="w-4 h-4" />
          </button>

          {/* More annotation settings */}
          <button
            ref={moreTriggerRef}
            type="button"
            aria-label="More annotation tools"
            title="Color picker, thickness, opacity & saved inks"
            onClick={() => {
              setMoreOpen((v) => {
                const next = !v;
                if (next) updateMoreMenuTop();
                return next;
              });
            }}
            className={`${iconBtn(moreOpen)} gap-1 px-2`}
            style={iconBtnStyle(moreOpen)}
          >
            <Settings2 className="w-4 h-4" />
            <span>More</span>
          </button>

          <div className="flex-1 min-w-1" />

          <button
            type="button"
            aria-label="Done drawing"
            onClick={() => {
              setAnnotationBarOpen(false);
              setMoreOpen(false);
              setActiveTool('cursor');
            }}
            className="h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-80 shrink-0"
            style={{ color: 'var(--fg)' }}
          >
            <X className="w-3.5 h-3.5" />
            Done
          </button>
        </div>
      )}

      {/* More settings popover */}
      {annotationBarOpen && moreOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={moreMenuRef}
          className="no-print fixed right-2 sm:right-6 w-[min(20rem,calc(100vw-1rem))] max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border shadow-xl p-4 space-y-4 z-50"
          style={{
            top: `${moreMenuTop}px`,
            maxHeight: `calc(100vh - ${moreMenuTop + 12}px)`,
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold flex items-center gap-1.5">
              <Palette className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              Annotation Settings
            </div>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              className="p-1 rounded-md cursor-pointer"
              aria-label="Close annotation settings"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Colors */}
          <div>
            <div className="text-[11px] font-medium mb-2" style={{ color: 'var(--fg-muted)' }}>
              {isInkTool ? 'Ink color' : 'Highlight color'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[...palette, ...customColors].map((c) => (
                <div key={c} className="relative group">
                  <button
                    type="button"
                    onClick={() => (isInkTool ? setInkColor(c) : setHighlightColor(c))}
                    className={`w-7 h-7 rounded-full border cursor-pointer ${
                      currentColor === c ? 'ring-2 ring-offset-1 scale-105' : ''
                    }`}
                    style={{ backgroundColor: c, borderColor: 'var(--border)' }}
                    aria-label={`Select color ${c}`}
                  />
                  {customColors.includes(c) && (
                    <button
                      type="button"
                      onClick={() => removeCustomColor(c)}
                      className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center cursor-pointer opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity"
                      aria-label={`Remove color ${c}`}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                  aria-label="Custom color picker"
                />
                <button
                  type="button"
                  onClick={() => {
                    addCustomColor(newColor);
                    if (isInkTool) setInkColor(newColor);
                    else setHighlightColor(newColor);
                  }}
                  className="h-7 px-2 rounded-md text-[11px] font-medium border cursor-pointer"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Thickness */}
          <div>
            <div className="text-[11px] font-medium mb-2" style={{ color: 'var(--fg-muted)' }}>
              Thickness ({strokeWidth}px)
            </div>
            <div className="flex items-center gap-2">
              {[1, 2, 4, 6].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setStrokeWidth(w)}
                  aria-label={`Stroke ${w}`}
                  aria-pressed={strokeWidth === w}
                  className="h-9 w-9 rounded-xl flex items-center justify-center border cursor-pointer"
                  style={{
                    borderColor: strokeWidth === w ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: strokeWidth === w ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <span
                    className="block rounded-full"
                    style={{
                      width: `${Math.min(w * 3, 18)}px`,
                      height: `${Math.min(w * 3, 18)}px`,
                      backgroundColor: 'var(--fg)',
                    }}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Opacity */}
          <div>
            <div className="flex items-center justify-between text-[11px] font-medium mb-1.5" style={{ color: 'var(--fg-muted)' }}>
              <span>Opacity</span>
              <span>{Math.round(opacity * 100)}%</span>
            </div>
            <div className="flex items-center gap-2">
              <Minus className="w-3 h-3 opacity-60" />
              <input
                type="range"
                min={5}
                max={100}
                step={5}
                value={Math.round(opacity * 100)}
                onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                className="opacity-slider flex-1"
                aria-label="Color opacity"
              />
              <Plus className="w-3 h-3 opacity-60" />
            </div>
          </div>

          {/* Saved Ink Presets */}
          <div>
            <div className="text-[11px] font-medium mb-2" style={{ color: 'var(--fg-muted)' }}>
              Saved inks
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto mb-2">
              {savedInkPresets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg border"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => applyInkPreset(p)}
                    className="flex-1 flex items-center gap-2 text-left text-xs cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: p.color, opacity: p.opacity }}
                    />
                    <span className="font-medium truncate">{p.name}</span>
                    <span className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                      {p.strokeWidth}px · {Math.round(p.opacity * 100)}%
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteInkPreset(p.id)}
                    aria-label={`Delete preset ${p.name}`}
                    className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                    style={{ color: 'var(--danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="Save current ink as..."
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                className="flex-1 h-8 px-2.5 rounded-lg border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
              />
              <button
                type="button"
                onClick={() => {
                  saveInkPreset(presetName);
                  setPresetName('');
                }}
                className="h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Save
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Hidden stamp file input */}
      <input
        ref={stampInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              onStampImageSelected(reader.result);
            }
          };
          reader.readAsDataURL(f);
          e.target.value = '';
        }}
      />
    </div>
  );
};
