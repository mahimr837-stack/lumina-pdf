import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  HelpCircle,
  Highlighter,
  Loader2,
  Mic,
  MicOff,
  NotebookPen,
  Pin,
  Send,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  DEFAULT_HIGHLIGHT_COLORS,
  type AiDiagramRecord,
  type ChatMessage,
  type FlashcardRecord,
  type HighlightAnnotation,
  type NotebookPageRecord,
  type PaperStyle,
  type RightPanelTab,
  type StickyNoteAnnotation,
  type StrokeAnnotation,
} from '../../types/workspace';
import { renderMarkdownWithMath } from '../../utils/renderMarkdown';
import { NotebookTab } from './tabs/NotebookTab';
import { StudyTab } from './tabs/StudyTab';
import { DiagramsTab } from './tabs/DiagramsTab';

interface ReaderRightPanelProps {
  docId: string;
  docTitle: string;
  currentPage: number;
  textByPage: Record<number, string>;
  highlights: HighlightAnnotation[];
  notes: StickyNoteAnnotation[];
  diagrams: AiDiagramRecord[];
  notebookPages: NotebookPageRecord[];
  allStrokes: StrokeAnnotation[];
  chats: ChatMessage[];
  flashcards: FlashcardRecord[];
  lumiBusy: boolean;
  onSendLumi: (question: string, opts?: { scope?: 'page' | 'doc'; imageDataUrl?: string; page?: number }) => void;
  onPinAiNote: (text: string, page: number) => void;
  onJumpToHighlight: (h: HighlightAnnotation) => void;
  onDeleteHighlight: (id: string) => void;
  onJumpToNote: (n: StickyNoteAnnotation) => void;
  onUpdateNote: (n: StickyNoteAnnotation) => void;
  onDeleteNote: (id: string) => void;
  onSaveDiagram: (d: AiDiagramRecord) => void;
  onDeleteDiagram: (id: string) => void;
  onStampDiagram: (dataUrl: string, page: number) => void;
  onAddNotebookPage: (paper: PaperStyle) => void;
  onChangeNotebookPaper: (id: string, paper: PaperStyle) => void;
  onDeleteNotebookPage: (id: string) => void;
  onAddStroke: (s: StrokeAnnotation) => void;
  onUpdateStroke: (s: StrokeAnnotation) => void;
  onDeleteStroke: (id: string) => void;
  onSaveFlashcards: (cards: FlashcardRecord[]) => void;
  onDeleteFlashcard: (id: string) => void;
  onJumpToPage: (page: number) => void;
  onClose?: () => void;
}

