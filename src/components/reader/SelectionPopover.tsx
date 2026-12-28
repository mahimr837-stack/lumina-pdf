import React from 'react';
import {
  BookA,
  Brain,
  FileText,
  HelpCircle,
  Languages,
  Lightbulb,
  StickyNote,
  Strikethrough,
  Underline,
  Volume2,
  X,
} from 'lucide-react';
import { DEFAULT_HIGHLIGHT_COLORS, type HighlightKind } from '../../types/workspace';

interface SelectionPopoverProps {
  x: number;
  y: number;
  selectedText: string;
  onHighlight: (kind: HighlightKind, color: string) => void;
  onAddNote: () => void;
  onExplain: () => void;
  onSummarize: () => void;
  onTranslate: () => void;
  onDefine: () => void;
  onQuiz: () => void;
  onMnemonic: () => void;
  onSpeak: () => void;
  onClose: () => void;
}

export const SelectionPopover: React.FC<SelectionPopoverProps> = ({
  x,
  y,
  selectedText,
  onHighlight,
  onAddNote,
  onExplain,
  onSummarize,
  onTranslate,
  onDefine,
  onQuiz,
  onMnemonic,
  onSpeak,
  onClose,
}) => {
  const popWidth = Math.min(340, Math.max(240, window.innerWidth - 24));
  const safeLeft = Math.max(12, Math.min(window.innerWidth - popWidth - 12, x - popWidth / 2));
  const safeTop = Math.max(56, Math.min(window.innerHeight - 160, y - 96));

  return (
    <div
      className="no-print fixed z-50 rounded-2xl border shadow-xl p-2 space-y-1.5 w-[min(340px,calc(100vw-24px))]"
      style={{
        left: `${safeLeft}px`,
        top: `${safeTop}px`,
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Row 1: Highlight colors + underline + strike + note */}
      <div className="flex items-center gap-1.5 px-1">
        {DEFAULT_HIGHLIGHT_COLORS.slice(0, 5).map((c) => (
          <button
            key={c}
            type="button"
            title={`Highlight (${c})`}
            onClick={() => onHighlight('highlight', c)}
            className="w-6 h-6 rounded-full border cursor-pointer hover:scale-110 transition-transform"
            style={{ backgroundColor: c, borderColor: 'var(--border)' }}
            aria-label={`Highlight ${c}`}
          />
        ))}
        <div className="w-px h-4 mx-0.5" style={{ backgroundColor: 'var(--border)' }} />
        <button
          type="button"
          title="Underline"
          onClick={() => onHighlight('underline', '#ef4444')}
          className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
          aria-label="Underline text"
        >
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title="Strikethrough"
          onClick={() => onHighlight('strike', '#ef4444')}
          className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
          aria-label="Strikethrough text"
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title="Pin sticky note"
          onClick={onAddNote}
          className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
          aria-label="Add sticky note"
        >
          <StickyNote className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title="Read selection aloud"
          onClick={onSpeak}
          className="p-1.5 rounded-lg hover:opacity-75 cursor-pointer"
          aria-label="Speak selection"
        >
          <Volume2 className="w-3.5 h-3.5" />
        </button>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:opacity-70 cursor-pointer"
          aria-label="Dismiss selection menu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Row 2: Zero-prompt AI actions */}
      <div className="flex flex-wrap items-center gap-1 pt-1 border-t" style={{ borderColor: 'var(--border)' }}>
        <button
          type="button"
          onClick={onExplain}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <Brain className="w-3 h-3" /> Explain
        </button>
        <button
          type="button"
          onClick={onSummarize}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
          style={{ borderColor: 'var(--border)' }}
        >
          <FileText className="w-3 h-3" /> Summarize
        </button>
        <button
          type="button"
          onClick={onTranslate}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
          style={{ borderColor: 'var(--border)' }}
        >
          <Languages className="w-3 h-3" /> Translate
        </button>
        <button
          type="button"
          onClick={onDefine}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
          style={{ borderColor: 'var(--border)' }}
        >
          <BookA className="w-3 h-3" /> Define
        </button>
        <button
          type="button"
          onClick={onQuiz}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
          style={{ borderColor: 'var(--border)' }}
        >
          <HelpCircle className="w-3 h-3" /> Quiz
        </button>
        <button
          type="button"
          onClick={onMnemonic}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
          style={{ borderColor: 'var(--border)' }}
        >
          <Lightbulb className="w-3 h-3" /> Mnemonic
        </button>
      </div>
      <div className="sr-only">{selectedText}</div>
    </div>
  );
};
