import React, { useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Archive,
  Download,
  FileArchive,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import {
  exportFlattenedPdf,
  exportLpdfBundle,
  exportMarkdownDigest,
  exportZipPngs,
  getExportBaseName,
  type ExportLayerOptions,
} from '../../services/exportService';
import type {
  ChatMessage,
  HighlightAnnotation,
  ImageStampAnnotation,
  NotebookPageRecord,
  PdfDocumentRecord,
  StickyNoteAnnotation,
  StrokeAnnotation,
} from '../../types/workspace';
import { downloadBlob } from '../../utils/id';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface ExportModalProps {
  doc: PdfDocumentRecord;
  pdf: PDFDocumentProxy | null;
  highlights: HighlightAnnotation[];
  strokes: StrokeAnnotation[];
  notes: StickyNoteAnnotation[];
  stamps: ImageStampAnnotation[];
  notebookPages: NotebookPageRecord[];
  chats: ChatMessage[];
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  doc,
  pdf,
  highlights,
  strokes,
  notes,
  stamps,
  notebookPages,
  chats,
  onClose,
}) => {
  const { pushToast } = useWorkspaceStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [layers, setLayers] = useState<ExportLayerOptions>({
    includeHighlights: true,
    includeStrokes: true,
    includeNotes: true,
    includeStamps: true,
    includeBlankPages: true,
  });
  const [includeAiInMd, setIncludeAiInMd] = useState(true);

  const baseName = getExportBaseName(doc.title);

  const runExport = async (mode: 'pdf' | 'lpdf' | 'md' | 'zip') => {
    setBusy(mode);
    setProgress('');
    try {
      if (mode === 'pdf') {
        const blob = await exportFlattenedPdf(doc, highlights, strokes, notes, stamps, layers);
        downloadBlob(blob, `${baseName}-annotated.pdf`);
        pushToast('Flattened PDF exported!', 'success');
      } else if (mode === 'lpdf') {
        const blob = await exportLpdfBundle(
          doc,
          highlights,
          strokes,
          notes,
          stamps,
          notebookPages
        );
        downloadBlob(blob, `${baseName}.lpdf`);
        pushToast('.lpdf bundle exported!', 'success');
      } else if (mode === 'md') {
        const blob = exportMarkdownDigest(doc, highlights, notes, chats, includeAiInMd);
        downloadBlob(blob, `${baseName}-digest.md`);
        pushToast('Markdown digest exported!', 'success');
      } else if (mode === 'zip') {
        if (!pdf) throw new Error('PDF not loaded yet');
        const blob = await exportZipPngs(
          pdf,
          doc,
          highlights,
          strokes,
          notes,
          stamps,
          (p, total) => setProgress(`Rendering page ${p} / ${total}...`)
        );
        downloadBlob(blob, `${baseName}-pages.zip`);
        pushToast('PNG ZIP + annotations.json exported!', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(null);
      setProgress('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border shadow-2xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Download className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              Export & Share
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              {doc.title} · {highlights.length} highlights · {strokes.filter((s) => !s.surfaceId).length} strokes · {notes.length} notes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Layer checkboxes */}
        <div
          className="rounded-xl border p-3 flex flex-wrap gap-x-4 gap-y-2 text-xs"
          style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
        >
          {(
            [
              ['includeHighlights', 'Highlights'],
              ['includeStrokes', 'Ink & Shapes'],
              ['includeNotes', 'Sticky Notes'],
              ['includeStamps', 'Image Stamps'],
              ['includeBlankPages', 'Blank Pages'],
            ] as Array<[keyof ExportLayerOptions, string]>
          ).map(([key, label]) => (
            <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAiInMd}
              onChange={(e) => setIncludeAiInMd(e.target.checked)}
            />
            Include AI chat in Markdown
          </label>
        </div>

        {/* Export format cards */}
        <div className="space-y-2.5">
          {[
            {
              id: 'pdf' as const,
              icon: FileText,
              title: 'Flattened PDF',
              desc: 'Every highlight, drawing, shape, note, stamp, and blank page baked into a standard PDF.',
            },
            {
              id: 'lpdf' as const,
              icon: Archive,
              title: '.lpdf Bundle (Round-Trip)',
              desc: 'Original PDF + annotations.json + notebook pages + manifest. Re-import anytime.',
            },
            {
              id: 'md' as const,
              icon: FileArchive,
              title: 'Markdown Digest (.md)',
              desc: 'Structured summary of highlights, sticky notes, bookmarks, and Lumi AI explanations.',
            },
            {
              id: 'zip' as const,
              icon: ImageIcon,
              title: 'ZIP — PNGs + annotations.json',
              desc: 'High-DPI rendered PNG images of every annotated page plus raw annotation JSON.',
            },
          ].map(({ id, icon: Icon, title, desc }) => (
            <button
              key={id}
              type="button"
              disabled={!!busy}
              onClick={() => runExport(id)}
              className="w-full text-left p-3.5 rounded-xl border flex items-start gap-3 transition hover:shadow-sm cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            >
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {busy === id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Icon className="w-4 h-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm">{title}</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                  {busy === id && progress ? progress : desc}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
