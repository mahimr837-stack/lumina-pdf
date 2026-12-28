import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { NormRect } from '../types/workspace';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export { pdfjsLib };

export async function loadPdfDocument(bytes: ArrayBuffer): Promise<PDFDocumentProxy> {
  // Always clone ArrayBuffer because PDF.js transfers ownership to its Web Worker
  const data = new Uint8Array(bytes.slice(0));
  const task = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });
  return task.promise;
}

export async function extractAllPagesText(
  pdf: PDFDocumentProxy
): Promise<Record<number, string>> {
  const result: Record<number, string> = {};
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
      .join('')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    result[i] = text;
    page.cleanup();
  }
  return result;
}

export function renderPageToCanvas(
  page: PDFPageProxy,
  scale: number,
  rotation: number,
  canvas: HTMLCanvasElement
): { task: RenderTask; viewport: ReturnType<PDFPageProxy['getViewport']> } {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale, rotation });
  const renderViewport = page.getViewport({ scale: scale * dpr, rotation });

  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const task = page.render({
    canvasContext: ctx,
    viewport: renderViewport,
  } as never);

  return { task, viewport };
}

export function captureRegionDataUrl(
  canvas: HTMLCanvasElement,
  rect: NormRect
): string {
  const sx = Math.max(0, Math.floor(rect.x * canvas.width));
  const sy = Math.max(0, Math.floor(rect.y * canvas.height));
  const sw = Math.max(10, Math.min(canvas.width - sx, Math.floor(rect.w * canvas.width)));
  const sh = Math.max(10, Math.min(canvas.height - sy, Math.floor(rect.h * canvas.height)));

  const off = document.createElement('canvas');
  off.width = sw;
  off.height = sh;
  const ctx = off.getContext('2d')!;
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return off.toDataURL('image/png');
}

