import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  BlankPageRecord,
  ChatMessage,
  HighlightAnnotation,
  ImageStampAnnotation,
  NotebookPageRecord,
  PaperStyle,
  PdfDocumentRecord,
  StickyNoteAnnotation,
  StrokeAnnotation,
} from '../types/workspace';
import { hexToRgb, safeFileName } from '../utils/id';

export interface ExportLayerOptions {
  includeHighlights: boolean;
  includeStrokes: boolean;
  includeNotes: boolean;
  includeStamps: boolean;
  includeBlankPages: boolean;
}

export class PdfExportEncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfExportEncryptionError';
  }
}

export interface LpdfBundleData {
  version: number;
  title: string;
  fileName: string;
  exportedAt: string;
  rotations: Record<number, number>;
  bookmarks: number[];
  blankPages: BlankPageRecord[];
  highlights: HighlightAnnotation[];
  strokes: StrokeAnnotation[];
  notes: StickyNoteAnnotation[];
  stamps: ImageStampAnnotation[];
  notebookPages: NotebookPageRecord[];
}

function drawPaperPattern(
  page: ReturnType<PDFDocument['addPage']>,
  paper: PaperStyle,
  width: number,
  height: number
) {
  if (paper === 'white') return;
  if (paper === 'ruled') {
    const step = 28;
    for (let y = height - 48; y > 32; y -= step) {
      page.drawLine({
        start: { x: 28, y },
        end: { x: width - 28, y },
        thickness: 0.6,
        color: rgb(0.23, 0.36, 0.86),
        opacity: 0.2,
      });
    }
    page.drawLine({
      start: { x: 64, y: 24 },
      end: { x: 64, y: height - 24 },
      thickness: 0.8,
      color: rgb(0.85, 0.28, 0.28),
      opacity: 0.22,
    });
    return;
  }
  if (paper === 'grid') {
    const step = 22;
    for (let x = step; x < width; x += step) {
      page.drawLine({
        start: { x, y: 0 },
        end: { x, y: height },
        thickness: 0.4,
        color: rgb(0.4, 0.4, 0.4),
        opacity: 0.16,
      });
    }
    for (let y = step; y < height; y += step) {
      page.drawLine({
        start: { x: 0, y },
        end: { x: width, y },
        thickness: 0.4,
        color: rgb(0.4, 0.4, 0.4),
        opacity: 0.16,
      });
    }
    return;
  }
  if (paper === 'engineering') {
    page.drawRectangle({
      x: 0,
      y: 0,
      width,
      height,
      color: rgb(0.96, 0.98, 0.97),
    });
    for (let x = 18; x < width; x += 18) {
      const major = x % 90 === 0;
      page.drawLine({
        start: { x, y: 0 },
        end: { x, y: height },
        thickness: major ? 0.7 : 0.35,
        color: rgb(0.06, 0.46, 0.43),
        opacity: major ? 0.26 : 0.12,
      });
    }
    for (let y = 18; y < height; y += 18) {
      const major = y % 90 === 0;
      page.drawLine({
        start: { x: 0, y },
        end: { x: width, y },
        thickness: major ? 0.7 : 0.35,
        color: rgb(0.06, 0.46, 0.43),
        opacity: major ? 0.26 : 0.12,
      });
    }
  }
}

