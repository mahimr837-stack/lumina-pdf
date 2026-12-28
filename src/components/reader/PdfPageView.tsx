import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Trash2 } from 'lucide-react';
import { pdfjsLib, captureRegionDataUrl, renderPageToCanvas } from '../../services/pdfEngine';
import { AnnotationOverlay } from './AnnotationOverlay';
import type {
  AnnotationTool,
  BlankPageRecord,
  HighlightAnnotation,
  ImageStampAnnotation,
  NormPoint,
  NormRect,
  PaperStyle,
  StickyNoteAnnotation,
  StrokeAnnotation,
} from '../../types/workspace';

interface PdfPageViewProps {
  docId: string;
  pdf: PDFDocumentProxy;
  pageNum: number;
  zoom: number;
  rotation: number;
  pdfInvert?: boolean;
  activeTool: AnnotationTool;
  inkColor: string;
  highlightColor: string;
  strokeWidth: number;
  opacity: number;
  highlights: HighlightAnnotation[];
  strokes: StrokeAnnotation[];
  notes: StickyNoteAnnotation[];
  stamps: ImageStampAnnotation[];
  blankPagesAfter: BlankPageRecord[];
  allBlankStrokes: StrokeAnnotation[];
  flashHighlightId?: string | null;
  flashNoteId?: string | null;
  pendingStampDataUrl?: string | null;
  onConsumeStamp?: () => void;
  onAddHighlight: (h: HighlightAnnotation) => void;
  onDeleteHighlight: (id: string) => void;
  onAddStroke: (s: StrokeAnnotation) => void;
  onUpdateStroke: (s: StrokeAnnotation) => void;
  onDeleteStroke: (id: string) => void;
  onAddNote: (n: StickyNoteAnnotation) => void;
  onUpdateNote: (n: StickyNoteAnnotation, recordHistory?: boolean) => void;
  onDeleteNote: (id: string) => void;
  onAddStamp: (st: ImageStampAnnotation) => void;
  onUpdateStamp: (st: ImageStampAnnotation) => void;
  onDeleteStamp: (id: string) => void;
  onCaptureRegionForAi: (page: number, dataUrl: string) => void;
  onChangeBlankPaper: (blankId: string, paper: PaperStyle) => void;
  onDeleteBlankPage: (blankId: string) => void;
  onTextSelected: (payload: {
    page: number;
    text: string;
    rects: NormRect[];
    x: number;
    y: number;
  }) => void;
  onCursorMove?: (page: number, pt: NormPoint) => void;
  peerCursors?: Array<{ id: string; name: string; color: string; x: number; y: number }>;
}

