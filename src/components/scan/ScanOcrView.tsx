import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus,
  ImagePlus,
  Loader2,
  ScanText,
} from 'lucide-react';
import { ocrImageSource, type OcrLanguage } from '../../services/ocrService';
import { imageFileToPdfBytes } from '../../services/pdfEngine';
import { saveDocument } from '../../db/database';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { createId, downloadBlob } from '../../utils/id';

export const ScanOcrView: React.FC = () => {
  const { openDocument, pushToast } = useWorkspaceStore();
  const [lang, setLang] = useState<OcrLanguage>('eng+ben');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const pickFile = (f: File) => {
    setFile(f);
    setText('');
    setPreviewUrl(URL.createObjectURL(f));
  };

  const runOcr = async () => {
    if (!file) return;
    setBusy(true);
    setProgress(0);
    try {
      const out = await ocrImageSource(file, lang, (p) => {
        setStatus(p.status);
        setProgress(p.progress);
      });
      setText(out || '(No readable text detected.)');
      pushToast('OCR completed!', 'success');
    } catch (err) {
      pushToast(`OCR failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const saveAsPdf = async () => {
    if (!file) return;
    try {
      const { bytes, pageCount } = await imageFileToPdfBytes(file);
      const id = createId('doc');
      await saveDocument({
        id,
        title: `Scan — ${file.name.replace(/\.[^.]+$/, '')}`,
        fileName: `${file.name.replace(/\.[^.]+$/, '')}.pdf`,
        fileSize: bytes.byteLength,
        pageCount,
        pdfBytes: bytes,
        extractedTextByPage: { 1: text },
        ocrTextByPage: { 1: text },
        rotations: {},
        bookmarks: [],
        blankPages: [],
        createdAt: Date.now(),
        lastOpenedAt: Date.now(),
      });
      pushToast('Saved scanned image as PDF in library!', 'success');
      openDocument(id, 1);
    } catch (err) {
      pushToast(`Could not convert image to PDF: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <ScanText className="w-6 h-6" style={{ color: 'var(--accent)' }} />
              Scan Image (OCR)
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Extract English or Bangla text from screenshots, photos, or scanned pages locally via Tesseract.js.
            </p>
          </div>
          <select
            aria-label="OCR language"
            value={lang}
            onChange={(e) => setLang(e.target.value as OcrLanguage)}
            className="h-9 px-3 rounded-lg border text-sm outline-none"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--fg)' }}
          >
            <option value="eng">English</option>
            <option value="ben">Bangla</option>
            <option value="eng+ben">English + Bangla</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Input Image */}
          <div
            className="rounded-2xl border-2 border-dashed p-5 flex flex-col items-center justify-center min-h-[320px] gap-4"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) pickFile(f);
            }}
          >
            {previewUrl ? (
              <img src={previewUrl} alt="OCR preview" className="max-h-64 rounded-lg object-contain border" />
            ) : (
              <div className="text-center space-y-2">
                <ImagePlus className="w-10 h-10 mx-auto opacity-40" />
                <div className="text-sm font-medium">Drop a PNG or JPG image here</div>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                {file ? 'Choose another image' : 'Browse image'}
              </button>
              <button
                type="button"
                disabled={!file || busy}
                onClick={runOcr}
                className="px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Extract Text
              </button>
            </div>
            {busy && (
              <div className="w-full max-w-xs space-y-1 text-center">
                <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                  <div className="h-full transition-all" style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: 'var(--accent)' }} />
                </div>
                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                  {status || 'Processing...'} ({Math.round(progress * 100)}%)
                </div>
              </div>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) pickFile(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Output Text */}
          <div
            className="rounded-2xl border p-4 flex flex-col gap-3 min-h-[320px]"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold">Extracted Text</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!text}
                  onClick={() => {
                    navigator.clipboard.writeText(text);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="px-2.5 py-1 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border)' }}
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  disabled={!text}
                  onClick={() =>
                    downloadBlob(new Blob([text], { type: 'text/plain' }), 'ocr-extract.txt')
                  }
                  className="px-2.5 py-1 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <Download className="w-3 h-3" /> .txt
                </button>
                <button
                  type="button"
                  disabled={!file}
                  onClick={saveAsPdf}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <FilePlus className="w-3 h-3" /> Save to PDF
                </button>
              </div>
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Extracted text will appear here..."
              className="flex-1 w-full rounded-xl border p-3 text-xs leading-relaxed outline-none resize-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
