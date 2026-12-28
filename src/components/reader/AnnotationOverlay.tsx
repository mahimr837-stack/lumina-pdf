import React, { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  type AnnotationTool,
  type HighlightAnnotation,
  type ImageStampAnnotation,
  type NormPoint,
  type NormRect,
  type StickyNoteAnnotation,
  type StrokeAnnotation,
} from '../../types/workspace';
import { clamp, createId } from '../../utils/id';

interface AnnotationOverlayProps {
  docId: string;
  page: number;
  surfaceId?: string;
  activeTool: AnnotationTool;
  inkColor: string;
  highlightColor: string;
  strokeWidth: number;
  opacity: number;
  highlights: HighlightAnnotation[];
  strokes: StrokeAnnotation[];
  notes: StickyNoteAnnotation[];
  stamps: ImageStampAnnotation[];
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
  onCaptureRegionForAi?: (rect: NormRect) => void;
  onCursorMove?: (pt: NormPoint) => void;
  peerCursors?: Array<{ id: string; name: string; color: string; x: number; y: number }>;
}

function getStrokeBBox(s: StrokeAnnotation): NormRect | null {
  if (s.kind === 'ink' && s.points && s.points.length) {
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { x: minX, y: minY, w: Math.max(0.01, maxX - minX), h: Math.max(0.01, maxY - minY) };
  }
  if (s.start && s.end) {
    const x = Math.min(s.start.x, s.end.x);
    const y = Math.min(s.start.y, s.end.y);
    return {
      x,
      y,
      w: Math.max(0.01, Math.abs(s.end.x - s.start.x)),
      h: Math.max(0.01, Math.abs(s.end.y - s.start.y)),
    };
  }
  return null;
}

function translateStroke(s: StrokeAnnotation, dx: number, dy: number): StrokeAnnotation {
  if (s.kind === 'ink' && s.points) {
    return {
      ...s,
      points: s.points.map((p) => ({ x: clamp(p.x + dx, 0, 1), y: clamp(p.y + dy, 0, 1) })),
    };
  }
  if (s.start && s.end) {
    return {
      ...s,
      start: { x: clamp(s.start.x + dx, 0, 1), y: clamp(s.start.y + dy, 0, 1) },
      end: { x: clamp(s.end.x + dx, 0, 1), y: clamp(s.end.y + dy, 0, 1) },
    };
  }
  return s;
}

