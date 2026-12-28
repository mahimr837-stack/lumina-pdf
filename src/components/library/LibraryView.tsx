import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  Search,
  Trash2,
} from 'lucide-react';
import {
  db,
  deleteDocumentCascade,
  getAllDocuments,
  getStorageStats,
  loadDocumentAnnotations,
  saveDocument,
} from '../../db/database';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { PdfDocumentRecord, StorageStats } from '../../types/workspace';
import {
  exportLpdfBundle,
  getExportBaseName,
  importLpdfBundle,
} from '../../services/exportService';
import { extractAllPagesText, loadPdfDocument } from '../../services/pdfEngine';
import { createId, downloadBlob, formatBytes, formatRelativeTime } from '../../utils/id';

export const LibraryView: React.FC = () => {
  const { openDocument, setView, pushToast } = useWorkspaceStore();
  const [docs, setDocs] = useState<PdfDocumentRecord[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'size'>('recent');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const importRef = useRef<HTMLInputElement>(null);

  const reload = async () => {
    const [d, s] = await Promise.all([getAllDocuments(), getStorageStats()]);
    setDocs(d);
    setStats(s);
  };

  useEffect(() => {
    reload();
  }, []);

  const filtered = docs
    .filter((d) =>
      `${d.title} ${d.fileName}`.toLowerCase().includes(query.trim().toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'size') return b.fileSize - a.fileSize;
      return b.lastOpenedAt - a.lastOpenedAt;
    });

  const handleDelete = async (doc: PdfDocumentRecord) => {
    await deleteDocumentCascade(doc.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(doc.id);
      return next;
    });
    pushToast(`Deleted "${doc.title}"`, 'info');
    reload();
  };

  const handleExportSelected = async () => {
    for (const id of selectedIds) {
      const doc = docs.find((d) => d.id === id);
      if (!doc) continue;
      const anns = await loadDocumentAnnotations(doc.id);
      const blob = await exportLpdfBundle(
        doc,
        anns.highlights,
        anns.strokes,
        anns.notes,
        anns.stamps,
        anns.notebookPages
      );
      downloadBlob(blob, `${getExportBaseName(doc.title)}.lpdf`);
    }
    pushToast(`Exported ${selectedIds.size} .lpdf bundle(s)`, 'success');
  };

  const handleImport = async (file: File) => {
    try {
      const { pdfBytes, data } = await importLpdfBundle(file);
      const pdf = await loadPdfDocument(pdfBytes);
      const extractedTextByPage = await extractAllPagesText(pdf);
      const docId = createId('doc');
      const surfaceIdMap = new Map<string, string>();
      const blankPages = (data.blankPages || []).map((bp) => {
        const newId = createId('bp');
        surfaceIdMap.set(bp.id, newId);
        return {
          ...bp,
          id: newId,
          strokes: (bp.strokes || []).map((s) => ({
            ...s,
            id: createId('str'),
            docId,
            surfaceId: newId,
          })),
        };
      });
      const notebookPages = (data.notebookPages || []).map((p) => {
        const newId = createId('nb');
        surfaceIdMap.set(p.id, newId);
        return {
          ...p,
          id: newId,
          docId,
          strokes: (p.strokes || []).map((s) => ({
            ...s,
            id: createId('str'),
            docId,
            surfaceId: newId,
          })),
        };
      });
      const doc: PdfDocumentRecord = {
        id: docId,
        title: data.title || file.name.replace(/\.lpdf$/i, ''),
        fileName: data.fileName || file.name.replace(/\.lpdf$/i, '.pdf'),
        fileSize: pdfBytes.byteLength,
        pageCount: pdf.numPages,
        pdfBytes,
        extractedTextByPage,
        ocrTextByPage: {},
        rotations: data.rotations || {},
        bookmarks: data.bookmarks || [],
        blankPages,
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
      };
      await saveDocument(doc);
      if (data.highlights?.length) {
        await db.highlights.bulkPut(
          data.highlights.map((h) => ({ ...h, id: createId('hl'), docId }))
        );
      }
      if (data.strokes?.length) {
        await db.strokes.bulkPut(
          data.strokes.map((s) => ({
            ...s,
            id: createId('str'),
            docId,
            surfaceId: s.surfaceId ? (surfaceIdMap.get(s.surfaceId) ?? s.surfaceId) : undefined,
          }))
        );
      }
      if (data.notes?.length) {
        await db.notes.bulkPut(
          data.notes.map((n) => ({ ...n, id: createId('note'), docId }))
        );
      }
      if (data.stamps?.length) {
        await db.stamps.bulkPut(
          data.stamps.map((st) => ({ ...st, id: createId('stp'), docId }))
        );
      }
      if (notebookPages.length) {
        await db.notebookPages.bulkPut(notebookPages);
      }
      pdf.destroy();
      pushToast(`Imported "${doc.title}"`, 'success');
      reload();
    } catch (err) {
      pushToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Library</h1>
            <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              All PDFs and annotations stored locally in IndexedDB on this browser.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={handleExportSelected}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Download className="w-4 h-4" />
                Export {selectedIds.size} as .lpdf
              </button>
            )}
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium border cursor-pointer"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <FolderOpen className="w-4 h-4" />
              Import .lpdf
            </button>
            <button
              type="button"
              onClick={() => setView('home')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              + Add PDF
            </button>
          </div>
        </div>

        {/* Storage bar */}
        {stats && (
          <div
            className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-3">
              <HardDrive className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              <div className="text-sm">
                <span className="font-semibold">{formatBytes(stats.pdfBytes)}</span> used across{' '}
                <span className="font-semibold">{stats.docCount}</span> documents
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs" style={{ color: 'var(--fg-muted)' }}>
              <span>{stats.highlightsCount} highlights</span>
              <span>{stats.strokesCount} strokes</span>
              <span>{stats.notesCount} notes</span>
              <span>{stats.stampsCount} stamps</span>
              <span>{stats.flashcardsCount} flashcards</span>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex-1 min-w-[220px] flex items-center gap-2 px-3 py-2 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <Search className="w-4 h-4" style={{ color: 'var(--fg-muted)' }} />
            <input
              type="text"
              placeholder="Search documents..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'title' | 'size')}
            className="px-3 py-2 rounded-xl border text-sm outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--fg)' }}
          >
            <option value="recent">Last opened</option>
            <option value="title">Title (A–Z)</option>
            <option value="size">File size</option>
          </select>
        </div>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div
            className="rounded-2xl border p-12 text-center"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <div className="font-medium">No documents yet</div>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Upload a PDF or try the built-in sample guide from Home.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((doc) => {
              const checked = selectedIds.has(doc.id);
              return (
                <div
                  key={doc.id}
                  className="rounded-2xl border p-4 flex flex-col gap-3 transition hover:shadow-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: checked ? 'var(--accent)' : 'var(--border)',
                  }}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(doc.id);
                          else next.delete(doc.id);
                          return next;
                        });
                      }}
                      className="mt-1 cursor-pointer"
                      aria-label={`Select ${doc.title}`}
                    />
                    <button
                      type="button"
                      onClick={() => openDocument(doc.id, 1)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="font-semibold text-sm line-clamp-2">{doc.title}</div>
                      <div className="text-xs mt-1 truncate" style={{ color: 'var(--fg-muted)' }}>
                        {doc.fileName}
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                    <div className="flex items-center gap-2">
                      <span>{doc.pageCount}p</span>
                      <span>·</span>
                      <span>{formatBytes(doc.fileSize)}</span>
                      {doc.bookmarks?.length > 0 && (
                        <span className="inline-flex items-center gap-0.5">
                          <Bookmark className="w-3 h-3" /> {doc.bookmarks.length}
                        </span>
                      )}
                    </div>
                    <span>{formatRelativeTime(doc.lastOpenedAt)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDocument(doc.id, 1)}
                      className="flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      Open Reader
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      title="Delete document"
                      className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                      style={{ color: 'var(--danger)' }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <input
          ref={importRef}
          type="file"
          accept=".lpdf,.zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImport(f);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
};