export const ReaderRightPanel: React.FC<ReaderRightPanelProps> = ({
  docId,
  docTitle,
  currentPage,
  textByPage,
  highlights,
  notes,
  diagrams,
  notebookPages,
  allStrokes,
  chats,
  flashcards,
  lumiBusy,
  onSendLumi,
  onPinAiNote,
  onJumpToHighlight,
  onDeleteHighlight,
  onJumpToNote,
  onUpdateNote,
  onDeleteNote,
  onSaveDiagram,
  onDeleteDiagram,
  onStampDiagram,
  onAddNotebookPage,
  onChangeNotebookPaper,
  onDeleteNotebookPage,
  onAddStroke,
  onUpdateStroke,
  onDeleteStroke,
  onSaveFlashcards,
  onDeleteFlashcard,
  onJumpToPage,
  onClose,
}) => {
  const { rightTab, setRightTab, aiSettings, pushToast } = useWorkspaceStore();
  const [prompt, setPrompt] = useState('');
  const [scope, setScope] = useState<'page' | 'doc'>('page');
  const [hlFilter, setHlFilter] = useState<string>('all');
  const [hlSearch, setHlSearch] = useState('');
  const [noteSearch, setNoteSearch] = useState('');
  const [noteTagFilter, setNoteTagFilter] = useState<string>('all');
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [listening, setListening] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop?: () => void; abort?: () => void } | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chats.length, lumiBusy]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.();
        recognitionRef.current?.stop?.();
      } catch {
        // ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, []);

  const handleAsk = (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = prompt.trim();
    if (!q || lumiBusy) return;
    setPrompt('');
    onSendLumi(q, { scope });
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop?.();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    type SRInstance = {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop?: () => void;
      abort?: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => SRInstance;
      webkitSpeechRecognition?: new () => SRInstance;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      pushToast('Voice input is not supported in this browser.', 'warning');
      return;
    }
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = false;
    recognitionRef.current = rec;
    setListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) setPrompt((p) => (p ? `${p} ${transcript}` : transcript));
    };
    rec.onend = () => {
      setListening(false);
      if (recognitionRef.current === rec) recognitionRef.current = null;
    };
    rec.onerror = () => {
      setListening(false);
      if (recognitionRef.current === rec) recognitionRef.current = null;
    };
    try {
      rec.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
    }
  };

  const tabs: Array<{ id: RightPanelTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'lumi', label: 'Lumi', icon: Brain },
    { id: 'highlights', label: 'Marks', icon: Highlighter, badge: highlights.length || undefined },
    { id: 'notes', label: 'Notes', icon: StickyNote, badge: notes.length || undefined },
    { id: 'diagrams', label: 'Visuals', icon: Sparkles, badge: diagrams.length || undefined },
    { id: 'notebook', label: 'Pad', icon: NotebookPen },
    { id: 'study', label: 'Study', icon: BookOpen },
  ];

  const allNoteTags = Array.from(new Set(notes.flatMap((n) => n.tags || []))).sort();

  const filteredHighlights = highlights.filter((h) => {
    if (hlFilter !== 'all' && h.color !== hlFilter) return false;
    if (hlSearch.trim() && !h.text.toLowerCase().includes(hlSearch.trim().toLowerCase())) return false;
    return true;
  });

  const filteredNotes = notes.filter((n) => {
    if (noteTagFilter !== 'all' && !(n.tags || []).includes(noteTagFilter)) return false;
    if (noteSearch.trim() && !`${n.text} ${n.tags.join(' ')}`.toLowerCase().includes(noteSearch.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <>
      {onClose && (
        <div
          className="no-print md:hidden fixed inset-0 z-20 bg-black/40"
          onClick={onClose}
        />
      )}
      <aside
        className="no-print fixed md:static inset-y-0 right-0 z-40 w-[min(92vw,360px)] md:w-80 xl:w-96 shrink-0 border-l flex flex-col overflow-hidden shadow-xl md:shadow-none"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
      >
        {/* Top tab bar */}
        <div className="h-12 px-1 border-b flex items-center gap-0.5 shrink-0" style={{ borderColor: 'var(--border)' }}>
          <div className="flex-1 grid grid-cols-6 gap-0.5">
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = rightTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRightTab(id)}
                  className="relative h-9 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--fg-muted)',
                  }}
                  title={label}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close side panel"
              className="md:hidden p-1.5 rounded-lg cursor-pointer shrink-0"
              style={{ color: 'var(--fg-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Lumi AI Chat */}
        {rightTab === 'lumi' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-2 border-b flex items-center justify-between text-[11px]" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setScope('page')}
                className="px-2 py-0.5 rounded font-medium cursor-pointer"
                style={{
                  backgroundColor: scope === 'page' ? 'var(--accent-soft)' : 'transparent',
                  color: scope === 'page' ? 'var(--accent)' : 'var(--fg-muted)',
                }}
              >
                Page {currentPage}
              </button>
              <button
                type="button"
                onClick={() => setScope('doc')}
                className="px-2 py-0.5 rounded font-medium cursor-pointer"
                style={{
                  backgroundColor: scope === 'doc' ? 'var(--accent-soft)' : 'transparent',
                  color: scope === 'doc' ? 'var(--accent)' : 'var(--fg-muted)',
                }}
              >
                Full PDF
              </button>
            </div>
            <span className="truncate max-w-[130px]" style={{ color: 'var(--fg-muted)' }}>
              {aiSettings.apiKey || aiSettings.provider === 'ollama' ? aiSettings.provider : 'Local mode'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {chats.length === 0 && (
              <div className="py-6 space-y-3 text-center">
                <Brain className="w-8 h-8 mx-auto opacity-35" style={{ color: 'var(--accent)' }} />
                <p className="text-xs px-4" style={{ color: 'var(--fg-muted)' }}>
                  Ask Lumi anything about page {currentPage}, select text in the PDF for one-click actions, or use the camera icon to explain diagrams.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {['Explain this page simply', 'Key formulas & terms', 'Create 3 exam questions'].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSendLumi(q, { scope })}
                      className="text-[11px] px-2.5 py-1 rounded-full border cursor-pointer hover:opacity-80"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chats.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-2xl p-3 text-xs leading-relaxed ${
                  msg.role === 'user' ? 'ml-6' : 'mr-2 border'
                }`}
                style={{
                  backgroundColor: msg.role === 'user' ? 'var(--accent)' : 'var(--bg)',
                  color: msg.role === 'user' ? 'var(--accent-fg)' : 'var(--fg)',
                  borderColor: 'var(--border)',
                }}
              >
                {msg.imageDataUrl && (
                  <img
                    src={msg.imageDataUrl}
                    alt="Captured region"
                    className="mb-2 rounded-lg max-h-40 object-contain border border-white/20"
                  />
                )}
                {msg.role === 'assistant' ? (
                  <div
                    className="lumi-prose"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownWithMath(msg.content) }}
                  />
                ) : (
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                )}

                {msg.role === 'assistant' && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-1.5 border-t" style={{ borderColor: 'var(--border)' }}>
                    {msg.citations?.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => onJumpToPage(p)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        p.{p}
                      </button>
                    ))}
                    <div className="flex-1" />
                    <button
                      type="button"
                      onClick={() => onPinAiNote(msg.content, msg.pageRef || currentPage)}
                      className="inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer hover:opacity-80"
                      style={{ color: 'var(--fg-muted)' }}
                      title="Pin this answer as a sticky note on the page"
                    >
                      <Pin className="w-3 h-3" /> Pin to page
                    </button>
                  </div>
                )}
              </div>
            ))}

            {lumiBusy && (
              <div className="flex items-center gap-2 text-xs px-2" style={{ color: 'var(--fg-muted)' }}>
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
                Lumi is thinking...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleAsk} className="p-2.5 border-t flex items-center gap-1.5" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={toggleVoiceInput}
              title="Voice question"
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: listening ? '#ef4444' : 'var(--bg-muted)',
                color: listening ? '#fff' : 'var(--fg)',
              }}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              placeholder={`Ask about page ${currentPage}...`}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
            />
            <button
              type="submit"
              disabled={!prompt.trim() || lumiBusy}
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              aria-label="Send message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Highlights tab */}
      {rightTab === 'highlights' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 border-b space-y-2" style={{ borderColor: 'var(--border)' }}>
            <input
              type="text"
              placeholder="Filter highlights..."
              value={hlSearch}
              onChange={(e) => setHlSearch(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setHlFilter('all')}
                className="px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer"
                style={{
                  borderColor: hlFilter === 'all' ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: hlFilter === 'all' ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                All
              </button>
              {DEFAULT_HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHlFilter(c === hlFilter ? 'all' : c)}
                  className={`w-4 h-4 rounded-full cursor-pointer ${hlFilter === c ? 'ring-2 ring-offset-1' : ''}`}
                  style={{ backgroundColor: c }}
                  aria-label={`Filter color ${c}`}
                />
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {filteredHighlights.length === 0 ? (
              <p className="text-xs text-center py-8" style={{ color: 'var(--fg-muted)' }}>
                No highlights yet. Select text on any PDF page or drag a region highlight.
              </p>
            ) : (
              filteredHighlights.map((h) => (
                <div
                  key={h.id}
                  onClick={() => onJumpToHighlight(h)}
                  className="rounded-xl border p-2.5 cursor-pointer hover:shadow-sm transition space-y-1"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border)',
                    borderLeftWidth: 4,
                    borderLeftColor: h.color,
                  }}
                >
                  <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                    <span className="font-semibold capitalize">
                      {h.kind} · p.{h.page}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteHighlight(h.id);
                      }}
                      className="p-0.5 hover:opacity-80 cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                      title="Delete highlight"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-xs line-clamp-3 leading-relaxed">
                    {h.text || 'Visual selection'}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Notes tab */}
      {rightTab === 'notes' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 border-b space-y-2" style={{ borderColor: 'var(--border)' }}>
            <input
              type="text"
              placeholder="Search sticky notes or tags..."
              value={noteSearch}
              onChange={(e) => setNoteSearch(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            />
            {allNoteTags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setNoteTagFilter('all')}
                  className="px-2 py-0.5 rounded-full text-[10px] border cursor-pointer"
                  style={{
                    borderColor: noteTagFilter === 'all' ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: noteTagFilter === 'all' ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  All tags
                </button>
                {allNoteTags.map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => setNoteTagFilter(noteTagFilter === tg ? 'all' : tg)}
                    className="px-2 py-0.5 rounded-full text-[10px] border cursor-pointer"
                    style={{
                      borderColor: noteTagFilter === tg ? 'var(--accent)' : 'var(--border)',
                      backgroundColor: noteTagFilter === tg ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    #{tg}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {filteredNotes.length === 0 ? (
              <p className="text-xs text-center py-8" style={{ color: 'var(--fg-muted)' }}>
                No sticky notes yet. Use the Sticky Note tool or pin a Lumi AI answer onto any page.
              </p>
            ) : (
              filteredNotes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border p-2.5 space-y-2"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                    <button
                      type="button"
                      onClick={() => onJumpToNote(n)}
                      className="font-semibold cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      {n.origin === 'ai' ? 'AI Note' : 'Note'} · p.{n.page} →
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(n.id)}
                      className="p-0.5 cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                      title="Delete note"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={n.text}
                    onChange={(e) => onUpdateNote({ ...n, text: e.target.value })}
                    className="w-full text-xs bg-transparent outline-none resize-none leading-relaxed"
                  />
                  {/* Tags */}
                  <div className="flex flex-wrap items-center gap-1">
                    {(n.tags || []).map((tg) => (
                      <span
                        key={tg}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] border"
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
                      >
                        #{tg}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNote({ ...n, tags: n.tags.filter((x) => x !== tg) })
                          }
                          className="cursor-pointer opacity-60 hover:opacity-100"
                          aria-label={`Remove tag ${tg}`}
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      placeholder="+tag"
                      value={tagDrafts[n.id] || ''}
                      onChange={(e) =>
                        setTagDrafts((prev) => ({ ...prev, [n.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = (tagDrafts[n.id] || '').trim().replace(/^#/, '');
                          if (val && !(n.tags || []).includes(val)) {
                            onUpdateNote({ ...n, tags: [...(n.tags || []), val] });
                          }
                          setTagDrafts((prev) => ({ ...prev, [n.id]: '' }));
                        }
                      }}
                      className="w-12 text-[10px] px-1 py-0.5 bg-transparent border-b outline-none"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  </div>
                  {/* Note AI actions */}
                  <div className="flex items-center gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--border)' }}>
                    <button
                      type="button"
                      onClick={() =>
                        onSendLumi(`Explain and expand on this study note:\n"${n.text}"`, { page: n.page })
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Tag className="w-2.5 h-2.5" /> Explain
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendLumi(`Give me a 2-question micro-quiz based on this note:\n"${n.text}"`, { page: n.page })
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <HelpCircle className="w-2.5 h-2.5" /> Micro-quiz
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* AI Diagrams tab */}
      {rightTab === 'diagrams' && (
        <DiagramsTab
          docId={docId}
          currentPage={currentPage}
          pageText={textByPage[currentPage] || ''}
          diagrams={diagrams}
          onSaveDiagram={onSaveDiagram}
          onDeleteDiagram={onDeleteDiagram}
          onStampOntoPage={onStampDiagram}
        />
      )}

      {/* Notebook tab */}
      {rightTab === 'notebook' && (
        <NotebookTab
          docId={docId}
          docTitle={docTitle}
          pages={notebookPages}
          strokes={allStrokes}
          onAddPage={onAddNotebookPage}
          onChangePaper={onChangeNotebookPaper}
          onDeletePage={onDeleteNotebookPage}
          onAddStroke={onAddStroke}
          onUpdateStroke={onUpdateStroke}
          onDeleteStroke={onDeleteStroke}
        />
      )}

      {/* Study tab */}
      {rightTab === 'study' && (
        <StudyTab
          docId={docId}
          currentPage={currentPage}
          textByPage={textByPage}
          flashcards={flashcards}
          onSaveFlashcards={onSaveFlashcards}
          onDeleteFlashcard={onDeleteFlashcard}
          onJumpToPage={onJumpToPage}
        />
      )}
    </aside>
    </>
  );
};
