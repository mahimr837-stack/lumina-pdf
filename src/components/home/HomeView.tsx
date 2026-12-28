import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  ScanText,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { getAllDocuments, saveDocument } from '../../db/database';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { PdfDocumentRecord } from '../../types/workspace';
import {
  createSamplePdf,
  extractAllPagesText,
  loadPdfDocument,
} from '../../services/pdfEngine';
import { ocrPdfDocument, type OcrLanguage } from '../../services/ocrService';
import { createId, formatBytes, formatRelativeTime } from '../../utils/id';
import { importLpdfBundle } from '../../services/exportService';
import { db } from '../../db/database';

export const HomeView: React.FC = () => {
  const { openDocument, setView, pushToast } = useWorkspaceStore();
  const [recentDocs, setRecentDocs] = useState<PdfDocumentRecord[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrLang, setOcrLang] = useState<OcrLanguage>('eng+ben');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);
  const lpdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getAllDocuments().then((docs) => setRecentDocs(docs.slice(0, 6)));
  }, []);

  const ingestPdfFile = async (file: File, forceOcr = false) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && !file.type.includes('pdf')) {
      pushToast('Please select a PDF file.', 'warning');
      return;
    }
    try {
      setBusy(forceOcr ? 'Loading PDF for OCR...' : 'Indexing PDF locally...');
      setOcrProgress(0);
      const bytes = await file.arrayBuffer();
      const pdf = await loadPdfDocument(bytes);
      const extractedTextByPage = await extractAllPagesText(pdf);
      let ocrTextByPage: Record<number, string> = {};

      if (forceOcr) {
        ocrTextByPage = await ocrPdfDocument(pdf, ocrLang, (p) => {
          setBusy(p.status);
          setOcrProgress(p.progress);
        });
      }

      const doc: PdfDocumentRecord = {
        id: createId('doc'),
        title: file.name.replace(/\.pdf$/i, ''),
        fileName: file.name,
        fileSize: bytes.byteLength,
        pageCount: pdf.numPages,
        pdfBytes: bytes,
        extractedTextByPage,
        ocrTextByPage,
        rotations: {},
        bookmarks: [],
        blankPages: [],
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
      };
      await saveDocument(doc);
      pdf.destroy();
      pushToast(`Opened "${doc.title}" (${doc.pageCount} pages)`, 'success');
      openDocument(doc.id, 1);
    } catch (err) {
      pushToast(`Failed to open PDF: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(null);
      setOcrProgress(0);
    }
  };

  const handleImportLpdf = async (file: File) => {
    try {
      setBusy('Importing .lpdf bundle...');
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
      pushToast(`Imported "${doc.title}" with all annotations`, 'success');
      openDocument(docId, 1);
    } catch (err) {
      pushToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleLoadSample = async () => {
    try {
      setBusy('Creating sample study guide...');
      const sample = await createSamplePdf();
      const pdf = await loadPdfDocument(sample.bytes);
      const extractedTextByPage = await extractAllPagesText(pdf);
      const doc: PdfDocumentRecord = {
        id: createId('doc'),
        title: sample.title,
        fileName: sample.fileName,
        fileSize: sample.bytes.byteLength,
        pageCount: sample.pageCount,
        pdfBytes: sample.bytes,
        extractedTextByPage,
        ocrTextByPage: {},
        rotations: {},
        bookmarks: [1],
        blankPages: [],
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
      };
      await saveDocument(doc);
      pdf.destroy();
      pushToast('Sample Study Guide ready!', 'success');
      openDocument(doc.id, 1);
    } catch (err) {
      pushToast(`Could not create sample PDF: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.lpdf')) {
      handleImportLpdf(file);
    } else {
      ingestPdfFile(file, false);
    }
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div
      className="flex-1 overflow-y-auto p-6 md:p-10"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium" style={{ color: 'var(--accent)' }}>
              Welcome to Lumina PDF
            </p>
            <h1 className="text-3xl font-bold tracking-tight mt-0.5">{greeting}</h1>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Local-first PDF reading, rich annotations, OCR, study tools, and AI assistance — everything stays on your device.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={!!busy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold shadow-sm transition cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Sparkles className="w-4 h-4" />
            Try Sample PDF
          </button>
        </header>

        {/* Dropzone */}
        <section
          className="rounded-2xl border-2 border-dashed p-8 md:p-10 text-center transition-all"
          style={{
            backgroundColor: dragOver ? 'var(--accent-soft)' : 'var(--bg-elevated)',
            borderColor: dragOver ? 'var(--accent)' : 'var(--border)',
          }}
        >
          {busy ? (
            <div className="flex flex-col items-center gap-3 py-4">
              <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--accent)' }} />
              <div className="text-sm font-medium">{busy}</div>
              {ocrProgress > 0 && (
                <div className="w-64 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.round(ocrProgress * 100)}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <FileUp className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-xl font-semibold">Upload a PDF or .lpdf Bundle</h2>
                <p className="text-sm mt-1 max-w-lg mx-auto" style={{ color: 'var(--fg-muted)' }}>
                  Drag and drop anywhere on this screen, or pick an upload mode below. For scanned or Bangla PDFs, use Extract text (OCR).
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <FileUp className="w-4 h-4" />
                  Upload documents
                </button>

                <div className="inline-flex items-center rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                  <button
                    type="button"
                    onClick={() => ocrInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium cursor-pointer transition"
                    style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--fg)' }}
                  >
                    <ScanText className="w-4 h-4" />
                    Extract text (OCR)
                  </button>
                  <select
                    aria-label="OCR language"
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value as OcrLanguage)}
                    className="px-2.5 py-2.5 text-xs font-medium outline-none cursor-pointer border-l"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border)',
                      color: 'var(--fg)',
                    }}
                  >
                    <option value="eng">English</option>
                    <option value="ben">Bangla</option>
                    <option value="eng+ben">EN + BN</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => lpdfInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border cursor-pointer"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
                >
                  <FolderOpen className="w-4 h-4" />
                  Import .lpdf
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) ingestPdfFile(f, false);
              e.target.value = '';
            }}
          />
          <input
            ref={ocrInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) ingestPdfFile(f, true);
              e.target.value = '';
            }}
          />
          <input
            ref={lpdfInputRef}
            type="file"
            accept=".lpdf,.zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportLpdf(f);
              e.target.value = '';
            }}
          />
        </section>

        {/* Quick launch cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setView('rooms')}
            className="text-left p-5 rounded-2xl border transition hover:shadow-sm cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <Users className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-base">Study Rooms</h3>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Create a 6-character code to study live across tabs with synced pages, cursors, and chat.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setView('scan')}
            className="text-left p-5 rounded-2xl border transition hover:shadow-sm cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <ScanText className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-base">Scan Image (OCR)</h3>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Extract English or Bangla text from photos and screenshots locally using Tesseract.js.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setView('humanizer')}
            className="text-left p-5 rounded-2xl border transition hover:shadow-sm cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <Wand2 className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-base">Humanizer</h3>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Dual-pass EN & BN draft rewriter that softens robotic phrasing into natural prose.
            </p>
          </button>
        </section>

        {/* Recent documents */}
        {recentDocs.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Recent documents</h2>
              <button
                type="button"
                onClick={() => setView('library')}
                className="text-sm font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                View all
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => openDocument(doc.id, 1)}
                  className="text-left p-4 rounded-xl border transition hover:shadow-sm cursor-pointer flex items-start gap-3"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                >
                  <div
                    className="w-10 h-12 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm truncate">{doc.title}</div>
                    <div className="text-xs mt-1" style={{ color: 'var(--fg-muted)' }}>
                      {doc.pageCount} pages · {formatBytes(doc.fileSize)}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                      {formatRelativeTime(doc.lastOpenedAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
