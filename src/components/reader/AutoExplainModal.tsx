import React from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ExplainStyle } from '../../types/workspace';

export const AutoExplainModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { aiSettings, updateAiSettings, setView, setAutoExplainModalOpen } = useWorkspaceStore();

  const styles: Array<{ id: ExplainStyle; label: string; desc: string }> = [
    { id: 'concise', label: 'Concise', desc: 'Short bullet points, quick takeaways.' },
    { id: 'detailed', label: 'Detailed', desc: 'Thorough explanation with structure and examples.' },
    { id: 'beginner', label: 'Beginner-friendly', desc: 'Plain language with intuitive analogies.' },
    { id: 'exam', label: 'Exam prep', desc: 'Definitions, formulas, and likely test questions.' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-bold flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            Auto-Explain Settings
          </h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
            Explanation style
          </div>
          <div className="grid grid-cols-1 gap-2">
            {styles.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => updateAiSettings({ explainStyle: s.id })}
                className="text-left p-3 rounded-xl border cursor-pointer"
                style={{
                  borderColor: aiSettings.explainStyle === s.id ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: aiSettings.explainStyle === s.id ? 'var(--accent-soft)' : 'var(--bg)',
                }}
              >
                <div className="text-sm font-semibold">{s.label}</div>
                <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>{s.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
            Response language
          </div>
          <select
            value={aiSettings.targetLanguage}
            onChange={(e) => updateAiSettings({ targetLanguage: e.target.value })}
            className="w-full h-9 px-3 rounded-lg border text-sm outline-none"
            style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
          >
            <option>English</option>
            <option>Bangla</option>
            <option>Hindi</option>
            <option>Arabic</option>
            <option>Spanish</option>
            <option>French</option>
          </select>
        </div>

        <div className="pt-2 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--border)' }}>
          <span style={{ color: 'var(--fg-muted)' }}>
            Provider: <strong>{aiSettings.provider}</strong> ({aiSettings.apiKey ? 'Key set' : 'Local mode'})
          </span>
          <button
            type="button"
            onClick={() => {
              setAutoExplainModalOpen(false);
              setView('settings');
            }}
            className="font-semibold cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            Configure AI Key →
          </button>
        </div>
      </div>
    </div>
  );
};