function drawStrokeOnPdfPage(
  page: ReturnType<PDFDocument['addPage']>,
  stroke: StrokeAnnotation,
  width: number,
  height: number
) {
  const c = hexToRgb(stroke.color);
  const color = rgb(c.r, c.g, c.b);
  const thickness = Math.max(0.75, stroke.strokeWidth * 0.9);
  const opacity = stroke.opacity ?? 1;

  if (stroke.kind === 'ink' && stroke.points && stroke.points.length > 1) {
    for (let i = 1; i < stroke.points.length; i++) {
      const p1 = stroke.points[i - 1];
      const p2 = stroke.points[i];
      page.drawLine({
        start: { x: p1.x * width, y: height - p1.y * height },
        end: { x: p2.x * width, y: height - p2.y * height },
        thickness,
        color,
        opacity,
      });
    }
    return;
  }

  if (stroke.start && stroke.end) {
    const x1 = stroke.start.x * width;
    const y1 = height - stroke.start.y * height;
    const x2 = stroke.end.x * width;
    const y2 = height - stroke.end.y * height;

    if (stroke.kind === 'rect') {
      page.drawRectangle({
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
        borderColor: color,
        borderWidth: thickness,
        borderOpacity: opacity,
      });
    } else if (stroke.kind === 'ellipse') {
      page.drawEllipse({
        x: (x1 + x2) / 2,
        y: (y1 + y2) / 2,
        xScale: Math.max(1, Math.abs(x2 - x1) / 2),
        yScale: Math.max(1, Math.abs(y2 - y1) / 2),
        borderColor: color,
        borderWidth: thickness,
        borderOpacity: opacity,
      });
    } else if (stroke.kind === 'arrow') {
      page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        thickness,
        color,
        opacity,
      });
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(8, thickness * 4.5);
      for (const delta of [Math.PI / 6, -Math.PI / 6]) {
        page.drawLine({
          start: { x: x2, y: y2 },
          end: {
            x: x2 - headLen * Math.cos(angle + delta),
            y: y2 - headLen * Math.sin(angle + delta),
          },
          thickness,
          color,
          opacity,
        });
      }
    }
  }
}

function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r/g, '').split('\n');
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= maxChars) {
        current = (current + ' ' + word).trim();
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; isPng: boolean } {
  const [header, b64] = dataUrl.split(',');
  const isPng = header.includes('png');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { bytes, isPng };
}

