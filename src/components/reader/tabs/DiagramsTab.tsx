import React, { useState } from 'react';
import mermaid from 'mermaid';
import {
  Check,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { generateDiagram } from '../../../services/aiService';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';
import type { AiDiagramRecord, DiagramType } from '../../../types/workspace';
import { createId, downloadBlob } from '../../../utils/id';

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'default',
});

interface DiagramsTabProps {
  docId: string;
  currentPage: number;
  pageText: string;
  diagrams: AiDiagramRecord[];
  onSaveDiagram: (d: AiDiagramRecord) => void;
  onDeleteDiagram: (id: string) => void;
  onStampOntoPage: (dataUrl: string, page: number) => void;
}

function extractSvgDimensions(svgEl: SVGSVGElement): { width: number; height: number } {
  const vb = svgEl.getAttribute('viewBox');
  if (vb) {
    const parts = vb
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }
  const parsePx = (val: string | null) => {
    if (!val || val.includes('%')) return 0;
    const n = parseFloat(val);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const attrW = parsePx(svgEl.getAttribute('width'));
  const attrH = parsePx(svgEl.getAttribute('height'));
  if (attrW > 0 && attrH > 0) return { width: attrW, height: attrH };
  return { width: 640, height: 420 };
}

function sanitizeForeignObjects(svgEl: SVGSVGElement, doc: Document): void {
  const foreigns = Array.from(svgEl.querySelectorAll('foreignObject'));
  for (const fo of foreigns) {
    const label = (fo.textContent || '').replace(/\s+/g, ' ').trim();
    const x = parseFloat(fo.getAttribute('x') || '0') || 0;
    const y = parseFloat(fo.getAttribute('y') || '0') || 0;
    const w = parseFloat(fo.getAttribute('width') || '120') || 120;
    const h = parseFloat(fo.getAttribute('height') || '30') || 30;
    if (label) {
      const textEl = doc.createElementNS('http://www.w3.org/2000/svg', 'text');
      textEl.setAttribute('x', String(x + w / 2));
      textEl.setAttribute('y', String(y + h / 2));
      textEl.setAttribute('text-anchor', 'middle');
      textEl.setAttribute('dominant-baseline', 'central');
      textEl.setAttribute('font-family', 'system-ui, -apple-system, sans-serif');
      textEl.setAttribute('font-size', '13');
      textEl.setAttribute('fill', '#1f2937');
      textEl.textContent = label;
      fo.parentNode?.replaceChild(textEl, fo);
    } else {
      fo.remove();
    }
  }
}

function svgToPngDataUrl(svgString: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = parsed.documentElement as unknown as SVGSVGElement;
    if (!svgEl || svgEl.nodeName.toLowerCase() !== 'svg') {
      reject(new Error('Invalid SVG markup'));
      return;
    }

    const { width: vbW, height: vbH } = extractSvgDimensions(svgEl);
    sanitizeForeignObjects(svgEl, parsed);

    const scale = Math.max(1, Math.min(2.5, 1000 / Math.max(vbW, vbH)));
    const targetW = Math.max(1, Math.round(vbW * scale));
    const targetH = Math.max(1, Math.round(vbH * scale));

    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    if (!svgEl.getAttribute('viewBox')) {
      svgEl.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);
    }
    svgEl.setAttribute('width', String(targetW));
    svgEl.setAttribute('height', String(targetH));
    svgEl.style.maxWidth = 'none';

    const serialized = new XMLSerializer().serializeToString(svgEl);
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

export const DiagramsTab: React.FC<DiagramsTabProps> = ({
  docId,
  currentPage,
  pageText,
  diagrams,
  onSaveDiagram,
  onDeleteDiagram,
  onStampOntoPage,
}) => {
  const { aiSettings, pushToast } = useWorkspaceStore();
  const [diagramType, setDiagramType] = useState<DiagramType>('flowchart');
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleGenerate = async () => {
    setBusy(true);
    try {
      const res = await generateDiagram(
        aiSettings,
        pageText || `Key concepts on page ${currentPage}`,
        diagramType,
        focus.trim(),
        currentPage
      );
      let svg = '';
      try {
        const renderId = `mmd_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const rendered = await mermaid.render(renderId, res.data.mermaidCode);
        svg = rendered.svg;
      } catch {
        // Safe fallback diagram if LLM emitted invalid mermaid syntax
        const fallback = `flowchart TD\n  A["Page ${currentPage}"] --> B["Key Concept"]\n  B --> C["Takeaway"]`;
        const renderId = `mmd_fb_${Date.now()}`;
        const rendered = await mermaid.render(renderId, fallback);
        svg = rendered.svg;
      }

      const record: AiDiagramRecord = {
        id: createId('diag'),
        docId,
        page: currentPage,
        title: res.data.title,
        diagramType,
        mermaidCode: res.data.mermaidCode,
        svg,
        createdAt: Date.now(),
      };
      onSaveDiagram(record);
      setFocus('');
      pushToast(`Diagram generated (${res.providerLabel})`, 'success');
    } catch (err) {
      pushToast(`Diagram failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b space-y-2" style={{ borderColor: 'var(--border)' }}>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Diagram type"
            value={diagramType}
            onChange={(e) => setDiagramType(e.target.value as DiagramType)}
            className="h-8 px-2 rounded-lg border text-xs outline-none"
            style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
          >
            <option value="flowchart">Flowchart</option>
            <option value="mindmap">Mindmap</option>
            <option value="sequence">Sequence</option>
            <option value="timeline">Timeline</option>
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="h-8 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate
          </button>
        </div>
        <input
          type="text"
          placeholder={`Optional focus topic for p.${currentPage}...`}
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none"
          style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
        />
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {diagrams.length === 0 ? (
          <p className="text-xs text-center py-8" style={{ color: 'var(--fg-muted)' }}>
            Generate visual flowcharts, mindmaps, sequence diagrams, or timelines from page {currentPage} and stamp them right onto your PDF.
          </p>
        ) : (
          diagrams.map((d) => (
            <div
              key={d.id}
              className="rounded-xl border p-2.5 space-y-2"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{d.title}</div>
                  <div className="text-[10px] capitalize" style={{ color: 'var(--fg-muted)' }}>
                    {d.diagramType} · p.{d.page}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteDiagram(d.id)}
                  className="p-1 cursor-pointer"
                  style={{ color: 'var(--danger)' }}
                  title="Delete diagram"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div
                className="rounded-lg bg-white p-2 border overflow-x-auto"
                style={{ borderColor: 'var(--border)' }}
                dangerouslySetInnerHTML={{ __html: d.svg }}
              />

              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const png = await svgToPngDataUrl(d.svg);
                      onStampOntoPage(png, d.page);
                      pushToast(`Stamped diagram onto page ${d.page}`, 'success');
                    } catch {
                      pushToast('Could not convert diagram to stamp', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <ImagePlus className="w-3 h-3" /> Stamp
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      new Blob([d.svg], { type: 'image/svg+xml' }),
                      `diagram-p${d.page}.svg`
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <Download className="w-3 h-3" /> SVG
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const png = await svgToPngDataUrl(d.svg);
                      const res = await fetch(png);
                      downloadBlob(await res.blob(), `diagram-p${d.page}.png`);
                    } catch {
                      pushToast('PNG export failed', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
                  style={{ borderColor: 'var(--border)' }}
                >
                  PNG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(d.mermaidCode);
                    setCopiedId(d.id);
                    setTimeout(() => setCopiedId(null), 1500);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer"
                  style={{ borderColor: 'var(--border)' }}
                >
                  {copiedId === d.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  Code
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
