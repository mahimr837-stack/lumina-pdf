import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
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

function toPdfPoint(
  vx: number,
  vy: number,
  width: number,
  height: number,
  totalRot: number
): { x: number; y: number } {
  const rot = ((totalRot % 360) + 360) % 360;
  if (rot === 90) return { x: vy * width, y: vx * height };
  if (rot === 180) return { x: (1 - vx) * width, y: vy * height };
  if (rot === 270) return { x: (1 - vy) * width, y: (1 - vx) * height };
  return { x: vx * width, y: (1 - vy) * height };
}

function toPdfRect(
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  width: number,
  height: number,
  totalRot: number
): { x: number; y: number; w: number; h: number } {
  const rot = ((totalRot % 360) + 360) % 360;
  if (rot === 90) return { x: vy * width, y: vx * height, w: vh * width, h: vw * height };
  if (rot === 180) return { x: (1 - vx - vw) * width, y: vy * height, w: vw * width, h: vh * height };
  if (rot === 270) return { x: (1 - vy - vh) * width, y: (1 - vx - vw) * height, w: vh * width, h: vw * height };
  return { x: vx * width, y: (1 - vy - vh) * height, w: vw * width, h: vh * height };
}

function drawStrokeOnPdfPage(
  page: ReturnType<PDFDocument['addPage']>,
  stroke: StrokeAnnotation,
  width: number,
  height: number,
  totalRot = 0
) {
  const c = hexToRgb(stroke.color);
  const color = rgb(c.r, c.g, c.b);
  const thickness = Math.max(0.75, stroke.strokeWidth * 0.9);
  const opacity = stroke.opacity ?? 1;

  if (stroke.kind === 'ink' && stroke.points && stroke.points.length > 1) {
    for (let i = 1; i < stroke.points.length; i++) {
      const p1 = toPdfPoint(stroke.points[i - 1].x, stroke.points[i - 1].y, width, height, totalRot);
      const p2 = toPdfPoint(stroke.points[i].x, stroke.points[i].y, width, height, totalRot);
      page.drawLine({
        start: p1,
        end: p2,
        thickness,
        color,
        opacity,
      });
    }
    return;
  }

  if (stroke.start && stroke.end) {
    const p1 = toPdfPoint(stroke.start.x, stroke.start.y, width, height, totalRot);
    const p2 = toPdfPoint(stroke.end.x, stroke.end.y, width, height, totalRot);
    const x1 = p1.x;
    const y1 = p1.y;
    const x2 = p2.x;
    const y2 = p2.y;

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

function decodeBase64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function normalizeDataUrlForPdf(
  dataUrl: string
): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const [header, b64] = dataUrl.split(',');
  const lowerHeader = (header || '').toLowerCase();
  if (lowerHeader.includes('image/png')) {
    return { bytes: decodeBase64Bytes(b64), isPng: true };
  }
  if (lowerHeader.includes('image/jpeg') || lowerHeader.includes('image/jpg')) {
    return { bytes: decodeBase64Bytes(b64), isPng: false };
  }

  // Convert WebP, GIF, SVG, etc. via offscreen canvas to PNG
  const pngDataUrl = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.naturalWidth || img.width || 400);
      canvas.height = Math.max(1, img.naturalHeight || img.height || 300);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Invalid stamp image'));
    img.src = dataUrl;
  });
  const [, pngB64] = pngDataUrl.split(',');
  return { bytes: decodeBase64Bytes(pngB64), isPng: true };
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
  const pageVisualSizes: Array<{ width: number; height: number }> = [];
  for (let idx = 0; idx < originalPages.length; idx++) {
    const pageNum = idx + 1;
    const page = originalPages[idx];
    const { width, height } = page.getSize();
    const baseRot = ((page.getRotation().angle % 360) + 360) % 360;
    const userRot = doc.rotations?.[pageNum] || 0;
    const totalRot = ((baseRot + userRot) % 360 + 360) % 360;
    if (userRot) {
      page.setRotation(degrees(totalRot));
    }
    const visWidth = totalRot === 90 || totalRot === 270 ? height : width;
    const visHeight = totalRot === 90 || totalRot === 270 ? width : height;
    pageVisualSizes.push({ width: visWidth, height: visHeight });

    // Highlights, underlines, strikes, region highlights
    if (options.includeHighlights) {
      const pageHighlights = highlights.filter((h) => h.page === pageNum);
      for (const h of pageHighlights) {
        const c = hexToRgb(h.color);
        const color = rgb(c.r, c.g, c.b);
        for (const rect of h.rects) {
          if (h.kind === 'highlight' || h.kind === 'region') {
            const box = toPdfRect(rect.x, rect.y, rect.w, rect.h, width, height, totalRot);
            page.drawRectangle({
              x: box.x,
              y: box.y,
              width: box.w,
              height: box.h,
              color,
              opacity: h.kind === 'region' ? Math.min(0.32, h.opacity) : Math.min(0.42, h.opacity),
              borderColor: h.kind === 'region' ? color : undefined,
              borderWidth: h.kind === 'region' ? 1.2 : 0,
            });
          } else if (h.kind === 'underline') {
            const start = toPdfPoint(rect.x, rect.y + rect.h, width, height, totalRot);
            const end = toPdfPoint(rect.x + rect.w, rect.y + rect.h, width, height, totalRot);
            page.drawLine({
              start,
              end,
              thickness: 1.6,
              color,
              opacity: Math.max(0.75, h.opacity),
            });
          } else if (h.kind === 'strike') {
            const start = toPdfPoint(rect.x, rect.y + rect.h * 0.52, width, height, totalRot);
            const end = toPdfPoint(rect.x + rect.w, rect.y + rect.h * 0.52, width, height, totalRot);
            page.drawLine({
              start,
              end,
              thickness: 1.5,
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
        drawStrokeOnPdfPage(page, s, width, height, totalRot);
      }
    }

    // Image stamps
    if (options.includeStamps) {
      const pageStamps = stamps.filter((st) => st.page === pageNum);
      for (const st of pageStamps) {
        try {
          const { bytes, isPng } = await normalizeDataUrlForPdf(st.dataUrl);
          const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
          const anchor = toPdfPoint(st.x, st.y + st.h, width, height, totalRot);
          page.drawImage(embedded, {
            x: anchor.x,
            y: anchor.y,
            width: st.w * visWidth,
            height: st.h * visHeight,
            rotate: totalRot ? degrees(totalRot) : undefined,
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
        const nx = Math.max(8, Math.min(visWidth - 150, n.x * visWidth));
        const ny = Math.max(40, Math.min(visHeight - 20, visHeight - n.y * visHeight));
        const safeLines = wrapText(sanitizePdfText(n.text || 'Note'), 26).slice(0, 6);
        const boxW = 142;
        const lineH = 9.5;
        const boxH = Math.max(26, safeLines.length * lineH + 14);
        const drawY = Math.max(8, ny - boxH);

        const boxAnchor = toPdfPoint(
          nx / visWidth,
          1 - drawY / visHeight,
          width,
          height,
          totalRot
        );
        page.drawRectangle({
          x: boxAnchor.x,
          y: boxAnchor.y,
          width: boxW,
          height: boxH,
          color: rgb(c.r, c.g, c.b),
          opacity: 0.92,
          borderColor: rgb(0.35, 0.3, 0.15),
          borderWidth: 0.7,
          rotate: totalRot ? degrees(totalRot) : undefined,
        });

        const titlePos = toPdfPoint(
          (nx + 5) / visWidth,
          1 - (drawY + boxH - 9) / visHeight,
          width,
          height,
          totalRot
        );
        page.drawText(n.origin === 'ai' ? 'AI Note' : 'Note', {
          x: titlePos.x,
          y: titlePos.y,
          size: 6.5,
          font: boldFont,
          color: rgb(0.2, 0.18, 0.12),
          rotate: totalRot ? degrees(totalRot) : undefined,
        });
        safeLines.forEach((line, li) => {
          const linePos = toPdfPoint(
            (nx + 5) / visWidth,
            1 - (drawY + boxH - 18 - li * lineH) / visHeight,
            width,
            height,
            totalRot
          );
          page.drawText(line, {
            x: linePos.x,
            y: linePos.y,
            size: 7.2,
            font,
            color: rgb(0.15, 0.15, 0.15),
            rotate: totalRot ? degrees(totalRot) : undefined,
          });
        });
      }
    }
  }

  // Insert blank pages in reverse order so indices stay stable while preserving same-afterPage order
  if (options.includeBlankPages && doc.blankPages?.length) {
    const orderedReverse = [...doc.blankPages]
      .sort((a, b) => a.afterPage - b.afterPage)
      .reverse();
    for (const bp of orderedReverse) {
      const insertAt = Math.min(pdfDoc.getPageCount(), Math.max(0, bp.afterPage));
      const size = pageVisualSizes[Math.max(0, bp.afterPage - 1)] || { width: 612, height: 792 };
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

function drawPaperPatternCanvas(
  ctx: CanvasRenderingContext2D,
  paper: PaperStyle,
  width: number,
  height: number,
  scale = 1.8
) {
  ctx.save();
  ctx.fillStyle = paper === 'engineering' ? '#f5faf8' : '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (paper === 'ruled') {
    const step = 28 * scale;
    ctx.strokeStyle = 'rgba(59, 92, 219, 0.2)';
    ctx.lineWidth = 1;
    for (let y = 48 * scale; y < height - 32 * scale; y += step) {
      ctx.beginPath();
      ctx.moveTo(28 * scale, y);
      ctx.lineTo(width - 28 * scale, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(217, 71, 71, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(64 * scale, 24 * scale);
    ctx.lineTo(64 * scale, height - 24 * scale);
    ctx.stroke();
  } else if (paper === 'grid') {
    const step = 22 * scale;
    ctx.strokeStyle = 'rgba(102, 102, 102, 0.16)';
    ctx.lineWidth = 0.8;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (paper === 'engineering') {
    const step = 18 * scale;
    for (let i = 1, x = step; x < width; i++, x += step) {
      const major = i % 5 === 0;
      ctx.strokeStyle = major ? 'rgba(15, 118, 110, 0.26)' : 'rgba(15, 118, 110, 0.12)';
      ctx.lineWidth = major ? 1.2 : 0.7;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let i = 1, y = step; y < height; i++, y += step) {
      const major = i % 5 === 0;
      ctx.strokeStyle = major ? 'rgba(15, 118, 110, 0.26)' : 'rgba(15, 118, 110, 0.12)';
      ctx.lineWidth = major ? 1.2 : 0.7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawStrokesOnCanvas(
  ctx: CanvasRenderingContext2D,
  pageStrokes: StrokeAnnotation[],
  width: number,
  height: number
) {
  for (const s of pageStrokes) {
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.strokeWidth * 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = s.opacity ?? 1;
    if (s.kind === 'ink' && s.points && s.points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * width, s.points[0].y * height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * width, s.points[i].y * height);
      }
      ctx.stroke();
    } else if (s.start && s.end) {
      const x1 = s.start.x * width;
      const y1 = s.start.y * height;
      const x2 = s.end.x * width;
      const y2 = s.end.y * height;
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
  const blankPages = [...(doc.blankPages || [])].sort((a, b) => a.afterPage - b.afterPage);
  const blankPageIds = new Set(blankPages.map((bp) => bp.id));
  const totalOutputs = total + blankPages.length;
  let seq = 0;

  const renderBlankPageToZip = async (
    bp: BlankPageRecord,
    width: number,
    height: number
  ) => {
    seq++;
    onProgress?.(seq, totalOutputs);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    drawPaperPatternCanvas(ctx, bp.paper, width, height, 1.8);
    const bpStrokes = strokes.filter((item) => item.surfaceId === bp.id);
    drawStrokesOnCanvas(ctx, bpStrokes, width, height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png')
    );
    folder.file(`page-${String(seq).padStart(3, '0')}.png`, blob);
  };

  let lastCanvasSize = { width: Math.floor(612 * 1.8), height: Math.floor(792 * 1.8) };

  for (const bp of blankPages.filter((b) => b.afterPage <= 0)) {
    await renderBlankPageToZip(bp, lastCanvasSize.width, lastCanvasSize.height);
  }

  for (let pageNum = 1; pageNum <= total; pageNum++) {
    seq++;
    onProgress?.(seq, totalOutputs);
    const page = await pdf.getPage(pageNum);
    const rotation = ((page.rotate || 0) + (doc.rotations?.[pageNum] || 0)) % 360;
    const viewport = page.getViewport({ scale: 1.8, rotation });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    lastCanvasSize = { width: canvas.width, height: canvas.height };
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
    drawStrokesOnCanvas(
      ctx,
      strokes.filter((item) => item.page === pageNum && !item.surfaceId),
      canvas.width,
      canvas.height
    );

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
    folder.file(`page-${String(seq).padStart(3, '0')}.png`, blob);
    page.cleanup();

    for (const bp of blankPages.filter((b) => b.afterPage === pageNum)) {
      await renderBlankPageToZip(bp, lastCanvasSize.width, lastCanvasSize.height);
    }
  }

  for (const bp of blankPages.filter((b) => b.afterPage > total)) {
    await renderBlankPageToZip(bp, lastCanvasSize.width, lastCanvasSize.height);
  }

  zip.file(
    'annotations.json',
    JSON.stringify(
      {
        title: doc.title,
        fileName: doc.fileName,
        blankPages,
        highlights,
        strokes: strokes.filter((s) => !s.surfaceId || blankPageIds.has(s.surfaceId)),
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
