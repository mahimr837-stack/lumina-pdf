import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Loader2,
  Network,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useWorkspaceStore } from '../../../store/useWorkspaceStore';
import {
  extractKnowledgeGraph,
  generateFlashcards,
  generateMnemonics,
  generateQuiz,
} from '../../../services/aiService';
import type {
  FlashcardRecord,
  KnowledgeGraphData,
  MnemonicItem,
  QuizQuestion,
  StudySubTab,
} from '../../../types/workspace';
import { createId } from '../../../utils/id';

interface StudyTabProps {
  docId: string;
  currentPage: number;
  textByPage: Record<number, string>;
  flashcards: FlashcardRecord[];
  onSaveFlashcards: (cards: FlashcardRecord[]) => void;
  onDeleteFlashcard: (id: string) => void;
  onJumpToPage: (page: number) => void;
}

export const StudyTab: React.FC<StudyTabProps> = ({
  docId,
  currentPage,
  textByPage,
  flashcards,
  onSaveFlashcards,
  onDeleteFlashcard,
  onJumpToPage,
}) => {
  const {
    studySubTab,
    setStudySubTab,
    aiSettings,
    timerPresetMinutes,
    timerRemainingSec,
    timerRunning,
    setTimerPreset,
    toggleTimer,
    resetTimer,
    pushToast,
  } = useWorkspaceStore();

  const [busy, setBusy] = useState(false);
  const [flippedIds, setFlippedIds] = useState<Set<string>>(new Set());
  const [quiz, setQuiz] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [mnemonics, setMnemonics] = useState<MnemonicItem[]>([]);
  const [mnemonicStyle, setMnemonicStyle] = useState<'acronym' | 'story' | 'visual'>('acronym');
  const [graph, setGraph] = useState<KnowledgeGraphData | null>(null);

  const subTabs: Array<{ id: StudySubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'flashcards', label: 'Cards', icon: Sparkles },
    { id: 'quiz', label: 'Quiz', icon: HelpCircle },
    { id: 'mnemonics', label: 'Memory', icon: Lightbulb },
    { id: 'graph', label: 'Graph', icon: Network },
    { id: 'timer', label: 'Timer', icon: Timer },
  ];

  const handleGenFlashcards = async () => {
    setBusy(true);
    try {
      const res = await generateFlashcards(aiSettings, docId, textByPage, 6);
      onSaveFlashcards(res.data);
      pushToast(`Generated ${res.data.length} flashcards (${res.providerLabel})`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleGenQuiz = async () => {
    setBusy(true);
    try {
      const res = await generateQuiz(aiSettings, textByPage, 5);
      if (!res.data.length) {
        pushToast('Not enough readable text to build quiz questions.', 'info');
        return;
      }
      setQuiz(res.data);
      setAnswers({});
      pushToast(`Created ${res.data.length}-question quiz (${res.providerLabel})`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleGenMnemonics = async () => {
    setBusy(true);
    try {
      const pageText = textByPage[currentPage] || Object.values(textByPage).join('\n').slice(0, 4000);
      const res = await generateMnemonics(aiSettings, pageText, mnemonicStyle, currentPage);
      setMnemonics(res.data);
      pushToast(`Created mnemonics (${res.providerLabel})`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMnemonicsAsCards = () => {
    if (!mnemonics.length) return;
    const cards: FlashcardRecord[] = mnemonics.map((m) => ({
      id: createId('fc'),
      docId,
      front: `Mnemonic for: ${m.concept}`,
      back: `${m.hook}\n\n${m.explanation}`,
      page: m.page || currentPage,
      createdAt: Date.now(),
    }));
    onSaveFlashcards(cards);
    pushToast(`Saved ${cards.length} mnemonics to Flashcards`, 'success');
  };

  const handleGenGraph = async () => {
    setBusy(true);
    try {
      const res = await extractKnowledgeGraph(aiSettings, textByPage);
      setGraph(res.data);
      pushToast(`Mapped ${res.data.nodes.length} concepts (${res.providerLabel})`, 'success');
    } finally {
      setBusy(false);
    }
  };

  // Compute radial SVG positions for the knowledge graph
  const graphLayout = useMemo(() => {
    if (!graph || !graph.nodes.length) return null;
    const cx = 160;
    const cy = 150;
    const positions = new Map<string, { x: number; y: number }>();
    graph.nodes.forEach((n, idx) => {
      if (idx === 0) {
        positions.set(n.id, { x: cx, y: cy });
      } else {
        const ring = idx <= 5 ? 74 : 122;
        const count = idx <= 5 ? Math.min(5, graph.nodes.length - 1) : Math.max(1, graph.nodes.length - 6);
        const pos = idx <= 5 ? idx - 1 : idx - 6;
        const angle = (pos / count) * Math.PI * 2 - Math.PI / 2;
        positions.set(n.id, {
          x: cx + Math.cos(angle) * ring,
          y: cy + Math.sin(angle) * ring,
        });
      }
    });
    return { positions };
  }, [graph]);

  const quizScore = quiz.reduce(
    (acc, q) => acc + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const timerMins = Math.floor(timerRemainingSec / 60);
  const timerSecs = timerRemainingSec % 60;

  return (
    <div className="flex flex-col h-full">
      {/* Sub-tab bar */}
      <div className="p-2 border-b grid grid-cols-5 gap-1" style={{ borderColor: 'var(--border)' }}>
        {subTabs.map(({ id, label, icon: Icon }) => {
          const active = studySubTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setStudySubTab(id)}
              className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--fg-muted)',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Flashcards */}
        {studySubTab === 'flashcards' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleGenFlashcards}
              className="w-full py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Generate Flashcards
            </button>
            {flashcards.length === 0 ? (
              <p className="text-xs text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                Click generate to build active-recall flashcards from this PDF.
              </p>
            ) : (
              <div className="space-y-2.5">
                {flashcards.map((card) => {
                  const flipped = flippedIds.has(card.id);
                  return (
                    <div
                      key={card.id}
                      onClick={() =>
                        setFlippedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(card.id)) next.delete(card.id);
                          else next.add(card.id);
                          return next;
                        })
                      }
                      className="rounded-xl border p-3 cursor-pointer transition hover:shadow-sm space-y-1.5"
                      style={{
                        backgroundColor: flipped ? 'var(--accent-soft)' : 'var(--bg)',
                        borderColor: flipped ? 'var(--accent)' : 'var(--border)',
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px] font-semibold uppercase" style={{ color: 'var(--fg-muted)' }}>
                        <span>{flipped ? 'Answer' : 'Question · Tap to flip'}</span>
                        <div className="flex items-center gap-1.5">
                          {card.page && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToPage(card.page!);
                              }}
                              className="px-1.5 py-0.5 rounded bg-black/5 cursor-pointer"
                              style={{ color: 'var(--accent)' }}
                            >
                              p.{card.page}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteFlashcard(card.id);
                            }}
                            className="p-0.5 cursor-pointer"
                            style={{ color: 'var(--danger)' }}
                            title="Delete card"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed whitespace-pre-wrap">
                        {flipped ? card.back : card.front}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Quiz */}
        {studySubTab === 'quiz' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleGenQuiz}
                className="flex-1 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HelpCircle className="w-3.5 h-3.5" />}
                Generate Quiz
              </button>
              {quiz.length > 0 && (
                <div className="px-2.5 py-2 rounded-xl text-xs font-bold border" style={{ borderColor: 'var(--border)' }}>
                  {quizScore}/{quiz.length}
                </div>
              )}
            </div>

            {quiz.length === 0 ? (
              <p className="text-xs text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                Test yourself with auto-generated multiple-choice questions from your PDF.
              </p>
            ) : (
              <div className="space-y-3">
                {quiz.map((q, qi) => {
                  const chosen = answers[q.id];
                  const answered = chosen !== undefined;
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border p-3 space-y-2"
                      style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold leading-snug whitespace-pre-wrap">
                          {qi + 1}. {q.question}
                        </div>
                        {q.page && (
                          <button
                            type="button"
                            onClick={() => onJumpToPage(q.page!)}
                            className="text-[10px] shrink-0 px-1.5 py-0.5 rounded font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            p.{q.page}
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {q.options.map((opt, oi) => {
                          const isCorrect = oi === q.correctIndex;
                          const isChosen = oi === chosen;
                          let bg = 'var(--bg-elevated)';
                          let border = 'var(--border)';
                          if (answered && isCorrect) {
                            bg = 'rgba(16, 185, 129, 0.14)';
                            border = '#10b981';
                          } else if (answered && isChosen && !isCorrect) {
                            bg = 'rgba(239, 68, 68, 0.12)';
                            border = '#ef4444';
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 cursor-pointer"
                              style={{ backgroundColor: bg, borderColor: border }}
                            >
                              <span>{opt}</span>
                              {answered && isCorrect && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                              {answered && isChosen && !isCorrect && <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                      {answered && q.explanation && (
                        <p className="text-[11px] pt-1 border-t" style={{ color: 'var(--fg-muted)', borderColor: 'var(--border)' }}>
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Mnemonics */}
        {studySubTab === 'mnemonics' && (
          <>
            <div className="flex gap-1.5">
              <select
                aria-label="Mnemonic style"
                value={mnemonicStyle}
                onChange={(e) => setMnemonicStyle(e.target.value as 'acronym' | 'story' | 'visual')}
                className="px-2 py-2 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
              >
                <option value="acronym">Acronym</option>
                <option value="story">Story</option>
                <option value="visual">Visual</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={handleGenMnemonics}
                className="flex-1 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lightbulb className="w-3.5 h-3.5" />}
                Create for p.{currentPage}
              </button>
            </div>
            {mnemonics.length > 0 && (
              <button
                type="button"
                onClick={handleSaveMnemonicsAsCards}
                className="w-full py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                Save mnemonics as flashcard deck
              </button>
            )}
            <div className="space-y-2.5">
              {mnemonics.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border p-3 space-y-1"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                >
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
                    {m.concept}
                  </div>
                  <div className="text-sm font-bold">{m.hook}</div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    {m.explanation}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Knowledge Graph */}
        {studySubTab === 'graph' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleGenGraph}
              className="w-full py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Network className="w-3.5 h-3.5" />}
              Build Concept Graph
            </button>
            {graph && graphLayout ? (
              <div className="space-y-2">
                <div className="rounded-xl border p-2 overflow-hidden" style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}>
                  <svg viewBox="0 0 320 300" className="w-full h-72">
                    {graph.edges.map((e, i) => {
                      const a = graphLayout.positions.get(e.source);
                      const b = graphLayout.positions.get(e.target);
                      if (!a || !b) return null;
                      return (
                        <line
                          key={i}
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke="var(--border)"
                          strokeWidth={Math.min(3, 0.8 + e.weight * 0.5)}
                        />
                      );
                    })}
                    {graph.nodes.map((n, i) => {
                      const pos = graphLayout.positions.get(n.id);
                      if (!pos) return null;
                      const isCore = i < 4;
                      return (
                        <g
                          key={n.id}
                          onClick={() => onJumpToPage(n.page)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={pos.x}
                            cy={pos.y}
                            r={isCore ? 22 : 16}
                            fill={isCore ? 'var(--accent)' : 'var(--bg-elevated)'}
                            stroke="var(--accent)"
                            strokeWidth={1.5}
                          />
                          <text
                            x={pos.x}
                            y={pos.y + 3}
                            textAnchor="middle"
                            fontSize={isCore ? 8.5 : 7.5}
                            fontWeight={600}
                            fill={isCore ? '#ffffff' : 'var(--fg)'}
                          >
                            {n.label.slice(0, 10)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
                <p className="text-[11px] text-center" style={{ color: 'var(--fg-muted)' }}>
                  Tap any concept node to jump to its first mention in the PDF.
                </p>
              </div>
            ) : (
              <p className="text-xs text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                Map key concepts and how they connect across the document.
              </p>
            )}
          </>
        )}

        {/* Focus Timer */}
        {studySubTab === 'timer' && (
          <div className="py-4 text-center space-y-5">
            <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
              Focus Session
            </div>
            <div
              className="w-40 h-40 mx-auto rounded-full border-4 flex flex-col items-center justify-center shadow-inner"
              style={{ borderColor: timerRunning ? 'var(--accent)' : 'var(--border)' }}
            >
              <div className="text-4xl font-mono font-bold">
                {String(timerMins).padStart(2, '0')}:{String(timerSecs).padStart(2, '0')}
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--fg-muted)' }}>
                {timerRunning ? 'Stay focused' : 'Paused'}
              </div>
            </div>

            <div className="flex justify-center gap-2">
              {[25, 45, 90].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTimerPreset(m)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer"
                  style={{
                    borderColor: timerPresetMinutes === m ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: timerPresetMinutes === m ? 'var(--accent-soft)' : 'transparent',
                    color: timerPresetMinutes === m ? 'var(--accent)' : 'var(--fg)',
                  }}
                >
                  {m}m
                </button>
              ))}
            </div>

            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={toggleTimer}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {timerRunning ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                onClick={resetTimer}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm border cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                <RotateCcw className="w-4 h-4" />
                Reset
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
