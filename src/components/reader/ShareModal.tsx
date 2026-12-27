import React from 'react';
import { FileCode2, Share2, Users, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  exportReadOnlyHtmlSnapshot,
  getExportBaseName,
} from '../../services/exportService';
import type {
  ChatMessage,
  HighlightAnnotation,
  PdfDocumentRecord,
  StickyNoteAnnotation,
} from '../../types/workspace';
import { downloadBlob } from '../../utils/id';

interface ShareModalProps {
  doc: PdfDocumentRecord;
  highlights: HighlightAnnotation[];
  notes: StickyNoteAnnotation[];
  chats: ChatMessage[];
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  doc,
  highlights,
  notes,
  chats,
  onClose,
}) => {
  const { setView, pushToast } = useWorkspaceStore();

  const handleExportSnapshot = () => {
    const blob = exportReadOnlyHtmlSnapshot(doc, highlights, notes, chats);
    downloadBlob(blob, `${getExportBaseName(doc.title)}-shared-snapshot.html`);
    pushToast('Saved read-only HTML study snapshot!', 'success');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-bold flex items-center gap-2">
            <Share2 className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            Share & Collaborate
          </h2>
          <button type="button" onClick={onClose} aria-label="Close share modal" className="p-1 rounded-lg cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            setView('rooms');
          }}
          className="w-full text-left p-4 rounded-xl border flex items-start gap-3 transition hover:shadow-sm cursor-pointer"
          style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
        >
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="font-semibold text-sm">Live Study Room (6-Char Code)</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              Sync pages, live cursors, highlights, and group chat in real time with a QR invite.
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleExportSnapshot}
          className="w-full text-left p-4 rounded-xl border flex items-start gap-3 transition hover:shadow-sm cursor-pointer"
          style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
        >
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <FileCode2 className="w-5 h-5" />
          </div>
          <div>
            <div className="font-semibold text-sm">Read-Only HTML Snapshot</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              Export a clean, self-contained, printable webpage with all highlights, notes, and AI answers to share anywhere.
            </div>
          </div>
        </button>
      </div>
    </div>
  );
};