async function rasterizeImageFileToPng(file: File): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      canvas.width = Math.max(1, bitmap.width);
      canvas.height = Math.max(1, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))), 'image/png')
      );
      return await blob.arrayBuffer();
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unsupported image format: ${file.type || file.name}`));
      el.src = url;
    });
    canvas.width = Math.max(1, img.naturalWidth || img.width || 1);
    canvas.height = Math.max(1, img.naturalHeight || img.height || 1);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))), 'image/png')
    );
    return await blob.arrayBuffer();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function imageFileToPdfBytes(
  file: File
): Promise<{ bytes: ArrayBuffer; pageCount: number }> {
  const pdfDoc = await PDFDocument.create();
  const mime = (file.type || '').toLowerCase();
  const lowerName = file.name.toLowerCase();
  const isPng = mime === 'image/png' || lowerName.endsWith('.png');
  const isJpg = mime === 'image/jpeg' || mime === 'image/jpg' || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg');

  let embedded;
  if (isPng) {
    embedded = await pdfDoc.embedPng(await file.arrayBuffer());
  } else if (isJpg) {
    embedded = await pdfDoc.embedJpg(await file.arrayBuffer());
  } else {
    const pngBytes = await rasterizeImageFileToPng(file);
    embedded = await pdfDoc.embedPng(pngBytes);
  }

  const maxW = 595;
  const scale = Math.min(1, maxW / embedded.width);
  const w = embedded.width * scale;
  const h = embedded.height * scale;
  const page = pdfDoc.addPage([Math.max(w + 32, 400), Math.max(h + 32, 400)]);
  page.drawImage(embedded, {
    x: (page.getWidth() - w) / 2,
    y: (page.getHeight() - h) / 2,
    width: w,
    height: h,
  });
  const saved = await pdfDoc.save();
  return { bytes: saved.slice().buffer as ArrayBuffer, pageCount: 1 };
}

/** Creates a rich 4-page sample study PDF so users can immediately test every tool */
export async function createSamplePdf(): Promise<{
  bytes: ArrayBuffer;
  title: string;
  fileName: string;
  pageCount: number;
}> {
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const drawWrap = (
    page: ReturnType<PDFDocument['addPage']>,
    text: string,
    x: number,
    yStart: number,
    maxWidth: number,
    size: number,
    font = regular,
    color = rgb(0.14, 0.14, 0.16),
    lineHeight = 1.48
  ): number => {
    const words = text.split(' ');
    let line = '';
    let y = yStart;
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        page.drawText(line, { x, y, size, font, color });
        y -= size * lineHeight;
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) {
      page.drawText(line, { x, y, size, font, color });
      y -= size * lineHeight;
    }
    return y;
  };

  // Page 1: Cover & Introduction
  const p1 = pdfDoc.addPage([612, 792]);
  p1.drawRectangle({ x: 0, y: 690, width: 612, height: 102, color: rgb(0.23, 0.36, 0.86) });
  p1.drawText('Lumina PDF — Sample Study Guide', {
    x: 48,
    y: 738,
    size: 24,
    font: bold,
    color: rgb(1, 1, 1),
  });
  p1.drawText('Neural Attention, Transformers & Active Recall Learning', {
    x: 48,
    y: 710,
    size: 13,
    font: italic,
    color: rgb(0.88, 0.91, 1),
  });

  let y = 650;
  p1.drawText('1. Introduction to Self-Attention', { x: 48, y, size: 16, font: bold, color: rgb(0.12, 0.18, 0.42) });
  y -= 26;
  y = drawWrap(
    p1,
    'Modern sequence modeling relies heavily on the Transformer architecture introduced in 2017. Unlike recurrent neural networks that process tokens sequentially, self-attention enables every token in a sequence to interact directly with every other token in parallel. This unlocks massive GPU scalability and improves long-range dependency capture across long documents.',
    48, y, 516, 11.5
  );
  y -= 14;
  y = drawWrap(
    p1,
    'Each input token embedding is projected into three distinct vector representations: a Query (Q), a Key (K), and a Value (V). The compatibility score between two positions is computed using the scaled dot product of the Query and Key vectors, normalized via the softmax function to produce attention weights.',
    48, y, 516, 11.5
  );

  // Formula box
  y -= 24;
  p1.drawRectangle({
    x: 48,
    y: y - 56,
    width: 516,
    height: 64,
    color: rgb(0.95, 0.96, 1),
    borderColor: rgb(0.23, 0.36, 0.86),
    borderWidth: 1,
  });
  p1.drawText('Scaled Dot-Product Attention Equation:', {
    x: 64, y: y - 14, size: 10, font: bold, color: rgb(0.23, 0.36, 0.86),
  });
  p1.drawText('Attention(Q, K, V) = softmax( (Q * K^T) / sqrt(d_k) ) * V', {
    x: 64, y: y - 36, size: 13, font: bold, color: rgb(0.1, 0.12, 0.2),
  });

  y -= 86;
  p1.drawText('Why divide by sqrt(d_k)?', { x: 48, y, size: 13, font: bold, color: rgb(0.14, 0.14, 0.16) });
  y -= 22;
  y = drawWrap(
    p1,
    'As the key dimension d_k grows large, dot products increase in magnitude and push the softmax function into regions with extremely small gradients. Scaling by the inverse square root stabilizes variance near 1.0, allowing smooth backpropagation and faster convergence during training.',
    48, y, 516, 11.5
  );

  y -= 20;
  p1.drawText('Try selecting any sentence above to highlight, underline, add a sticky note, explain with Lumi AI, translate, or look up dictionary definitions.', {
    x: 48, y, size: 9.5, font: italic, color: rgb(0.35, 0.38, 0.45),
  });

  // Page 2: Architecture Diagram
  const p2 = pdfDoc.addPage([612, 792]);
  p2.drawText('2. Multi-Head Attention & Encoder Stack', { x: 48, y: 740, size: 16, font: bold, color: rgb(0.12, 0.18, 0.42) });
  y = drawWrap(
    p2,
    'Instead of performing a single attention operation, Multi-Head Attention projects Q, K, and V into h distinct lower-dimensional subspaces. Each head learns complementary relationships — such as syntactic agreement, coreference resolution, or causal reasoning — before the outputs are concatenated and linearly projected.',
    48, 712, 516, 11.5
  );

  // Draw clean vector diagram for Vision Screenshot testing
  const dx = 72;
  const dy = 410;
  p2.drawRectangle({ x: dx - 16, y: dy - 18, width: 484, height: 245, color: rgb(0.98, 0.98, 0.99), borderColor: rgb(0.82, 0.84, 0.88), borderWidth: 1 });
  p2.drawText('Figure 1: Simplified Transformer Encoder Block', { x: dx, y: dy + 206, size: 11, font: bold, color: rgb(0.2, 0.22, 0.28) });

  const boxes = [
    { label: 'Input Embeddings + Positional Encoding', y: dy + 16, color: rgb(0.92, 0.94, 0.98) },
    { label: 'Multi-Head Self-Attention (h heads)', y: dy + 64, color: rgb(0.86, 0.91, 1) },
    { label: 'Residual Add & Layer Normalization', y: dy + 108, color: rgb(0.91, 0.97, 0.94) },
    { label: 'Position-wise Feed-Forward Network', y: dy + 152, color: rgb(1, 0.95, 0.86) },
  ];
  boxes.forEach((b, i) => {
    p2.drawRectangle({ x: dx + 60, y: b.y, width: 340, height: 32, color: b.color, borderColor: rgb(0.3, 0.36, 0.5), borderWidth: 1 });
    p2.drawText(b.label, { x: dx + 82, y: b.y + 11, size: 10.5, font: bold, color: rgb(0.14, 0.16, 0.22) });
    if (i < boxes.length - 1) {
      const mx = dx + 230;
      p2.drawLine({ start: { x: mx, y: b.y + 32 }, end: { x: mx, y: boxes[i + 1].y }, thickness: 1.5, color: rgb(0.35, 0.4, 0.5) });
    }
  });

  y = 360;
  p2.drawText('Positional Encoding', { x: 48, y, size: 13, font: bold, color: rgb(0.14, 0.14, 0.16) });
  y -= 22;
  y = drawWrap(
    p2,
    'Because self-attention is permutation-invariant, Transformers inject order information via sinusoidal positional encodings or rotary position embeddings (RoPE). Rotary embeddings rotate Query and Key vectors in 2D subspaces so relative token distance naturally emerges inside the dot product.',
    48, y, 516, 11.5
  );
  y -= 16;
  y = drawWrap(
    p2,
    'Residual connections and Layer Normalization stabilize deep stacks of encoder or decoder layers. By adding each sublayer input directly back to its output, gradients flow unimpeded even across dozens of stacked Transformer blocks.',
    48, y, 516, 11.5
  );

  // Page 3: Active Recall & Study Science
  const p3 = pdfDoc.addPage([612, 792]);
  p3.drawText('3. Active Recall & Spaced Repetition', { x: 48, y: 740, size: 16, font: bold, color: rgb(0.12, 0.18, 0.42) });
  y = drawWrap(
    p3,
    'Cognitive science consistently demonstrates that active recall outperforms passive re-reading. Testing yourself with flashcards, short quizzes, and concept maps forces memory retrieval pathways to strengthen, producing durable long-term retention.',
    48, 712, 516, 11.5
  );
  y -= 16;
  const bullets = [
    'Spaced Repetition: Review difficult flashcards sooner and familiar cards at expanding intervals (1d, 3d, 7d, 21d).',
    'Interleaving: Mix concepts across chapters rather than blocking a single topic continuously.',
    'Elaboration: Summarize complex equations in your own words and pin insights directly beside the figure.',
    'Dual Coding: Combine visual diagrams, freehand annotations, and concise verbal notes.',
    'Knowledge Graphs: Map dependencies between core concepts, formulas, and empirical results.',
  ];
  for (const b of bullets) {
    y = drawWrap(p3, `• ${b}`, 60, y, 496, 11.5);
    y -= 6;
  }

  // Page 4: Summary & Exam Checklist
  const p4 = pdfDoc.addPage([612, 792]);
  p4.drawText('4. Key Terms & Exam Review Checklist', { x: 48, y: 740, size: 16, font: bold, color: rgb(0.12, 0.18, 0.42) });
  const terms = [
    ['Self-Attention', 'Mechanism allowing tokens in a sequence to weigh the relevance of every other token in parallel.'],
    ['Softmax', 'Normalization function converting raw attention scores into a probability distribution summing to 1.'],
    ['Multi-Head Attention', 'Parallel attention layers projecting into multiple subspaces to learn diverse relationships.'],
    ['Layer Normalization', 'Normalizes activations across features per token to accelerate and stabilize deep training.'],
    ['Positional Encoding', 'Adds sequence order information since pure attention ignores token position.'],
    ['Active Recall', 'Retrieval practice using flashcards, self-quizzes, and mnemonics instead of passive highlighting.'],
  ];
  y = 706;
  for (const [term, def] of terms) {
    p4.drawText(term, { x: 48, y, size: 11.5, font: bold, color: rgb(0.23, 0.36, 0.86) });
    y -= 16;
    y = drawWrap(p4, def, 62, y, 496, 11);
    y -= 12;
  }

  p4.drawLine({ start: { x: 48, y: y - 10 }, end: { x: 564, y: y - 10 }, thickness: 0.75, color: rgb(0.8, 0.8, 0.85) });
  p4.drawText('End of Sample Guide — Try exporting this document as Flattened PDF, .lpdf bundle, Markdown, or PNG ZIP!', {
    x: 48,
    y: y - 32,
    size: 10,
    font: italic,
    color: rgb(0.35, 0.38, 0.45),
  });

  pdfDoc.setTitle('Lumina PDF — Sample Study Guide');
  const saved = await pdfDoc.save();
  return {
    bytes: saved.slice().buffer as ArrayBuffer,
    title: 'Sample Study Guide — Transformers & Active Recall',
    fileName: 'lumina-sample-study-guide.pdf',
    pageCount: 4,
  };
}