function sanitizePdfText(text: string): string {
  // Standard Helvetica only supports WinAnsi printable ASCII/Latin-1 reliably
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

export async function exportFlattenedPdf(
  doc: PdfDocumentRecord,
  highlights: HighlightAnnotation[],
  strokes: StrokeAnnotation[],
  notes: StickyNoteAnnotation[],
  stamps: ImageStampAnnotation[],
  options: ExportLayerOptions
): Promise<Blob> {
  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(doc.pdfBytes.slice(0), { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('encrypt')) {
      throw new PdfExportEncryptionError(
        'This PDF is encrypted/protected and cannot be flattened directly. Try the ".lpdf bundle" or "ZIP — PNGs + annotations.json" export instead.'
      );
    }
    throw err;
  }

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const originalPages = pdfDoc.getPages();

  // Draw annotations onto original pages
  for (let idx = 0; idx < originalPages.length; idx++) {
    const pageNum = idx + 1;
    const page = originalPages[idx];
    const { width, height } = page.getSize();

    // Highlights, underlines, strikes, region highlights
    if (options.includeHighlights) {
      const pageHighlights = highlights.filter((h) => h.page === pageNum);
      for (const h of pageHighlights) {
        const c = hexToRgb(h.color);
        const color = rgb(c.r, c.g, c.b);
        for (const rect of h.rects) {
          const x = rect.x * width;
          const y = height - (rect.y + rect.h) * height;
          const w = rect.w * width;
          const rH = rect.h * height;
          if (h.kind === 'highlight' || h.kind === 'region') {
            page.drawRectangle({
              x,
              y,
              width: w,
              height: rH,
              color,
              opacity: h.kind === 'region' ? Math.min(0.32, h.opacity) : Math.min(0.42, h.opacity),
              borderColor: h.kind === 'region' ? color : undefined,
              borderWidth: h.kind === 'region' ? 1.2 : 0,
            });
          } else if (h.kind === 'underline') {
            page.drawRectangle({
              x,
              y: y - 1,
              width: w,
              height: 1.6,
              color,
              opacity: Math.max(0.75, h.opacity),
            });
          } else if (h.kind === 'strike') {
            page.drawRectangle({
              x,
              y: y + rH * 0.45,
              width: w,
              height: 1.5,
              color,
              opacity: Math.max(0.75, h.opacity),
            });
          }
        }
      }
    }

    // Ink strokes & shapes (on PDF page, not blank/notebook surfaces)
    if (options.includeStrokes) {
      const pageStrokes = strokes.filter((s) => s.page === pageNum && !s.surfaceId);
      for (const s of pageStrokes) {
        drawStrokeOnPdfPage(page, s, width, height);
      }
    }

    // Image stamps
    if (options.includeStamps) {
      const pageStamps = stamps.filter((st) => st.page === pageNum);
      for (const st of pageStamps) {
        try {
          const { bytes, isPng } = dataUrlToBytes(st.dataUrl);
          const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
          page.drawImage(embedded, {
            x: st.x * width,
            y: height - (st.y + st.h) * height,
            width: st.w * width,
            height: st.h * height,
          });
        } catch {
          // Skip invalid stamp image bytes
        }
      }
    }

    // Sticky notes as badge + compact callout card
    if (options.includeNotes) {
      const pageNotes = notes.filter((n) => n.page === pageNum);
      for (const n of pageNotes) {
        const c = hexToRgb(n.color || '#fef08a');
        const nx = Math.max(8, Math.min(width - 150, n.x * width));
        const ny = Math.max(40, Math.min(height - 20, height - n.y * height));
        const safeLines = wrapText(sanitizePdfText(n.text || 'Note'), 26).slice(0, 6);
        const boxW = 142;
        const lineH = 9.5;
        const boxH = Math.max(26, safeLines.length * lineH + 14);
        const drawY = Math.max(8, ny - boxH);

        page.drawRectangle({
          x: nx,
          y: drawY,
          width: boxW,
          height: boxH,
          color: rgb(c.r, c.g, c.b),
          opacity: 0.92,
          borderColor: rgb(0.35, 0.3, 0.15),
          borderWidth: 0.7,
        });
        page.drawText(n.origin === 'ai' ? 'AI Note' : 'Note', {
          x: nx + 5,
          y: drawY + boxH - 9,
          size: 6.5,
          font: boldFont,
          color: rgb(0.2, 0.18, 0.12),
        });
        safeLines.forEach((line, li) => {
          page.drawText(line, {
            x: nx + 5,
            y: drawY + boxH - 18 - li * lineH,
            size: 7.2,
            font,
            color: rgb(0.15, 0.15, 0.15),
          });
        });
      }
    }
  }

  // Insert blank pages in reverse order so indices stay stable
  if (options.includeBlankPages && doc.blankPages?.length) {
    const sorted = [...doc.blankPages].sort((a, b) => b.afterPage - a.afterPage);
    for (const bp of sorted) {
      const insertAt = Math.min(pdfDoc.getPageCount(), Math.max(0, bp.afterPage));
      const refPage = originalPages[Math.max(0, bp.afterPage - 1)];
      const size = refPage ? refPage.getSize() : { width: 612, height: 792 };
      const blankPage = pdfDoc.insertPage(insertAt, [size.width, size.height]);
      drawPaperPattern(blankPage, bp.paper, size.width, size.height);
      if (options.includeStrokes) {
        const bpStrokes = strokes.filter((s) => s.surfaceId === bp.id);
        for (const s of bpStrokes) {
          drawStrokeOnPdfPage(blankPage, s, size.width, size.height);
        }
      }
    }
  }

  const outBytes = await pdfDoc.save();
  return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
}

export async function exportLpdfBundle(
  doc: PdfDocumentRecord,
  highlights: HighlightAnnotation[],
  strokes: StrokeAnnotation[],
  notes: StickyNoteAnnotation[],
  stamps: ImageStampAnnotation[],
  notebookPages: NotebookPageRecord[]
): Promise<Blob> {
  const zip = new JSZip();
  zip.file('document.pdf', doc.pdfBytes.slice(0));
  const payload: LpdfBundleData = {
    version: 1,
    title: doc.title,
    fileName: doc.fileName,
    exportedAt: new Date().toISOString(),
    rotations: doc.rotations || {},
    bookmarks: doc.bookmarks || [],
    blankPages: doc.blankPages || [],
    highlights,
    strokes,
    notes,
    stamps,
    notebookPages,
  };
  zip.file('annotations.json', JSON.stringify(payload, null, 2));
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        format: 'lpdf',
        app: 'Lumina PDF',
        version: 1,
        title: doc.title,
        pageCount: doc.pageCount,
        counts: {
          highlights: highlights.length,
          strokes: strokes.length,
          notes: notes.length,
          stamps: stamps.length,
          notebookPages: notebookPages.length,
        },
        createdAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
  return zip.generateAsync({ type: 'blob' });
}

export async function importLpdfBundle(file: File): Promise<{
  pdfBytes: ArrayBuffer;
  data: LpdfBundleData;
}> {
  const zip = await JSZip.loadAsync(file);
  const pdfEntry = zip.file('document.pdf');
  const annEntry = zip.file('annotations.json');
  if (!pdfEntry) throw new Error('Invalid .lpdf bundle: missing document.pdf');
  const pdfBytes = await pdfEntry.async('arraybuffer');
  const data: LpdfBundleData = annEntry
    ? JSON.parse(await annEntry.async('string'))
    : {
        version: 1,
        title: file.name.replace(/\.lpdf$/i, ''),
        fileName: file.name.replace(/\.lpdf$/i, '.pdf'),
        exportedAt: new Date().toISOString(),
        rotations: {},
        bookmarks: [],
        blankPages: [],
        highlights: [],
        strokes: [],
        notes: [],
        stamps: [],
        notebookPages: [],
      };
  return { pdfBytes, data };
}

export function exportMarkdownDigest(
  doc: PdfDocumentRecord,
  highlights: HighlightAnnotation[],
  notes: StickyNoteAnnotation[],
  chats: ChatMessage[],
  includeAi = true
): Blob {
  const lines: string[] = [];
  lines.push(`# ${doc.title}`);
  lines.push('');
  lines.push(`- **File:** ${doc.fileName}`);
  lines.push(`- **Pages:** ${doc.pageCount}`);
  lines.push(`- **Exported:** ${new Date().toLocaleString()}`);
  if (doc.bookmarks?.length) {
    lines.push(`- **Bookmarked pages:** ${[...doc.bookmarks].sort((a, b) => a - b).join(', ')}`);
  }
  lines.push('');

  const pageSet = new Set<number>();
  highlights.forEach((h) => pageSet.add(h.page));
  notes.forEach((n) => pageSet.add(n.page));
  const pages = [...pageSet].sort((a, b) => a - b);

  if (pages.length === 0) {
    lines.push('_No highlights or notes yet._');
  } else {
    for (const p of pages) {
      lines.push(`## Page ${p}`);
      lines.push('');
      const ph = highlights.filter((h) => h.page === p);
      if (ph.length) {
        lines.push('### Highlights');
        for (const h of ph) {
          const tag = h.kind === 'region' ? '[Region]' : `[${h.kind}]`;
          lines.push(`> ${h.text || '(Visual selection)'}`);
          lines.push(`> — ${tag} (${h.color})`);
          lines.push('');
        }
      }
      const pn = notes.filter((n) => n.page === p);
      if (pn.length) {
        lines.push('### Notes');
        for (const n of pn) {
          const origin = n.origin === 'ai' ? ' *(AI)*' : '';
          const tags = n.tags.length ? ` \`${n.tags.join('` `')}\`` : '';
          lines.push(`- ${n.text}${origin}${tags}`);
        }
        lines.push('');
      }
    }
  }

  if (includeAi && chats.length) {
    lines.push('---');
    lines.push('## Lumi AI Conversation');
    lines.push('');
    for (const msg of chats) {
      const label = msg.role === 'user' ? '**You**' : '**Lumi**';
      const ref = msg.pageRef ? ` *(p.${msg.pageRef})*` : '';
      lines.push(`${label}${ref}:`);
      lines.push('');
      lines.push(msg.content);
      lines.push('');
    }
  }

  return new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
}

export async function exportZipPngs(
  pdf: PDFDocumentProxy,
  doc: PdfDocumentRecord,
  highlights: HighlightAnnotation[],
  strokes: StrokeAnnotation[],
  notes: StickyNoteAnnotation[],
  stamps: ImageStampAnnotation[],
  onProgress?: (page: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const folder = zip.folder('pages')!;
  const total = pdf.numPages;

  for (let pageNum = 1; pageNum <= total; pageNum++) {
    onProgress?.(pageNum, total);
    const page = await pdf.getPage(pageNum);
    const rotation = ((page.rotate || 0) + (doc.rotations?.[pageNum] || 0)) % 360;
    const viewport = page.getViewport({ scale: 1.8, rotation });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport } as never).promise;

    // Composite highlights
    for (const h of highlights.filter((item) => item.page === pageNum)) {
      ctx.save();
      ctx.fillStyle = h.color;
      ctx.strokeStyle = h.color;
      ctx.globalAlpha = h.kind === 'highlight' || h.kind === 'region' ? Math.min(0.4, h.opacity) : 0.9;
      for (const r of h.rects) {
        const x = r.x * canvas.width;
        const y = r.y * canvas.height;
        const w = r.w * canvas.width;
        const hh = r.h * canvas.height;
        if (h.kind === 'highlight' || h.kind === 'region') {
          ctx.fillRect(x, y, w, hh);
          if (h.kind === 'region') {
            ctx.globalAlpha = 0.85;
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, w, hh);
          }
        } else if (h.kind === 'underline') {
          ctx.fillRect(x, y + hh - 2, w, 3);
        } else if (h.kind === 'strike') {
          ctx.fillRect(x, y + hh * 0.48, w, 2.5);
        }
      }
      ctx.restore();
    }

    // Composite strokes
    for (const s of strokes.filter((item) => item.page === pageNum && !item.surfaceId)) {
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.strokeWidth * 1.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = s.opacity ?? 1;
      if (s.kind === 'ink' && s.points && s.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x * canvas.width, s.points[0].y * canvas.height);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x * canvas.width, s.points[i].y * canvas.height);
        }
        ctx.stroke();
      } else if (s.start && s.end) {
        const x1 = s.start.x * canvas.width;
        const y1 = s.start.y * canvas.height;
        const x2 = s.end.x * canvas.width;
        const y2 = s.end.y * canvas.height;
        if (s.kind === 'rect') {
          ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        } else if (s.kind === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(
            (x1 + x2) / 2,
            (y1 + y2) / 2,
            Math.abs(x2 - x1) / 2,
            Math.abs(y2 - y1) / 2,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        } else if (s.kind === 'arrow') {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const hl = Math.max(12, s.strokeWidth * 6);
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - hl * Math.cos(ang - Math.PI / 6), y2 - hl * Math.sin(ang - Math.PI / 6));
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - hl * Math.cos(ang + Math.PI / 6), y2 - hl * Math.sin(ang + Math.PI / 6));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Composite stamps
    for (const st of stamps.filter((item) => item.page === pageNum)) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(
            img,
            st.x * canvas.width,
            st.y * canvas.height,
            st.w * canvas.width,
            st.h * canvas.height
          );
          resolve();
        };
        img.onerror = () => resolve();
        img.src = st.dataUrl;
      });
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png')
    );
    folder.file(`page-${String(pageNum).padStart(3, '0')}.png`, blob);
    page.cleanup();
  }

  zip.file(
    'annotations.json',
    JSON.stringify(
      {
        title: doc.title,
        fileName: doc.fileName,
        highlights,
        strokes: strokes.filter((s) => !s.surfaceId),
        notes,
        stamps,
      },
      null,
      2
    )
  );
  return zip.generateAsync({ type: 'blob' });
}

