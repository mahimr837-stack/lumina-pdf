import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flag,
  GraduationCap,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { getAllDocuments } from '../../db/database';
import { generateQuiz } from '../../services/aiService';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { PdfDocumentRecord, QuizQuestion } from '../../types/workspace';

const DEFAULT_TOPIC_TEXT =
  'Self-attention computes compatibility between Query, Key, and Value vectors using scaled dot-product attention divided by the square root of key dimension d_k to stabilize gradients. Softmax normalizes attention scores into probabilities summing to 1. Multi-head attention projects inputs into h parallel subspaces. Positional encoding injects sequence order information, while residual connections and Layer Normalization stabilize deep stacks of Transformer encoder and decoder blocks. Active recall using flashcards, quizzes, and spaced repetition consistently outperforms passive re-reading.';

export const ExamsView: React.FC = () => {
  const { aiSettings, openDocument, pushToast } = useWorkspaceStore();
  const [docs, setDocs] = useState<PdfDocumentRecord[]>([]);
  const [sourceId, setSourceId] = useState<string>('sample');
  const [customTopic, setCustomTopic] = useState('');
  const [count, setCount] = useState<number>(5);
  const [minutes, setMinutes] = useState<number>(10);

  const [phase, setPhase] = useState<'setup' | 'running' | 'review'>('setup');
  const [busy, setBusy] = useState(false);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [remainingSec, setRemainingSec] = useState(600);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    getAllDocuments().then(setDocs).catch(() => {});
  }, []);

  useEffect(() => {
    if (phase !== 'running') return;
    const id = window.setInterval(() => {
      setElapsedSec((e) => e + 1);
      setRemainingSec((r) => {
        if (r <= 1) {
          setPhase('review');
          pushToast('Time is up! Exam submitted automatically.', 'info');
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const startExam = async () => {
    setBusy(true);
    try {
      let textByPage: Record<number, string> = { 1: DEFAULT_TOPIC_TEXT };
      if (sourceId === 'custom' && customTopic.trim()) {
        textByPage = { 1: customTopic.trim() };
      } else if (sourceId !== 'sample') {
        const doc = docs.find((d) => d.id === sourceId);
        if (doc) {
          textByPage = { ...doc.extractedTextByPage, ...doc.ocrTextByPage };
        }
      }
      const res = await generateQuiz(aiSettings, textByPage, count);
      if (!res.data.length) {
        pushToast('Not enough text to build questions. Try pasting notes or selecting another PDF.', 'warning');
        return;
      }
      setQuestions(res.data);
      setAnswers({});
      setFlagged(new Set());
      setCurrentIdx(0);
      setRemainingSec(minutes * 60);
      setElapsedSec(0);
      setPhase('running');
      pushToast(`Started ${res.data.length}-question mock exam (${res.providerLabel})`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const score = questions.reduce(
    (sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const pct = questions.length ? Math.round((score / questions.length) * 100) : 0;

  const fmt = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <GraduationCap className="w-6 h-6" style={{ color: 'var(--accent)' }} />
              Mock Exams
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
              Generate timed multiple-choice model tests from any PDF in your library or custom study notes.
            </p>
          </div>
          {phase === 'running' && (
            <div
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border font-mono text-sm font-bold"
              style={{
                borderColor: remainingSec < 60 ? 'var(--danger)' : 'var(--accent)',
                color: remainingSec < 60 ? 'var(--danger)' : 'var(--accent)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            >
              <Clock className="w-4 h-4" />
              {fmt(remainingSec)}
            </div>
          )}
        </div>

        {/* Setup Phase */}
        {phase === 'setup' && (
          <div
            className="rounded-2xl border p-6 space-y-5"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                Source Material
              </label>
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border text-sm outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
              >
                <option value="sample">Built-in Sample — Transformers & Active Recall</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    PDF: {d.title} ({d.pageCount} pages)
                  </option>
                ))}
                <option value="custom">Custom pasted notes / topic</option>
              </select>
            </div>

            {sourceId === 'custom' && (
              <textarea
                rows={5}
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Paste your chapter notes or study material here..."
                className="w-full rounded-xl border p-3 text-sm outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
              />
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>Questions</span>
                <div className="flex gap-2">
                  {[5, 10, 15].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className="flex-1 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: count === n ? 'var(--accent)' : 'var(--border)',
                        backgroundColor: count === n ? 'var(--accent-soft)' : 'var(--bg)',
                        color: count === n ? 'var(--accent)' : 'var(--fg)',
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>Time Limit</span>
                <div className="flex gap-2">
                  {[5, 10, 20].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMinutes(m)}
                      className="flex-1 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: minutes === m ? 'var(--accent)' : 'var(--border)',
                        backgroundColor: minutes === m ? 'var(--accent-soft)' : 'var(--bg)',
                        color: minutes === m ? 'var(--accent)' : 'var(--fg)',
                      }}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={startExam}
              className="w-full py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
              Start Timed Mock Exam
            </button>
          </div>
        )}

        {/* Running Phase */}
        {phase === 'running' && questions[currentIdx] && (() => {
          const q = questions[currentIdx];
          const isFlagged = flagged.has(q.id);
          return (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div
                className="md:col-span-3 rounded-2xl border p-6 space-y-5"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--fg-muted)' }}>
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFlagged((prev) => {
                        const next = new Set(prev);
                        if (next.has(q.id)) next.delete(q.id);
                        else next.add(q.id);
                        return next;
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs cursor-pointer"
                    style={{
                      borderColor: isFlagged ? 'var(--warning)' : 'var(--border)',
                      color: isFlagged ? 'var(--warning)' : 'var(--fg-muted)',
                    }}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    {isFlagged ? 'Flagged' : 'Flag'}
                  </button>
                </div>

                <div className="text-base font-medium leading-relaxed whitespace-pre-wrap">
                  {q.question}
                </div>

                <div className="space-y-2.5">
                  {q.options.map((opt, oi) => {
                    const selected = answers[q.id] === oi;
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                        className="w-full text-left p-3.5 rounded-xl border text-sm transition cursor-pointer"
                        style={{
                          borderColor: selected ? 'var(--accent)' : 'var(--border)',
                          backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg)',
                        }}
                      >
                        <strong className="mr-2">{String.fromCharCode(65 + oi)}.</strong>
                        {opt}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    Previous
                  </button>
                  {currentIdx < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentIdx((i) => i + 1)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      Next
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPhase('review')}
                      className="px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--success)', color: '#fff' }}
                    >
                      Submit Exam
                    </button>
                  )}
                </div>
              </div>

              {/* Question navigator palette */}
              <div
                className="rounded-2xl border p-4 space-y-4 h-fit"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
              >
                <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  Navigator
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {questions.map((item, i) => {
                    const isAns = answers[item.id] !== undefined;
                    const isFlg = flagged.has(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCurrentIdx(i)}
                        className="h-8 rounded-lg text-xs font-semibold border cursor-pointer"
                        style={{
                          borderColor: i === currentIdx ? 'var(--accent)' : isFlg ? 'var(--warning)' : 'var(--border)',
                          backgroundColor: isAns ? 'var(--accent-soft)' : 'var(--bg)',
                          color: isFlg ? 'var(--warning)' : isAns ? 'var(--accent)' : 'var(--fg)',
                        }}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setPhase('review')}
                  className="w-full py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--success)', color: '#fff' }}
                >
                  Submit ({Object.keys(answers).length}/{questions.length})
                </button>
              </div>
            </div>
          );
        })()}

        {/* Review Phase */}
        {phase === 'review' && (
          <div className="space-y-5">
            <div
              className="rounded-2xl border p-6 flex flex-wrap items-center justify-between gap-4"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
            >
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  Exam Results
                </div>
                <div className="text-3xl font-bold mt-1">
                  {score} / {questions.length} ({pct}%)
                </div>
                <div className="text-xs mt-1" style={{ color: 'var(--fg-muted)' }}>
                  Time taken: {fmt(elapsedSec)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <RotateCcw className="w-4 h-4" />
                New Exam
              </button>
            </div>

            <div className="space-y-3">
              {questions.map((q, i) => {
                const chosen = answers[q.id];
                const ok = chosen === q.correctIndex;
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border p-4 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: ok ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold whitespace-pre-wrap">
                        {i + 1}. {q.question}
                      </div>
                      {ok ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-xs">
                      <span style={{ color: 'var(--fg-muted)' }}>Your answer: </span>
                      <strong>{chosen !== undefined ? q.options[chosen] : 'Unanswered'}</strong>
                      {!ok && (
                        <>
                          {' · '}
                          <span className="text-emerald-600 font-semibold">
                            Correct: {q.options[q.correctIndex]}
                          </span>
                        </>
                      )}
                    </div>
                    {q.explanation && (
                      <p className="text-xs pt-1 border-t" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                        {q.explanation}
                        {sourceId !== 'sample' && sourceId !== 'custom' && q.page && (
                          <button
                            type="button"
                            onClick={() => openDocument(sourceId, q.page!)}
                            className="ml-2 font-semibold cursor-pointer"
                            style={{ color: 'var(--accent)' }}
                          >
                            Open p.{q.page} →
                          </button>
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
