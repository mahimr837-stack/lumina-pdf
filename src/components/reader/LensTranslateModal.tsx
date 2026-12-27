import React, { useState } from 'react';
import { Languages, Loader2, X, Copy, Check } from 'lucide-react';
import { translateText } from '../../services/aiService';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { renderMarkdownWithMath } from '../../utils/renderMarkdown';

interface LensTranslateModalProps {
  pageNum: number;
  pageText: string;
  onClose: () => void;
}

const LANGUAGES = ['Bangla', 'English', 'Hindi', 'Arabic', 'Spanish', 'French', 'German', 'Japanese'];

export const LensTranslateModal: React.FC<LensTranslateModalProps> = ({
  pageNum,
  pageText,
  onClose,
}) => {
  const { aiSettings } = useWorkspaceStore();
  const [target, setTarget] = useState('Bangla');
  const [result, setResult] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const runTranslate = async () => {
    setLoading(true);
    try {
      const res = await translateText(aiSettings, pageText || 'No text extracted for this page.', target);
      setResult(res.data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
          <h2 className="font-bold flex items-center gap-2">
            <Languages className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            Lens Translator — Page {pageNum}
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b flex flex-wrap items-center gap-2" style={{ borderColor: 'var(--border)' }}>
          <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
            Translate into:
          </span>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="h-9 px-3 rounded-lg border text-sm outline-none"
            style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={loading}
            onClick={runTranslate}
            className="h-9 px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Translate Page
          </button>
          {result && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(result);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="ml-auto h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--border)' }}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          {result ? (
            <div
              className="lumi-prose text-sm leading-relaxed"
              dangerouslySetInnerHTML={{ __html: renderMarkdownWithMath(result) }}
            />
          ) : (
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
              Click <strong>Translate Page</strong> to translate the extracted text of page {pageNum} into {target}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
