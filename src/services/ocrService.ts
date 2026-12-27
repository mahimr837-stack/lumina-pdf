import { createWorker } from 'tesseract.js';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export type OcrLanguage = 'eng' | 'ben' | 'eng+ben';

export interface OcrProgress {
  status: string;
  progress: number;
  page?: number;
  totalPages?: number;
}

export async function ocrImageSource(
  source: string | File | Blob | HTMLCanvasElement,
  lang: OcrLanguage = 'eng',
  onProgress?: (p: OcrProgress) => void
): Promise<string> {
  const worker = await createWorker(lang, 1, {
    logger: (m) => {
      if (onProgress && typeof m.progress === 'number') {
        onProgress({ status: m.status, progress: m.progress });
      }
    },
  });
  try {
    const result = await worker.recognize(source);
    return (result.data.text || '').trim();
  } finally {
    await worker.terminate();
  }
}

export async function ocrPdfDocument(
  pdf: PDFDocumentProxy,
  lang: OcrLanguage = 'eng',
  onProgress?: (p: OcrProgress) => void
): Promise<Record<number, string>> {
  const output: Record<number, string> = {};
  const worker = await createWorker(lang, 1, {
    logger: (m) => {
      if (onProgress && typeof m.progress === 'number') {
        onProgress({ status: m.status, progress: m.progress });
      }
    },
  });

  try {
    const total = pdf.numPages;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.({
        status: `Rendering page ${pageNum} of ${total}...`,
        progress: (pageNum - 1) / total,
        page: pageNum,
        totalPages: total,
      });

      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.0 });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport } as never).promise;

      onProgress?.({
        status: `Recognizing text on page ${pageNum} of ${total}...`,
        progress: (pageNum - 0.5) / total,
        page: pageNum,
        totalPages: total,
      });

      const result = await worker.recognize(canvas);
      output[pageNum] = (result.data.text || '').trim();
      page.cleanup();
    }

    onProgress?.({
      status: 'OCR complete',
      progress: 1,
      page: total,
      totalPages: total,
    });
    return output;
  } finally {
    await worker.terminate();
  }
}