export const AnnotationOverlay: React.FC<AnnotationOverlayProps> = ({
  docId,
  page,
  surfaceId,
  activeTool,
  inkColor,
  highlightColor,
  strokeWidth,
  opacity,
  highlights,
  strokes,
  notes,
  stamps,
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
  onCursorMove,
  peerCursors = [],
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [draftPoints, setDraftPoints] = useState<NormPoint[] | null>(null);
  const [draftStart, setDraftStart] = useState<NormPoint | null>(null);
  const [draftEnd, setDraftEnd] = useState<NormPoint | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<
    | { type: 'stroke'; stroke: StrokeAnnotation }
    | { type: 'note'; note: StickyNoteAnnotation }
    | { type: 'stamp'; stamp: ImageStampAnnotation }
    | null
  >(null);
  const suppressNoteClickIdRef = useRef<string | null>(null);
  const dragRef = useRef<{
    type: 'stroke' | 'note' | 'stamp' | 'stamp-resize';
    id: string;
    pointerId: number;
    captureEl: Element | null;
    startClient: { x: number; y: number };
    startNorm: NormPoint;
    moved: boolean;
    origStroke?: StrokeAnnotation;
    origNote?: StickyNoteAnnotation;
    origStamp?: ImageStampAnnotation;
    latestPreview?:
      | { type: 'stroke'; stroke: StrokeAnnotation }
      | { type: 'note'; note: StickyNoteAnnotation }
      | { type: 'stamp'; stamp: ImageStampAnnotation };
  } | null>(null);

  useEffect(() => {
    if (!selectedStampId) return;
    const onDocPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-stamp-id="${selectedStampId}"]`)) return;
      setSelectedStampId(null);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [selectedStampId]);

  const startDrag = (
    e: React.PointerEvent,
    payload:
      | { type: 'stroke'; stroke: StrokeAnnotation }
      | { type: 'note'; note: StickyNoteAnnotation }
      | { type: 'stamp'; stamp: ImageStampAnnotation }
      | { type: 'stamp-resize'; stamp: ImageStampAnnotation }
  ) => {
    const captureEl = e.currentTarget as Element;
    try {
      captureEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
    const id =
      payload.type === 'stroke'
        ? payload.stroke.id
        : payload.type === 'note'
        ? payload.note.id
        : payload.stamp.id;
    dragRef.current = {
      type: payload.type,
      id,
      pointerId: e.pointerId,
      captureEl,
      startClient: { x: e.clientX, y: e.clientY },
      startNorm: toNorm(e),
      moved: false,
      origStroke: payload.type === 'stroke' ? payload.stroke : undefined,
      origNote: payload.type === 'note' ? payload.note : undefined,
      origStamp:
        payload.type === 'stamp' || payload.type === 'stamp-resize' ? payload.stamp : undefined,
    };
  };

  const isInteractiveOverlay =
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'region-highlight' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'arrow' ||
    activeTool === 'eraser' ||
    activeTool === 'sticky' ||
    activeTool === 'stamp' ||
    activeTool === 'select' ||
    activeTool === 'ai-screenshot';

  const toNorm = (e: React.PointerEvent | PointerEvent): NormPoint => {
    const rect = containerRef.current!.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isInteractiveOverlay) return;
    if ((e.target as HTMLElement).closest('[data-overlay-control="true"]')) return;

    const pt = toNorm(e);

    if (activeTool === 'sticky') {
      const note: StickyNoteAnnotation = {
        id: createId('note'),
        docId,
        page,
        x: pt.x,
        y: pt.y,
        text: '',
        color: '#fef08a',
        tags: [],
        origin: 'user',
        createdAt: Date.now(),
      };
      onAddNote(note);
      setOpenNoteId(note.id);
      return;
    }

    if (activeTool === 'stamp' && pendingStampDataUrl) {
      onAddStamp({
        id: createId('stamp'),
        docId,
        page,
        x: clamp(pt.x - 0.1, 0, 0.78),
        y: clamp(pt.y - 0.08, 0, 0.8),
        w: 0.22,
        h: 0.16,
        dataUrl: pendingStampDataUrl,
        createdAt: Date.now(),
      });
      onConsumeStamp?.();
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDraftPoints([pt]);
      return;
    }

    if (
      activeTool === 'rect' ||
      activeTool === 'ellipse' ||
      activeTool === 'arrow' ||
      activeTool === 'region-highlight' ||
      activeTool === 'ai-screenshot'
    ) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDraftStart(pt);
      setDraftEnd(pt);
      return;
    }

    if (activeTool === 'select') {
      setSelectedStrokeId(null);
      setSelectedStampId(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pt = toNorm(e);
    onCursorMove?.(pt);

    const drag = dragRef.current;
    if (drag) {
      const distPx = Math.hypot(e.clientX - drag.startClient.x, e.clientY - drag.startClient.y);
      if (!drag.moved && distPx <= 4) {
        return;
      }
      drag.moved = true;

      const dx = pt.x - drag.startNorm.x;
      const dy = pt.y - drag.startNorm.y;

      if (drag.type === 'stroke' && drag.origStroke) {
        const nextPreview = {
          type: 'stroke' as const,
          stroke: translateStroke(drag.origStroke, dx, dy),
        };
        drag.latestPreview = nextPreview;
        setDragPreview(nextPreview);
      } else if (drag.type === 'note' && drag.origNote) {
        const nextPreview = {
          type: 'note' as const,
          note: {
            ...drag.origNote,
            x: clamp(drag.origNote.x + dx, 0, 0.96),
            y: clamp(drag.origNote.y + dy, 0, 0.96),
          },
        };
        drag.latestPreview = nextPreview;
        setDragPreview(nextPreview);
      } else if (drag.type === 'stamp' && drag.origStamp) {
        const nextPreview = {
          type: 'stamp' as const,
          stamp: {
            ...drag.origStamp,
            x: clamp(drag.origStamp.x + dx, 0, 1 - drag.origStamp.w),
            y: clamp(drag.origStamp.y + dy, 0, 1 - drag.origStamp.h),
          },
        };
        drag.latestPreview = nextPreview;
        setDragPreview(nextPreview);
      } else if (drag.type === 'stamp-resize' && drag.origStamp) {
        const nextPreview = {
          type: 'stamp' as const,
          stamp: {
            ...drag.origStamp,
            w: clamp(drag.origStamp.w + dx, 0.05, 1 - drag.origStamp.x),
            h: clamp(drag.origStamp.h + dy, 0.04, 1 - drag.origStamp.y),
          },
        };
        drag.latestPreview = nextPreview;
        setDragPreview(nextPreview);
      }
      return;
    }

    if (draftPoints) {
      setDraftPoints((prev) => (prev ? [...prev, pt] : [pt]));
    } else if (draftStart) {
      setDraftEnd(pt);
    }
  };

  const finishDrag = () => {
    const drag = dragRef.current;
    if (!drag) return false;
    try {
      if (drag.captureEl?.hasPointerCapture?.(drag.pointerId)) {
        drag.captureEl.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // ignore
    }
    if (drag.moved && drag.latestPreview) {
      if (drag.latestPreview.type === 'note') {
        const noteId = drag.id;
        suppressNoteClickIdRef.current = noteId;
        window.setTimeout(() => {
          if (suppressNoteClickIdRef.current === noteId) {
            suppressNoteClickIdRef.current = null;
          }
        }, 60);
        onUpdateNote(drag.latestPreview.note, true);
      } else if (drag.latestPreview.type === 'stroke') {
        onUpdateStroke(drag.latestPreview.stroke);
      } else if (drag.latestPreview.type === 'stamp') {
        onUpdateStamp(drag.latestPreview.stamp);
      }
    }
    dragRef.current = null;
    setDragPreview(null);
    return true;
  };

  const handlePointerUp = () => {
    if (finishDrag()) {
      return;
    }

    if (draftPoints && draftPoints.length >= 2) {
      const isMarker = activeTool === 'highlighter';
      onAddStroke({
        id: createId('str'),
        docId,
        page,
        surfaceId,
        kind: 'ink',
        points: draftPoints,
        color: isMarker ? highlightColor : inkColor,
        strokeWidth: isMarker ? Math.max(8, strokeWidth * 4) : strokeWidth,
        opacity: isMarker ? Math.min(0.45, opacity) : opacity,
        createdAt: Date.now(),
      });
    }
    setDraftPoints(null);

    if (draftStart && draftEnd) {
      const x = Math.min(draftStart.x, draftEnd.x);
      const y = Math.min(draftStart.y, draftEnd.y);
      const w = Math.abs(draftEnd.x - draftStart.x);
      const h = Math.abs(draftEnd.y - draftStart.y);

      if (w > 0.01 && h > 0.01) {
        if (activeTool === 'region-highlight') {
          onAddHighlight({
            id: createId('hl'),
            docId,
            page,
            kind: 'region',
            rects: [{ x, y, w, h }],
            text: `Visual region (p.${page})`,
            color: highlightColor,
            opacity: Math.min(0.32, opacity),
            createdAt: Date.now(),
          });
        } else if (activeTool === 'ai-screenshot') {
          onCaptureRegionForAi?.({ x, y, w, h });
        } else if (
          activeTool === 'rect' ||
          activeTool === 'ellipse' ||
          activeTool === 'arrow'
        ) {
          onAddStroke({
            id: createId('str'),
            docId,
            page,
            surfaceId,
            kind: activeTool,
            start: draftStart,
            end: draftEnd,
            color: inkColor,
            strokeWidth,
            opacity,
            createdAt: Date.now(),
          });
        }
      }
    }
    setDraftStart(null);
    setDraftEnd(null);
  };

  const handlePointerCancel = () => {
    finishDrag();
    setDraftPoints(null);
    setDraftStart(null);
    setDraftEnd(null);
  };

  const cursorClass =
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'arrow' ||
    activeTool === 'region-highlight' ||
    activeTool === 'ai-screenshot'
      ? 'cursor-crosshair'
      : activeTool === 'sticky' || activeTool === 'stamp'
      ? 'cursor-copy'
      : activeTool === 'eraser'
      ? 'cursor-not-allowed'
      : '';

  const renderPointsAttr = (pts: NormPoint[]) =>
    pts.map((p) => `${(p.x * 100).toFixed(3)},${(p.y * 100).toFixed(3)}`).join(' ');

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      className={`absolute inset-0 ${cursorClass}`}
      style={{
        zIndex: isInteractiveOverlay ? 10 : 3,
        pointerEvents: isInteractiveOverlay ? 'auto' : 'none',
        touchAction: isInteractiveOverlay ? 'none' : 'auto',
      }}
    >
      {/* Highlights layer */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        {highlights.map((hl) => {
          const isFlash = flashHighlightId === hl.id;
          return (
            <g
              key={hl.id}
              className={isFlash ? 'animate-flash' : ''}
              style={{
                pointerEvents: activeTool === 'eraser' ? 'auto' : 'none',
                cursor: activeTool === 'eraser' ? 'pointer' : 'default',
              }}
              onClick={(e) => {
                if (activeTool === 'eraser') {
                  e.stopPropagation();
                  onDeleteHighlight(hl.id);
                }
              }}
            >
              {hl.rects.map((r, i) => {
                if (hl.kind === 'underline') {
                  return (
                    <rect
                      key={i}
                      x={r.x * 100}
                      y={(r.y + r.h) * 100 - 0.35}
                      width={r.w * 100}
                      height={0.42}
                      fill={hl.color}
                      opacity={0.95}
                    />
                  );
                }
                if (hl.kind === 'strike') {
                  return (
                    <rect
                      key={i}
                      x={r.x * 100}
                      y={(r.y + r.h * 0.46) * 100}
                      width={r.w * 100}
                      height={0.42}
                      fill={hl.color}
                      opacity={0.95}
                    />
                  );
                }
                return (
                  <rect
                    key={i}
                    x={r.x * 100}
                    y={r.y * 100}
                    width={r.w * 100}
                    height={r.h * 100}
                    fill={hl.color}
                    opacity={hl.kind === 'region' ? Math.min(0.28, hl.opacity) : 0.36}
                    stroke={hl.kind === 'region' ? hl.color : 'none'}
                    strokeWidth={hl.kind === 'region' ? 0.35 : 0}
                  />
                );
              })}
            </g>
          );
        })}

        {/* Saved Strokes & Shapes */}
        {strokes.map((rawStroke) => {
          const s =
            dragPreview?.type === 'stroke' && dragPreview.stroke.id === rawStroke.id
              ? dragPreview.stroke
              : rawStroke;
          const isSelected = selectedStrokeId === s.id;
          const sw = Math.max(0.22, s.strokeWidth * 0.16);
          const interactive = activeTool === 'eraser' || activeTool === 'select';
          const bbox = isSelected ? getStrokeBBox(s) : null;

          return (
            <g
              key={s.id}
              style={{
                pointerEvents: interactive ? 'stroke' : 'none',
                cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'select' ? 'move' : 'default',
              }}
              onPointerDown={(e) => {
                if (activeTool === 'eraser') {
                  e.stopPropagation();
                  onDeleteStroke(s.id);
                } else if (activeTool === 'select') {
                  e.stopPropagation();
                  setSelectedStrokeId(s.id);
                  startDrag(e, { type: 'stroke', stroke: s });
                }
              }}
            >
              {s.kind === 'ink' && s.points && (
                <polyline
                  points={renderPointsAttr(s.points)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={sw}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={s.opacity}
                />
              )}
              {s.kind === 'rect' && s.start && s.end && (
                <rect
                  x={Math.min(s.start.x, s.end.x) * 100}
                  y={Math.min(s.start.y, s.end.y) * 100}
                  width={Math.abs(s.end.x - s.start.x) * 100}
                  height={Math.abs(s.end.y - s.start.y) * 100}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={sw}
                  opacity={s.opacity}
                />
              )}
              {s.kind === 'ellipse' && s.start && s.end && (
                <ellipse
                  cx={((s.start.x + s.end.x) / 2) * 100}
                  cy={((s.start.y + s.end.y) / 2) * 100}
                  rx={(Math.abs(s.end.x - s.start.x) / 2) * 100}
                  ry={(Math.abs(s.end.y - s.start.y) / 2) * 100}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={sw}
                  opacity={s.opacity}
                />
              )}
              {s.kind === 'arrow' && s.start && s.end && (() => {
                const x1 = s.start.x * 100;
                const y1 = s.start.y * 100;
                const x2 = s.end.x * 100;
                const y2 = s.end.y * 100;
                const ang = Math.atan2(y2 - y1, x2 - x1);
                const hl = Math.max(1.8, sw * 4);
                const ax = x2 - hl * Math.cos(ang - Math.PI / 6);
                const ay = y2 - hl * Math.sin(ang - Math.PI / 6);
                const bx = x2 - hl * Math.cos(ang + Math.PI / 6);
                const by = y2 - hl * Math.sin(ang + Math.PI / 6);
                return (
                  <>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={s.color} strokeWidth={sw} opacity={s.opacity} strokeLinecap="round" />
                    <polyline points={`${ax},${ay} ${x2},${y2} ${bx},${by}`} fill="none" stroke={s.color} strokeWidth={sw} opacity={s.opacity} strokeLinecap="round" strokeLinejoin="round" />
                  </>
                );
              })()}
              {bbox && (
                <rect
                  x={bbox.x * 100 - 0.5}
                  y={bbox.y * 100 - 0.5}
                  width={bbox.w * 100 + 1}
                  height={bbox.h * 100 + 1}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth={0.25}
                  strokeDasharray="1 0.8"
                />
              )}
            </g>
          );
        })}

        {/* Live draft stroke */}
        {draftPoints && draftPoints.length > 1 && (
          <polyline
            points={renderPointsAttr(draftPoints)}
            fill="none"
            stroke={activeTool === 'highlighter' ? highlightColor : inkColor}
            strokeWidth={
              activeTool === 'highlighter'
                ? Math.max(1.4, strokeWidth * 0.65)
                : Math.max(0.22, strokeWidth * 0.16)
            }
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={activeTool === 'highlighter' ? Math.min(0.45, opacity) : opacity}
          />
        )}

        {/* Live draft shape / region / vision screenshot box */}
        {draftStart && draftEnd && (() => {
          const x = Math.min(draftStart.x, draftEnd.x) * 100;
          const y = Math.min(draftStart.y, draftEnd.y) * 100;
          const w = Math.abs(draftEnd.x - draftStart.x) * 100;
          const h = Math.abs(draftEnd.y - draftStart.y) * 100;
          if (activeTool === 'region-highlight') {
            return <rect x={x} y={y} width={w} height={h} fill={highlightColor} opacity={0.3} stroke={highlightColor} strokeWidth={0.35} />;
          }
          if (activeTool === 'ai-screenshot') {
            return (
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                fill="rgba(59,91,219,0.12)"
                stroke="#3b5bdb"
                strokeWidth={0.4}
                strokeDasharray="1.2 0.8"
              />
            );
          }
          if (activeTool === 'rect') {
            return <rect x={x} y={y} width={w} height={h} fill="none" stroke={inkColor} strokeWidth={Math.max(0.22, strokeWidth * 0.16)} opacity={opacity} />;
          }
          if (activeTool === 'ellipse') {
            return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill="none" stroke={inkColor} strokeWidth={Math.max(0.22, strokeWidth * 0.16)} opacity={opacity} />;
          }
          if (activeTool === 'arrow') {
            return <line x1={draftStart.x * 100} y1={draftStart.y * 100} x2={draftEnd.x * 100} y2={draftEnd.y * 100} stroke={inkColor} strokeWidth={Math.max(0.22, strokeWidth * 0.16)} opacity={opacity} />;
          }
          return null;
        })()}
      </svg>

      {/* Delete selected stroke button */}
      {selectedStrokeId && activeTool === 'select' && (() => {
        const s =
          dragPreview?.type === 'stroke' && dragPreview.stroke.id === selectedStrokeId
            ? dragPreview.stroke
            : strokes.find((item) => item.id === selectedStrokeId);
        const bbox = s ? getStrokeBBox(s) : null;
        if (!bbox) return null;
        return (
          <button
            data-overlay-control="true"
            type="button"
            onClick={() => {
              onDeleteStroke(selectedStrokeId);
              setSelectedStrokeId(null);
            }}
            className="absolute p-1 rounded-full bg-red-500 text-white shadow cursor-pointer"
            style={{
              left: `${(bbox.x + bbox.w) * 100}%`,
              top: `${Math.max(0, bbox.y * 100 - 3)}%`,
              zIndex: 30,
            }}
            title="Delete selected stroke"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        );
      })()}

      {/* Image Stamps */}
      {stamps.map((rawStamp) => {
        const st =
          dragPreview?.type === 'stamp' && dragPreview.stamp.id === rawStamp.id
            ? dragPreview.stamp
            : rawStamp;
        const isStampSelected = selectedStampId === st.id;
        return (
          <div
            key={st.id}
            data-overlay-control="true"
            data-stamp-id={st.id}
            className="absolute group pointer-events-auto"
            style={{
              left: `${st.x * 100}%`,
              top: `${st.y * 100}%`,
              width: `${st.w * 100}%`,
              height: `${st.h * 100}%`,
              zIndex: isStampSelected ? 22 : 15,
              touchAction: 'none',
            }}
            onPointerDown={(e) => {
              if (activeTool === 'eraser') {
                e.stopPropagation();
                onDeleteStamp(st.id);
                return;
              }
              if (activeTool === 'select' || activeTool === 'cursor') {
                e.stopPropagation();
                setSelectedStampId(st.id);
                startDrag(e, { type: 'stamp', stamp: st });
              }
            }}
          >
            <img
              src={st.dataUrl}
              alt="Stamp"
              draggable={false}
              className={`w-full h-full object-contain rounded border cursor-move ${
                isStampSelected
                  ? 'border-blue-500'
                  : 'border-transparent group-hover:border-blue-500'
              }`}
            />
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteStamp(st.id);
                if (selectedStampId === st.id) setSelectedStampId(null);
              }}
              className={`absolute -top-2 -right-2 w-6 h-6 sm:w-5 sm:h-5 rounded-full bg-red-500 text-white ${
                isStampSelected ? 'flex' : 'hidden group-hover:flex'
              } items-center justify-center shadow cursor-pointer`}
              title="Remove stamp"
              aria-label="Remove stamp"
            >
              <X className="w-3 h-3" />
            </button>
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedStampId(st.id);
                startDrag(e, { type: 'stamp-resize', stamp: st });
              }}
              className={`absolute bottom-0 right-0 w-4 h-4 sm:w-3 sm:h-3 bg-blue-500 rounded-tl cursor-nwse-resize ${
                isStampSelected ? 'block' : 'hidden group-hover:block'
              }`}
              title="Resize stamp"
            />
          </div>
        );
      })}

      {/* Sticky notes */}
      {notes.map((rawNote) => {
        const n =
          dragPreview?.type === 'note' && dragPreview.note.id === rawNote.id
            ? dragPreview.note
            : rawNote;
        const isOpen = openNoteId === n.id;
        const isFlash = flashNoteId === n.id;
        return (
          <div
            key={n.id}
            data-overlay-control="true"
            className={`absolute pointer-events-auto ${isFlash ? 'animate-flash' : ''}`}
            style={{
              left: `${clamp(n.x * 100, 1, 93)}%`,
              top: `${clamp(n.y * 100, 1, 93)}%`,
              zIndex: isOpen ? 35 : 20,
            }}
          >
            <button
              type="button"
              onClick={() => {
                if (suppressNoteClickIdRef.current === n.id) {
                  suppressNoteClickIdRef.current = null;
                  return;
                }
                setOpenNoteId(isOpen ? null : n.id);
              }}
              onPointerDown={(e) => {
                if (activeTool === 'eraser') {
                  e.stopPropagation();
                  onDeleteNote(n.id);
                  return;
                }
                e.stopPropagation();
                startDrag(e, { type: 'note', note: n });
              }}
              className="w-7 h-7 rounded-lg shadow-md border flex items-center justify-center text-[11px] font-bold cursor-grab active:cursor-grabbing"
              style={{
                backgroundColor: n.color || '#fef08a',
                borderColor: 'rgba(120, 90, 20, 0.35)',
                color: '#3f300a',
                touchAction: 'none',
              }}
              title={n.text || 'Sticky note (click to edit)'}
            >
              {n.origin === 'ai' ? 'AI' : 'N'}
            </button>

            {isOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute top-8 left-0 w-60 rounded-xl shadow-xl border p-2.5 space-y-2"
                style={{
                  backgroundColor: n.color || '#fef08a',
                  borderColor: 'rgba(120, 90, 20, 0.35)',
                  color: '#2b2108',
                }}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide opacity-75">
                  <span>{n.origin === 'ai' ? 'Pinned AI Note' : `Note · p.${page}`}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteNote(n.id);
                        setOpenNoteId(null);
                      }}
                      className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                      title="Delete note"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenNoteId(null)}
                      className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                      title="Collapse note"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <textarea
                  autoFocus
                  rows={4}
                  value={n.text}
                  onChange={(e) => onUpdateNote({ ...n, text: e.target.value }, false)}
                  placeholder="Write your note..."
                  className="w-full text-xs bg-white/50 rounded-lg p-1.5 outline-none resize-none"
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Peer live cursors in Study Rooms */}
      {peerCursors.map((peer) => (
        <div
          key={peer.id}
          className="absolute pointer-events-none transition-all duration-100"
          style={{
            left: `${peer.x * 100}%`,
            top: `${peer.y * 100}%`,
            zIndex: 40,
          }}
        >
          <div
            className="w-3 h-3 rounded-full border-2 border-white shadow"
            style={{ backgroundColor: peer.color }}
          />
          <span
            className="mt-0.5 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold text-white whitespace-nowrap shadow"
            style={{ backgroundColor: peer.color }}
          >
            {peer.name}
          </span>
        </div>
      ))}
    </div>
  );
};