export async function exportNotebookPdf(
  docTitle: string,
  pages: NotebookPageRecord[],
  strokes: StrokeAnnotation[]
): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  for (const nb of pages) {
    const page = pdfDoc.addPage([612, 792]);
    drawPaperPattern(page, nb.paper, 612, 792);
    const nbStrokes = strokes.filter((s) => s.surfaceId === nb.id);
    for (const s of nbStrokes) {
      drawStrokeOnPdfPage(page, s, 612, 792);
    }
  }
  if (pdfDoc.getPageCount() === 0) {
    pdfDoc.addPage([612, 792]);
  }
  pdfDoc.setTitle(`${docTitle} — Notebook`);
  const bytes = await pdfDoc.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

export function exportNotebookJson(
  docTitle: string,
  pages: NotebookPageRecord[],
  strokes: StrokeAnnotation[]
): Blob {
  const nbIds = new Set(pages.map((p) => p.id));
  return new Blob(
    [
      JSON.stringify(
        {
          title: `${docTitle} — Notebook`,
          exportedAt: new Date().toISOString(),
          pages,
          strokes: strokes.filter((s) => s.surfaceId && nbIds.has(s.surfaceId)),
        },
        null,
        2
      ),
    ],
    { type: 'application/json' }
  );
}

export function getExportBaseName(title: string): string {
  return safeFileName(title.replace(/\.pdf$/i, ''));
}

