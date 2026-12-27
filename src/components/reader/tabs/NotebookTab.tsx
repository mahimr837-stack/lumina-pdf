import React, { useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  PenLine,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  AnnotationTool,
  NotebookPageRecord,
  PaperStyle,
  StrokeAnnotation,
} from '../../../types/workspace';
import { AnnotationOverlay } from '../AnnotationOverlay';
import { exportNotebookJson, exportNotebookPdf, getExportBaseName } from '../../../services/exportService';
import { downloadBlob } from '../../../utils/id';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';

interface NotebookTabProps {
  docId: string;
  docTitle: string;
  pages: NotebookPageRecord[];
  strokes: StrokeAnnotation[];
  onAddPage: (paper: PaperStyle) => void;
  onChangePaper: (pageId: string, paper: PaperStyle) => void;
  onDeletePage: (pageId: string) => void;
  onAddStroke: (s: StrokeAnnotation) => void;
  onUpdateStroke: (s: StrokeAnnotation) => void;
  onDeleteStroke: (id: string) => void;
}

export const NotebookTab: React.FC<NotebookTabProps> = ({
  docId,
  docTitle,
  pages,
  strokes,
  onAddPage,
  onChangePaper,
  onDeletePage,
  onAddStroke,
  onUpdateStroke,
  onDeleteStroke,
}) => {
  const { pushToast } = useWorkspaceStore();
  const [activeTool, setActiveTool] = useState<AnnotationTool>('pen');
  const [inkColor, setInkColor] = useState('#1f2937');
  const [strokeWidth, setStrokeWidth] = useState(2);

  const handleExportPdf = async () => {
    const blob = await exportNotebookPdf(docTitle, pages, strokes);
    downloadBlob(blob, `${getExportBaseName(docTitle)}-notebook.pdf`);
    pushToast('Notebook exported as PDF', 'success');
  };

  const handleExportJson = () => {
    const blob = exportNotebookJson(docTitle, pages, strokes);
    downloadBlob(blob, `${getExportBaseName(docTitle)}-notebook.json`);
    pushToast('Notebook exported as JSON', 'success');
  };

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="p-2.5 border-b space-y-2" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            {(
              [
                ['pen', PenLine, 'Pen'],
                ['rect', Square, 'Rectangle'],
                ['ellipse', Circle, 'Ellipse'],
                ['arrow', ArrowUpRight, 'Arrow'],
                ['eraser', Eraser, 'Eraser'],
              ] as Array<[AnnotationTool, React.ComponentType<{ className?: string }>, string]>
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                title={label}
                onClick={() => setActiveTool(id)}
                className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: activeTool === id ? 'var(--accent)' : 'transparent',
                  color: activeTool === id ? 'var(--accent-fg)' : 'var(--fg)',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {['#1f2937', '#ef4444', '#3b82f6', '#10b981'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setInkColor(c)}
                className={`w-4 h-4 rounded-full cursor-pointer ${inkColor === c ? 'ring-2 ring-offset-1' : ''}`}
                style={{ backgroundColor: c }}
                aria-label={`Ink ${c}`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onAddPage('ruled')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Plus className="w-3 h-3" /> Page
            </button>
            <select
              aria-label="Pen width"
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="px-1.5 py-1 rounded border bg-transparent outline-none cursor-pointer"
              style={{ borderColor: 'var(--border)' }}
            >
              <option value={1}>Fine</option>
              <option value={2}>Med</option>
              <option value={4}>Bold</option>
            </select>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!pages.length}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
              style={{ borderColor: 'var(--border)' }}
              title="Export notebook PDF"
            >
              <Download className="w-3 h-3" /> PDF
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              disabled={!pages.length}
              className="px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
              style={{ borderColor: 'var(--border)' }}
              title="Export notebook JSON"
            >
              JSON
            </button>
          </div>
        </div>
      </div>

      {/* Pages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {pages.length === 0 ? (
          <div className="text-center py-10 space-y-3">
            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
              A freehand scratchpad linked to this document.
            </p>
            <button
              type="button"
              onClick={() => onAddPage('ruled')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" /> Add first page
            </button>
          </div>
        ) : (
          pages.map((nb, idx) => {
            const pageStrokes = strokes.filter((s) => s.surfaceId === nb.id);
            return (
              <div key={nb.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                  <span className="font-semibold">Sheet {idx + 1}</span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={`Paper style sheet ${idx + 1}`}
                      value={nb.paper}
                      onChange={(e) => onChangePaper(nb.id, e.target.value as PaperStyle)}
                      className="text-[11px] bg-transparent border rounded px-1 py-0.5 cursor-pointer"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <option value="white">White</option>
                      <option value="ruled">Ruled</option>
                      <option value="grid">Grid</option>
                      <option value="engineering">Engineering</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onDeletePage(nb.id)}
                      className="p-0.5 hover:opacity-80 cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                      title="Delete notebook page"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div
                  className={`relative w-full aspect-[3/4] rounded-xl border shadow-sm overflow-hidden paper-${nb.paper}`}
                  style={{ borderColor: 'var(--border)' }}
                >
                  <AnnotationOverlay
                    docId={docId}
                    page={idx + 1}
                    surfaceId={nb.id}
                    activeTool={activeTool}
                    inkColor={inkColor}
                    highlightColor="#facc15"
                    strokeWidth={strokeWidth}
                    opacity={1}
                    highlights={[]}
                    strokes={pageStrokes}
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
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