export const PdfPageView: React.FC<PdfPageViewProps> = ({
  docId,
  pdf,
  pageNum,
  zoom,
  rotation,
  pdfInvert = false,
  activeTool,
  inkColor,
  highlightColor,
  strokeWidth,
  opacity,
  highlights,
  strokes,
  notes,
  stamps,
  blankPagesAfter,
  allBlankStrokes,
  flashHighlightId,
  flashNoteId,
  pendingStampDataUrl,
  onConsumeStamp,
  onAddHighlight,
  onDeleteHighlight,
  onAddStroke,
  onUpdateStroke,
  onDeleteStroke,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddStamp,
  onUpdateStamp,
  onDeleteStamp,
  onCaptureRegionForAi,
  onChangeBlankPaper,
  onDeleteBlankPage,
  onTextSelected,
  onCursorMove,
  peerCursors,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pageBoxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const selectionTimerRef = useRef<number | null>(null);
  const [size, setSize] = useState({ width: Math.round(612 * zoom), height: Math.round(792 * zoom) });

  // Render PDF page + TextLayer
  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel?: () => void; promise: Promise<void> } | null = null;

    const draw = async () => {
      try {
        const page = await pdf.getPage(pageNum);
        if (cancelled || !canvasRef.current) return;
        const effectiveRot = ((page.rotate || 0) + (rotation || 0)) % 360;
        const { task, viewport } = renderPageToCanvas(
          page,
          zoom,
          effectiveRot,
          canvasRef.current
        );
        renderTask = task;
        setSize({
          width: Math.floor(viewport.width),
          height: Math.floor(viewport.height),
        });
        await task.promise;
        if (cancelled || !textLayerRef.current) return;

        // Build selectable TextLayer
        const textContent = await page.getTextContent();
        if (cancelled || !textLayerRef.current) return;
        textLayerRef.current.innerHTML = '';
        textLayerRef.current.style.setProperty('--scale-factor', String(zoom));

        const textLayer = new pdfjsLib.TextLayer({
          textContentSource: textContent,
          container: textLayerRef.current,
          viewport,
        });
        await textLayer.render();
      } catch {
        // Ignore cancelled renders during rapid zoom changes
      }
    };

    draw();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        // ignore
      }
    };
  }, [pdf, pageNum, zoom, rotation]);

  const checkTextSelection = useCallback(() => {
    if (activeTool !== 'cursor' && activeTool !== 'underline' && activeTool !== 'strike') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !pageBoxRef.current) return;
    const text = sel.toString().trim();
    if (!text) return;

    const range = sel.getRangeAt(0);
    if (!pageBoxRef.current.contains(range.commonAncestorContainer)) return;

    const boxRect = pageBoxRef.current.getBoundingClientRect();
    if (boxRect.width <= 0 || boxRect.height <= 0) return;
    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 1 && r.height > 1
    );
    if (!clientRects.length) return;

    const normRects: NormRect[] = clientRects.map((r) => ({
      x: Math.max(0, Math.min(1, (r.left - boxRect.left) / boxRect.width)),
      y: Math.max(0, Math.min(1, (r.top - boxRect.top) / boxRect.height)),
      w: Math.max(0.002, Math.min(1, r.width / boxRect.width)),
      h: Math.max(0.005, Math.min(1, r.height / boxRect.height)),
    }));

    const first = clientRects[0];
    onTextSelected({
      page: pageNum,
      text,
      rects: normRects,
      x: first.left + first.width / 2,
      y: first.top,
    });
  }, [activeTool, pageNum, onTextSelected]);

  // Support mobile touch selection handles settling via selectionchange
  useEffect(() => {
    const isSelectable =
      activeTool === 'cursor' || activeTool === 'underline' || activeTool === 'strike';
    const isTouchCapable =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    if (!isSelectable || !isTouchCapable) return;

    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !pageBoxRef.current) return;
      const range = sel.getRangeAt(0);
      if (!pageBoxRef.current.contains(range.commonAncestorContainer)) return;
      if (selectionTimerRef.current !== null) {
        window.clearTimeout(selectionTimerRef.current);
      }
      selectionTimerRef.current = window.setTimeout(() => {
        selectionTimerRef.current = null;
        checkTextSelection();
      }, 140);
    };

    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      if (selectionTimerRef.current !== null) {
        window.clearTimeout(selectionTimerRef.current);
        selectionTimerRef.current = null;
      }
    };
  }, [activeTool, checkTextSelection]);

  const handleTouchEnd = () => {
    if (activeTool !== 'cursor' && activeTool !== 'underline' && activeTool !== 'strike') return;
    if (selectionTimerRef.current !== null) {
      window.clearTimeout(selectionTimerRef.current);
    }
    selectionTimerRef.current = window.setTimeout(() => {
      selectionTimerRef.current = null;
      checkTextSelection();
    }, 120);
  };

  return (
    <div
      ref={wrapperRef}
      id={`pdf-page-${pageNum}`}
      data-pdf-page={pageNum}
      className="flex flex-col items-center gap-5"
    >
      {/* Main PDF Page */}
      <div
        ref={pageBoxRef}
        onMouseUp={checkTextSelection}
        onTouchEnd={handleTouchEnd}
        className="relative bg-white shadow-lg rounded-sm overflow-hidden select-text"
        style={{ width: `${size.width}px`, height: `${size.height}px` }}
      >
        <canvas
          ref={canvasRef}
          className="block transition-[filter] duration-200"
          style={pdfInvert ? { filter: 'invert(0.92) hue-rotate(180deg)' } : undefined}
        />
        <div
          ref={textLayerRef}
          className="textLayer"
          style={{
            pointerEvents:
              activeTool === 'cursor' || activeTool === 'underline' || activeTool === 'strike'
                ? 'auto'
                : 'none',
          }}
        />
        <AnnotationOverlay
          docId={docId}
          page={pageNum}
          activeTool={activeTool}
          inkColor={inkColor}
          highlightColor={highlightColor}
          strokeWidth={strokeWidth}
          opacity={opacity}
          highlights={highlights}
          strokes={strokes}
          notes={notes}
          stamps={stamps}
          flashHighlightId={flashHighlightId}
          flashNoteId={flashNoteId}
          pendingStampDataUrl={pendingStampDataUrl}
          onConsumeStamp={onConsumeStamp}
          onAddHighlight={onAddHighlight}
          onDeleteHighlight={onDeleteHighlight}
          onAddStroke={onAddStroke}
          onUpdateStroke={onUpdateStroke}
          onDeleteStroke={onDeleteStroke}
          onAddNote={onAddNote}
          onUpdateNote={onUpdateNote}
          onDeleteNote={onDeleteNote}
          onAddStamp={onAddStamp}
          onUpdateStamp={onUpdateStamp}
          onDeleteStamp={onDeleteStamp}
          onCaptureRegionForAi={(rect) => {
            if (canvasRef.current) {
              const url = captureRegionDataUrl(canvasRef.current, rect);
              onCaptureRegionForAi(pageNum, url);
            }
          }}
          onCursorMove={onCursorMove ? (pt) => onCursorMove(pageNum, pt) : undefined}
          peerCursors={peerCursors}
        />
        <div
          className="no-print pointer-events-none absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded text-[10px] font-mono bg-black/50 text-white/90"
          style={{ zIndex: 25 }}
        >
          {pageNum}
        </div>
      </div>

      {/* Inserted Blank Note Pages */}
      {blankPagesAfter.map((bp) => {
        const bpStrokes = allBlankStrokes.filter((s) => s.surfaceId === bp.id);
        return (
          <div
            key={bp.id}
            className={`relative shadow-lg rounded-sm overflow-hidden paper-${bp.paper}`}
            style={{ width: `${size.width}px`, height: `${size.height}px` }}
          >
            <div className="no-print absolute top-2 left-2 right-2 flex items-center justify-between z-30 pointer-events-none">
              <div className="pointer-events-auto flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 border shadow-sm text-[11px] text-neutral-700">
                <span className="font-semibold">Note page (after p.{pageNum})</span>
                <select
                  aria-label="Paper style"
                  value={bp.paper}
                  onChange={(e) => onChangeBlankPaper(bp.id, e.target.value as PaperStyle)}
                  className="ml-1 text-[11px] bg-transparent font-medium outline-none cursor-pointer"
                >
                  <option value="white">White</option>
                  <option value="ruled">Ruled</option>
                  <option value="grid">Grid</option>
                  <option value="engineering">Engineering</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => onDeleteBlankPage(bp.id)}
                className="pointer-events-auto p-1.5 rounded-lg bg-white/90 border shadow-sm text-red-600 hover:bg-red-50 cursor-pointer"
                title="Delete blank page"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <AnnotationOverlay
              docId={docId}
              page={pageNum}
              surfaceId={bp.id}
              activeTool={activeTool === 'cursor' ? 'pen' : activeTool}
              inkColor={inkColor}
              highlightColor={highlightColor}
              strokeWidth={strokeWidth}
              opacity={opacity}
              highlights={[]}
              strokes={bpStrokes}
              notes={[]}
              stamps={[]}
              onAddHighlight={() => {}}
              onDeleteHighlight={() => {}}
              onAddStroke={onAddStroke}
              onUpdateStroke={onUpdateStroke}
              onDeleteStroke={onDeleteStroke}
              onAddNote={() => {}}
              onUpdateNote={() => {}}
              onDeleteNote={() => {}}
              onAddStamp={() => {}}
              onUpdateStamp={() => {}}
              onDeleteStamp={() => {}}
            />
          </div>
        );
      })}
    </div>
  );
};