export function exportReadOnlyHtmlSnapshot(
  doc: PdfDocumentRecord,
  highlights: HighlightAnnotation[],
  notes: StickyNoteAnnotation[],
  chats: ChatMessage[]
): Blob {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const pageSet = new Set<number>();
  highlights.forEach((h) => pageSet.add(h.page));
  notes.forEach((n) => pageSet.add(n.page));
  const pages = [...pageSet].sort((a, b) => a - b);

  const sectionsHtml = pages.length
    ? pages
        .map((p) => {
          const ph = highlights
            .filter((h) => h.page === p)
            .map(
              (h) =>
                `<blockquote style="border-left:4px solid ${esc(h.color)};padding:8px 12px;margin:8px 0;background:#f9fafb;border-radius:6px">${esc(
                  h.text || 'Visual selection'
                )} <span style="font-size:11px;color:#6b7280">[${esc(h.kind)}]</span></blockquote>`
            )
            .join('');
          const pn = notes
            .filter((n) => n.page === p)
            .map(
              (n) =>
                `<div style="padding:10px 12px;margin:8px 0;background:${esc(
                  n.color || '#fef08a'
                )};border-radius:8px;font-size:13px"><strong>${
                  n.origin === 'ai' ? 'AI Note' : 'Note'
                }:</strong> ${esc(n.text)}</div>`
            )
            .join('');
          return `<section style="margin-top:24px"><h2 style="font-size:18px;border-bottom:1px solid #e5e7eb;padding-bottom:6px">Page ${p}</h2>${ph}${pn}</section>`;
        })
        .join('')
    : '<p style="color:#6b7280">No highlights or notes captured yet.</p>';

  const chatsHtml = chats.length
    ? `<section style="margin-top:32px"><h2 style="font-size:18px;border-bottom:1px solid #e5e7eb;padding-bottom:6px">Lumi AI Notes</h2>${chats
        .map(
          (c) =>
            `<div style="margin:10px 0;padding:10px 14px;border-radius:8px;background:${
              c.role === 'user' ? '#eef2ff' : '#f3f4f6'
            }"><strong>${c.role === 'user' ? 'You' : 'Lumi'}${
              c.pageRef ? ` (p.${c.pageRef})` : ''
            }:</strong><pre style="white-space:pre-wrap;font-family:inherit;margin:6px 0 0">${esc(
              c.content
            )}</pre></div>`
        )
        .join('')}</section>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(doc.title)} — Shared Study Snapshot</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#111827;line-height:1.55">
  <header style="border-bottom:2px solid #3b5bdb;padding-bottom:16px">
    <div style="font-size:12px;color:#3b5bdb;font-weight:700;text-transform:uppercase;letter-spacing:0.06em">Lumina PDF · Read-Only Snapshot</div>
    <h1 style="margin:6px 0;font-size:28px">${esc(doc.title)}</h1>
    <div style="font-size:13px;color:#6b7280">${doc.pageCount} pages · ${highlights.length} highlights · ${notes.length} notes · Exported ${esc(new Date().toLocaleString())}</div>
  </header>
  ${sectionsHtml}
  ${chatsHtml}
</body>
</html>`;

  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
