import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Bookmark, Grid2X2, ListTree, Trash2, X } from 'lucide-react';

interface ReaderLeftPanelProps {
  pdf: PDFDocumentProxy;
  pageCount: number;
  currentPage: number;
  bookmarks: number[];
  textByPage: Record<number, string>;
  countsByPage: Record<number, number>;
  onJumpToPage: (page: number) => void;
  onRemoveBookmark: (page: number) => void;
  onClose: () => void;
}

interface OutlineItem {
  title: string;
  page: number;
  depth: number;
}

const PageThumbnail: React.FC<{
  pdf: PDFDocumentProxy;
  pageNum: number;
  active: boolean;
  bookmarked: boolean;
  annCount: number;
  onClick: () => void;
}> = ({ pdf, pageNum, active, bookmarked, annCount, onClick }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    pdf.getPage(pageNum).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const vp = page.getViewport({ scale: 0.24 });
      const canvas = canvasRef.current;
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      page.render({ canvasContext: ctx, viewport: vp } as never).promise.catch(() => {});
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNum]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-xl border p-1.5 flex flex-col items-center gap-1 cursor-pointer transition hover:shadow-sm"
      style={{
        borderColor: active ? 'var(--accent)' : 'var(--border)',
        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg)',
      }}
    >
      <div className="relative rounded overflow-hidden bg-white shadow-sm">
        <canvas ref={canvasRef} className="block max-w-full h-auto" />
        {bookmarked && (
          <div className="absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center" style={{ backgroundColor: 'var(--accent)', color: '#fff' }}>
            <Bookmark className="w-2.5 h-2.5" />
          </div>
        )}
      </div>
      <div className="w-full flex items-center justify-between px-1 text-[10px]" style={{ color: 'var(--fg-muted)' }}>
        <span className="font-semibold">p.{pageNum}</span>
        {annCount > 0 && (
          <span className="px-1 rounded font-mono" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
            {annCount}
          </span>
        )}
      </div>
    </button>
  );
};

export const ReaderLeftPanel: React.FC<ReaderLeftPanelProps> = ({
  pdf,
  pageCount,
  currentPage,
  bookmarks,
  textByPage,
  countsByPage,
  onJumpToPage,
  onRemoveBookmark,
  onClose,
}) => {
  const [tab, setTab] = useState<'pages' | 'outline' | 'bookmarks'>('pages');
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [outlineLoaded, setOutlineLoaded] = useState(false);

  const handleJump = (page: number) => {
    onJumpToPage(page);
    if (window.innerWidth < 768) {
      onClose();
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadOutline = async () => {
      try {
        const raw = await pdf.getOutline();
        const items: OutlineItem[] = [];
        const walk = async (entries: typeof raw, depth: number) => {
          if (!entries) return;
          for (const entry of entries) {
            let page = 1;
            try {
              const dest =
                typeof entry.dest === 'string'
                  ? await pdf.getDestination(entry.dest)
                  : entry.dest;
              if (dest && dest[0]) {
                const idx = await pdf.getPageIndex(dest[0] as never);
                page = idx + 1;
              }
            } catch {
              page = 1;
            }
            items.push({ title: entry.title || `Section (p.${page})`, page, depth });
            if (entry.items?.length) await walk(entry.items, depth + 1);
          }
        };
        await walk(raw, 0);

        // Fallback: infer headings from first line of each page if PDF has no outline
        if (!items.length) {
          for (let p = 1; p <= pageCount; p++) {
            const firstLine = (textByPage[p] || '')
              .split('\n')
              .map((l) => l.trim())
              .find((l) => l.length >= 4 && l.length <= 72);
            items.push({
              title: firstLine || `Page ${p}`,
              page: p,
              depth: 0,
            });
          }
        }
        if (!cancelled) {
          setOutline(items);
          setOutlineLoaded(true);
        }
      } catch {
        if (!cancelled) setOutlineLoaded(true);
      }
    };
    loadOutline();
    return () => {
      cancelled = true;
    };
  }, [pdf, pageCount, textByPage]);

  return (
    <>
      <div
        className="no-print md:hidden fixed inset-0 z-30 bg-black/40"
        onClick={onClose}
      />
      <aside
        className="no-print fixed md:static inset-y-0 left-0 z-40 w-60 md:w-56 shrink-0 border-r flex flex-col overflow-hidden shadow-xl md:shadow-none"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
      >
      <div className="h-11 px-1.5 border-b flex items-center gap-1 shrink-0" style={{ borderColor: 'var(--border)' }}>
        {(
          [
            ['pages', Grid2X2, 'Pages'],
            ['outline', ListTree, 'TOC'],
            ['bookmarks', Bookmark, 'Saved'],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="flex-1 h-8 rounded-lg flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer"
            style={{
              backgroundColor: tab === id ? 'var(--accent-soft)' : 'transparent',
              color: tab === id ? 'var(--accent)' : 'var(--fg-muted)',
            }}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close pages panel"
          className="p-1 rounded hover:opacity-75 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {tab === 'pages' &&
          Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
            <PageThumbnail
              key={p}
              pdf={pdf}
              pageNum={p}
              active={p === currentPage}
              bookmarked={bookmarks.includes(p)}
              annCount={countsByPage[p] || 0}
              onClick={() => handleJump(p)}
            />
          ))}

        {tab === 'outline' && (
          <div className="space-y-1">
            {!outlineLoaded ? (
              <p className="text-xs text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                Loading outline...
              </p>
            ) : (
              outline.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleJump(item.page)}
                  className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer hover:opacity-85"
                  style={{
                    paddingLeft: `${8 + Math.min(item.depth, 3) * 12}px`,
                    backgroundColor: item.page === currentPage ? 'var(--accent-soft)' : 'transparent',
                    color: item.page === currentPage ? 'var(--accent)' : 'var(--fg)',
                  }}
                >
                  <span className="truncate">{item.title}</span>
                  <span className="text-[10px] font-mono opacity-60 shrink-0">{item.page}</span>
                </button>
              ))
            )}
          </div>
        )}

        {tab === 'bookmarks' && (
          <div className="space-y-1.5">
            {bookmarks.length === 0 ? (
              <p className="text-xs text-center py-8" style={{ color: 'var(--fg-muted)' }}>
                No bookmarks yet. Click the bookmark icon in the toolbar to save pages.
              </p>
            ) : (
              [...bookmarks]
                .sort((a, b) => a - b)
                .map((p) => (
                  <div
                    key={p}
                    className="flex items-center justify-between px-2.5 py-2 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => handleJump(p)}
                      className="font-semibold cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      Page {p}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(p)}
                      className="p-1 cursor-pointer opacity-70 hover:opacity-100"
                      style={{ color: 'var(--danger)' }}
                      aria-label={`Remove bookmark page ${p}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
            )}
          </div>
        )}
      </div>
    </aside>
    </>
  );
};
