import React, { useState } from 'react';
import { Check, Copy, Loader2, Wand2 } from 'lucide-react';
import { humanizeText } from '../../services/aiService';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export const HumanizerView: React.FC = () => {
  const { aiSettings, pushToast } = useWorkspaceStore();
  const [draft, setDraft] = useState('');
  const [output, setOutput] = useState('');
  const [critique, setCritique] = useState('');
  const [language, setLanguage] = useState<'English' | 'Bangla'>('English');
  const [tone, setTone] = useState<'natural' | 'academic' | 'casual'>('natural');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

  const runHumanize = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    try {
      const res = await humanizeText(aiSettings, draft, language, tone);
      setOutput(res.data.rewritten);
      setCritique(res.data.critique);
      pushToast(`Humanized (${res.providerLabel})`, 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Wand2 className="w-6 h-6" style={{ color: 'var(--accent)' }} />
              Humanizer
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Dual-pass English & Bangla rewriter: rewrites stiff drafts with natural cadence, then runs a second-pass critique check.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'English' | 'Bangla')}
              className="h-9 px-3 rounded-lg border text-sm outline-none"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--fg)' }}
            >
              <option value="English">English</option>
              <option value="Bangla">Bangla</option>
            </select>
            <select
              aria-label="Tone"
              value={tone}
              onChange={(e) => setTone(e.target.value as 'natural' | 'academic' | 'casual')}
              className="h-9 px-3 rounded-lg border text-sm outline-none"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--fg)' }}
            >
              <option value="natural">Natural</option>
              <option value="academic">Academic</option>
              <option value="casual">Casual</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            className="rounded-2xl border p-4 flex flex-col gap-3 min-h-[340px]"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Input Draft</span>
              <span style={{ color: 'var(--fg-muted)' }}>{countWords(draft)} words</span>
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Paste AI-generated or stiff text here..."
              className="flex-1 w-full rounded-xl border p-3 text-sm leading-relaxed outline-none resize-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            />
            <button
              type="button"
              disabled={!draft.trim() || busy}
              onClick={runHumanize}
              className="py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              Humanize Text
            </button>
          </div>

          <div
            className="rounded-2xl border p-4 flex flex-col gap-3 min-h-[340px]"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Polished Output</span>
              <div className="flex items-center gap-2">
                <span style={{ color: 'var(--fg-muted)' }}>{countWords(output)} words</span>
                <button
                  type="button"
                  disabled={!output}
                  onClick={() => {
                    navigator.clipboard.writeText(output);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="px-2.5 py-1 rounded-lg border inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border)' }}
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <textarea
              readOnly
              value={output}
              placeholder="Your humanized rewrite will appear here..."
              className="flex-1 w-full rounded-xl border p-3 text-sm leading-relaxed outline-none resize-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            />
            {critique && (
              <div
                className="rounded-xl p-3 text-xs border"
                style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
              >
                <strong>Second-pass review:</strong> {critique}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
