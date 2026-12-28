import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface DocumentSearchBarProps {
  textByPage: Record<number, string>;
  onJumpToPage: (page: number) => void;
}

interface SearchHit {
  page: number;
  snippet: string;
}

export const DocumentSearchBar: React.FC<DocumentSearchBarProps> = ({
  textByPage,
  onJumpToPage,
}) => {
  const { setSearchBarOpen } = useWorkspaceStore();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: SearchHit[] = [];
    for (const [pageKey, raw] of Object.entries(textByPage).sort(
      (a, b) => Number(a[0]) - Number(b[0])
    )) {
      const page = Number(pageKey);
      const lower = raw.toLowerCase();
      let pos = 0;
      while ((pos = lower.indexOf(q, pos)) !== -1) {
        const start = Math.max(0, pos - 35);
        const end = Math.min(raw.length, pos + q.length + 45);
        results.push({
          page,
          snippet: raw.slice(start, end).replace(/\s+/g, ' ').trim(),
        });
        pos += q.length;
        if (results.length >= 100) return results;
      }
    }
    return results;
  }, [query, textByPage]);

  const jump = (idx: number) => {
    if (!hits.length) return;
    const wrapped = (idx + hits.length) % hits.length;
    setActiveIdx(wrapped);
    onJumpToPage(hits[wrapped].page);
  };

  return (
    <div
      className="no-print border-b px-4 py-2 flex flex-wrap items-center gap-2 z-20"
      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setSearchBarOpen(false);
        }
      }}
    >
      <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--fg-muted)' }} />
      <input
        autoFocus
        type="text"
        placeholder="Search inside document..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActiveIdx(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') jump(e.shiftKey ? activeIdx - 1 : activeIdx + 1);
          if (e.key === 'Escape') setSearchBarOpen(false);
        }}
        className="flex-1 min-w-[180px] text-sm bg-transparent outline-none"
      />

      {query.trim().length >= 2 && (
        <span className="text-xs font-mono" style={{ color: 'var(--fg-muted)' }}>
          {hits.length === 0 ? '0 matches' : `${Math.min(activeIdx + 1, hits.length)} / ${hits.length}`}
        </span>
      )}

      <button
        type="button"
        disabled={!hits.length}
        onClick={() => jump(activeIdx - 1)}
        className="p-1 rounded hover:opacity-75 disabled:opacity-30 cursor-pointer"
        aria-label="Previous match"
      >
        <ChevronUp className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!hits.length}
        onClick={() => jump(activeIdx + 1)}
        className="p-1 rounded hover:opacity-75 disabled:opacity-30 cursor-pointer"
        aria-label="Next match"
      >
        <ChevronDown className="w-4 h-4" />
      </button>

      {hits.length > 0 && (
        <div className="hidden lg:block max-w-sm truncate text-xs px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--fg-muted)' }}>
          p.{hits[Math.min(activeIdx, hits.length - 1)]?.page}: “{hits[Math.min(activeIdx, hits.length - 1)]?.snippet}”
        </div>
      )}

      <button
        type="button"
        onClick={() => setSearchBarOpen(false)}
        className="p-1 rounded hover:opacity-75 cursor-pointer"
        aria-label="Close search"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
