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

function svgToPngDataUrl(svgString: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const w = Math.max(400, img.naturalWidth || 640);
      const h = Math.max(280, img.naturalHeight || 420);
      canvas.width = w * 2;
      canvas.height = h * 2;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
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
