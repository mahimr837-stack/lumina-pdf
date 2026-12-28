import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Loader2 } from 'lucide-react';
import {
  db,
  getDocumentById,
  loadDocumentAnnotations,
  replaceDocumentAnnotations,
  updateDocumentMeta,
} from '../../db/database';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { loadPdfDocument } from '../../services/pdfEngine';
import { ocrImageSource } from '../../services/ocrService';
import { askLumi, lookupDictionary, summarizeDocument, translateText } from '../../services/aiService';
import { RoomChannel, type RoomPeer } from '../../services/roomSync';
import type {
  AiDiagramRecord,
  AnnotationSnapshot,
  ChatMessage,
  FlashcardRecord,
  HighlightAnnotation,
  HighlightKind,
  ImageStampAnnotation,
  NormPoint,
  NormRect,
  NotebookPageRecord,
  PaperStyle,
  PdfDocumentRecord,
  StickyNoteAnnotation,
  StrokeAnnotation,
} from '../../types/workspace';
import { createId } from '../../utils/id';
import { ReaderToolbar } from './ReaderToolbar';
import { ReaderLeftPanel } from './ReaderLeftPanel';
import { DocumentSearchBar } from './DocumentSearchBar';
import { PdfPageView } from './PdfPageView';
import { SelectionPopover } from './SelectionPopover';
import { ReaderRightPanel } from './ReaderRightPanel';
import { ExportModal } from './ExportModal';
import { ShareModal } from './ShareModal';
import { LensTranslateModal } from './LensTranslateModal';
import { AutoExplainModal } from './AutoExplainModal';

export const ReaderView: React.FC = () => {
  const {
    activeDocId,
    currentPage,
    setCurrentPage,
    jumpRequest,
    clearJumpRequest,
    zoom,
    setZoom,
    fitWidthTick,
    leftOutlineOpen,
    setLeftOutlineOpen,
    pdfInvert,
    pageLayout,
    shareModalOpen,
    setShareModalOpen,
    memoryFacts,
    rightPanelOpen,
    activeTool,
    setActiveTool,
    inkColor,
    highlightColor,
    strokeWidth,
    opacity,
    searchBarOpen,
    setSearchBarOpen,
    exportModalOpen,
    setExportModalOpen,
    lensModalOpen,
    setLensModalOpen,
    autoExplainModalOpen,
    setAutoExplainModalOpen,
    aiSettings,
    undoStacks,
    redoStacks,
    pushUndoSnapshot,
    popUndoSnapshot,
    popRedoSnapshot,
    activeRoomCode,
    activeRoomRole,
    setActiveRoomCode,
    setView,
    pendingLumiPrompt,
    clearPendingLumiPrompt,
    sendPromptToLumi,
    setRightTab,
    setRightPanelOpen,
    triggerFitWidth,
    pushToast,
  } = useWorkspaceStore();

  const [doc, setDoc] = useState<PdfDocumentRecord | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [highlights, setHighlights] = useState<HighlightAnnotation[]>([]);
  const [strokes, setStrokes] = useState<StrokeAnnotation[]>([]);
  const [notes, setNotes] = useState<StickyNoteAnnotation[]>([]);
  const [stamps, setStamps] = useState<ImageStampAnnotation[]>([]);
  const [diagrams, setDiagrams] = useState<AiDiagramRecord[]>([]);
  const [notebookPages, setNotebookPages] = useState<NotebookPageRecord[]>([]);
  const [chats, setChats] = useState<ChatMessage[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardRecord[]>([]);
  const [lumiBusy, setLumiBusy] = useState(false);
  const [isOcrBusy, setIsOcrBusy] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pendingStampDataUrl, setPendingStampDataUrl] = useState<string | null>(null);
  const [flashHighlightId, setFlashHighlightId] = useState<string | null>(null);
  const [flashNoteId, setFlashNoteId] = useState<string | null>(null);
  const [selection, setSelection] = useState<{
    page: number;
    text: string;
    rects: NormRect[];
    x: number;
    y: number;
  } | null>(null);
  const [peerCursors, setPeerCursors] = useState<
    Array<{ id: string; name: string; color: string; page: number; x: number; y: number }>
  >([]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<RoomChannel | null>(null);
  const peersMapRef = useRef<Map<string, RoomPeer>>(new Map());
  const suppressScrollSpyUntilRef = useRef(0);
  const lastRoomBroadcastPageRef = useRef<number | null>(null);
  const mobileFitDoneForDocRef = useRef<string | null>(null);
  const lastConsumedJumpNonceRef = useRef<number | null>(null);
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;

  // Merged text (OCR overrides or supplements PDF text layer)
  const textByPage = useMemo(() => {
    const merged: Record<number, string> = {};
    if (!doc) return merged;
    for (let p = 1; p <= doc.pageCount; p++) {
      const ocr = doc.ocrTextByPage?.[p]?.trim();
      const raw = doc.extractedTextByPage?.[p]?.trim();
      merged[p] = ocr || raw || '';
    }
    return merged;
  }, [doc]);

  // Load document & annotations
  useEffect(() => {
    if (!activeDocId) return;
    let cancelled = false;
    let loadedPdf: PDFDocumentProxy | null = null;
    setSelection(null);
    setPendingStampDataUrl(null);
    lastRoomBroadcastPageRef.current = null;

    const load = async () => {
      setLoading(true);
      try {
        const record = await getDocumentById(activeDocId);
        if (cancelled) return;
        if (!record) {
          pushToast('Document not found in local library.', 'error');
          setView('library');
          return;
        }
        const [pdfProxy, anns] = await Promise.all([
          loadPdfDocument(record.pdfBytes),
          loadDocumentAnnotations(activeDocId),
        ]);
        if (cancelled) {
          pdfProxy.destroy();
          return;
        }
        loadedPdf = pdfProxy;
        setDoc(record);
        setPdf(pdfProxy);
        setHighlights(anns.highlights);
        setStrokes(anns.strokes);
        setNotes(anns.notes);
        setStamps(anns.stamps);
        setDiagrams(anns.diagrams);
        setNotebookPages(anns.notebookPages);
        setChats(anns.chats);
        setFlashcards(anns.flashcards);
        await updateDocumentMeta(activeDocId, { lastOpenedAt: Date.now() });
        if (window.innerWidth < 768) {
          setRightPanelOpen(false);
        }
      } catch (err) {
        pushToast(`Failed to load PDF: ${err instanceof Error ? err.message : String(err)}`, 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();

    return () => {
      cancelled = true;
      loadedPdf?.destroy();
      window.speechSynthesis?.cancel();
    };
  }, [activeDocId]);

  // Trigger initial mobile fit-width once PDF and scroll container are mounted
  useEffect(() => {
    if (!doc || !pdf || loading || !scrollContainerRef.current) return;
    if (window.innerWidth < 768 && mobileFitDoneForDocRef.current !== doc.id) {
      mobileFitDoneForDocRef.current = doc.id;
      triggerFitWidth();
    }
  }, [doc, pdf, loading, triggerFitWidth]);

  // Study Room BroadcastChannel sync
  useEffect(() => {
    if (!activeRoomCode) {
      roomRef.current?.close();
      roomRef.current = null;
      setPeerCursors([]);
      return;
    }
    const ch = new RoomChannel(activeRoomCode, currentPage, activeRoomRole);
    roomRef.current = ch;
    const unsub = ch.onEvent((ev) => {
      if (ev.type === 'join' || ev.type === 'heartbeat') {
        peersMapRef.current.set(ev.peer.id, ev.peer);
      } else if (ev.type === 'leave') {
        peersMapRef.current.delete(ev.peerId);
        setPeerCursors((prev) => prev.filter((p) => p.id !== ev.peerId));
      } else if (ev.type === 'page') {
        if (ev.peerId === ch.me.id) return;
        lastRoomBroadcastPageRef.current = ev.page;
        scrollToPageRef.current(ev.page, { broadcastPage: false });
      } else if (ev.type === 'cursor') {
        const peer = peersMapRef.current.get(ev.peerId);
        const name = peer?.name || 'Peer';
        const color = peer?.color || '#3b82f6';
        setPeerCursors((prev) => {
          const rest = prev.filter((p) => p.id !== ev.peerId);
          return [...rest, { id: ev.peerId, name, color, page: ev.page, x: ev.x, y: ev.y }];
        });
      } else if (ev.type === 'highlight') {
        pushToast(`${ev.sender} highlighted on p.${ev.page}`, 'info');
      }
    });

    return () => {
      unsub();
      ch.close();
      roomRef.current = null;
    };
  }, [activeRoomCode]);

  // Fit width trigger
  useEffect(() => {
    if (!fitWidthTick || !pdf || !scrollContainerRef.current) return;
    let cancelled = false;
    const pageToMeasure = doc ? Math.max(1, Math.min(doc.pageCount, currentPage)) : 1;
    pdf.getPage(pageToMeasure).then((page) => {
      if (cancelled || !scrollContainerRef.current) return;
      const rotation = ((page.rotate || 0) + (doc?.rotations?.[pageToMeasure] || 0)) % 360;
      const vp = page.getViewport({ scale: 1, rotation });
      const pad = window.innerWidth < 768 ? 32 : 64;
      const avail = scrollContainerRef.current.clientWidth - pad;
      if (avail > 100 && vp.width > 0) {
        setZoom(Math.max(0.4, Math.min(2.5, avail / vp.width)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fitWidthTick]);

  // Handle jump requests
  const scrollToPage = useCallback(
    (page: number, opts?: { broadcastPage?: boolean }) => {
      const maxPage = doc?.pageCount ?? page;
      const clamped = Math.max(1, Math.min(maxPage, Math.round(page)));
      suppressScrollSpyUntilRef.current = performance.now() + 650;
      setCurrentPage(clamped);
      if (
        opts?.broadcastPage !== false &&
        activeRoomCode &&
        roomRef.current &&
        lastRoomBroadcastPageRef.current !== clamped
      ) {
        lastRoomBroadcastPageRef.current = clamped;
        roomRef.current.broadcast({
          type: 'page',
          peerId: roomRef.current.me.id,
          page: clamped,
        });
      }
      if (pageLayout === 'single') {
        window.requestAnimationFrame(() => {
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = 0;
          }
        });
      } else {
        window.setTimeout(() => {
          document
            .getElementById(`pdf-page-${clamped}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 30);
      }
    },
    [doc?.pageCount, pageLayout, activeRoomCode, setCurrentPage]
  );

  const scrollToPageRef = useRef(scrollToPage);
  scrollToPageRef.current = scrollToPage;

  // Single rAF-throttled scroll-spy listener in continuous scroll mode
  useEffect(() => {
    if (pageLayout !== 'scroll' || loading || !doc) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    let rafId = 0;

    const updateActivePage = () => {
      rafId = 0;
      if (performance.now() < suppressScrollSpyUntilRef.current) return;
      const pageEls = container.querySelectorAll<HTMLElement>('[data-pdf-page]');
      if (!pageEls.length) return;

      const cRect = container.getBoundingClientRect();
      const cCenter = cRect.top + cRect.height / 2;

      let bestPage = currentPageRef.current;
      let bestDist = Infinity;
      let currentDist = Infinity;
      let currentContainsCenter = false;

      pageEls.forEach((el) => {
        const p = Number(el.dataset.pdfPage);
        if (!p) return;
        const rect = el.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        const dist = Math.abs(center - cCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = p;
        }
        if (p === currentPageRef.current) {
          currentDist = dist;
          currentContainsCenter = rect.top <= cCenter && rect.bottom >= cCenter;
        }
      });

      if (
        bestPage !== currentPageRef.current &&
        (currentDist === Infinity ||
          (!currentContainsCenter && bestDist + 12 < currentDist) ||
          bestDist + 28 < currentDist)
      ) {
        setCurrentPage(bestPage);
        if (
          activeRoomCode &&
          roomRef.current &&
          lastRoomBroadcastPageRef.current !== bestPage
        ) {
          lastRoomBroadcastPageRef.current = bestPage;
          roomRef.current.broadcast({
            type: 'page',
            peerId: roomRef.current.me.id,
            page: bestPage,
          });
        }
      }
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActivePage);
    };

    const clearSuppression = () => {
      suppressScrollSpyUntilRef.current = 0;
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    container.addEventListener('wheel', clearSuppression, { passive: true });
    container.addEventListener('touchstart', clearSuppression, { passive: true });

    return () => {
      container.removeEventListener('scroll', onScroll);
      container.removeEventListener('wheel', clearSuppression);
      container.removeEventListener('touchstart', clearSuppression);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [pageLayout, loading, doc?.id, doc?.pageCount, activeRoomCode, setCurrentPage]);

  useEffect(() => {
    if (!jumpRequest || loading || !doc || doc.id !== activeDocId) return;
    if (lastConsumedJumpNonceRef.current === jumpRequest.nonce) return;
    lastConsumedJumpNonceRef.current = jumpRequest.nonce;
    scrollToPageRef.current(jumpRequest.page);
    if (jumpRequest.highlightId) {
      setFlashHighlightId(jumpRequest.highlightId);
      setTimeout(() => setFlashHighlightId(null), 1600);
    }
    if (jumpRequest.noteId) {
      setFlashNoteId(jumpRequest.noteId);
      setTimeout(() => setFlashNoteId(null), 1600);
    }
    clearJumpRequest();
  }, [jumpRequest?.nonce, activeDocId, doc?.id, doc?.pageCount, loading, clearJumpRequest]);

  // Snapshot helpers for Undo/Redo
  const getSnapshot = useCallback(
    (): AnnotationSnapshot => ({
      highlights: [...highlights],
      strokes: [...strokes],
      notes: [...notes],
      stamps: [...stamps],
    }),
    [highlights, strokes, notes, stamps]
  );

  const recordUndo = useCallback(() => {
    if (doc) pushUndoSnapshot(doc.id, getSnapshot());
  }, [doc, pushUndoSnapshot, getSnapshot]);

  const handleUndo = useCallback(async () => {
    if (!doc) return;
    const prev = popUndoSnapshot(doc.id, getSnapshot());
    if (!prev) return;
    setHighlights(prev.highlights);
    setStrokes(prev.strokes);
    setNotes(prev.notes);
    setStamps(prev.stamps);
    await replaceDocumentAnnotations(doc.id, prev);
  }, [doc, popUndoSnapshot, getSnapshot]);

  const handleRedo = useCallback(async () => {
    if (!doc) return;
    const next = popRedoSnapshot(doc.id, getSnapshot());
    if (!next) return;
    setHighlights(next.highlights);
    setStrokes(next.strokes);
    setNotes(next.notes);
    setStamps(next.stamps);
    await replaceDocumentAnnotations(doc.id, next);
  }, [doc, popRedoSnapshot, getSnapshot]);

  // Document meta actions
  const handleRotatePage = useCallback(
    async (delta: number) => {
      if (!doc) return;
      const prevRot = doc.rotations?.[currentPage] || 0;
      const nextRot = (prevRot + delta + 360) % 360;
      const rotations = { ...(doc.rotations || {}), [currentPage]: nextRot };
      setDoc({ ...doc, rotations });
      await updateDocumentMeta(doc.id, { rotations });
    },
    [doc, currentPage]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchBarOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !inInput) {
        e.preventDefault();
        handleUndo();
      } else if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')) {
        if (!inInput) {
          e.preventDefault();
          handleRedo();
        }
      } else if (!inInput && (e.key.toLowerCase() === 'q' || e.key === '[')) {
        handleRotatePage(-90);
      } else if (!inInput && (e.key.toLowerCase() === 'e' || e.key === ']')) {
        handleRotatePage(90);
      } else if (!inInput && (e.key === '+' || e.key === '=')) {
        setZoom(zoom + 0.15);
      } else if (!inInput && e.key === '-') {
        setZoom(zoom - 0.15);
      } else if (e.key === 'Escape') {
        setSelection(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, handleRotatePage, zoom, setZoom, setSearchBarOpen]);

  // Annotation mutations
  const addHighlight = async (h: HighlightAnnotation) => {
    recordUndo();
    setHighlights((prev) => [...prev, h]);
    await db.highlights.put(h);
    roomRef.current?.broadcast({
      type: 'highlight',
      sender: roomRef.current.me.name,
      page: h.page,
      text: h.text,
      color: h.color,
    });
  };

  const deleteHighlight = async (id: string) => {
    recordUndo();
    setHighlights((prev) => prev.filter((h) => h.id !== id));
    await db.highlights.delete(id);
  };

  const addStroke = async (s: StrokeAnnotation) => {
    recordUndo();
    setStrokes((prev) => [...prev, s]);
    await db.strokes.put(s);
  };

  const updateStroke = async (s: StrokeAnnotation) => {
    recordUndo();
    setStrokes((prev) => prev.map((item) => (item.id === s.id ? s : item)));
    await db.strokes.put(s);
  };

  const deleteStroke = async (id: string) => {
    recordUndo();
    setStrokes((prev) => prev.filter((s) => s.id !== id));
    await db.strokes.delete(id);
  };

  const addNote = async (n: StickyNoteAnnotation) => {
    recordUndo();
    setNotes((prev) => [...prev, n]);
    await db.notes.put(n);
  };

  const updateNote = async (n: StickyNoteAnnotation, shouldRecordUndo = false) => {
    if (shouldRecordUndo) recordUndo();
    setNotes((prev) => prev.map((item) => (item.id === n.id ? n : item)));
    await db.notes.put(n);
  };

  const deleteNote = async (id: string) => {
    recordUndo();
    setNotes((prev) => prev.filter((n) => n.id !== id));
    await db.notes.delete(id);
  };

  const addStamp = async (st: ImageStampAnnotation) => {
    recordUndo();
    setStamps((prev) => [...prev, st]);
    await db.stamps.put(st);
  };

  const updateStamp = async (st: ImageStampAnnotation) => {
    recordUndo();
    setStamps((prev) => prev.map((item) => (item.id === st.id ? st : item)));
    await db.stamps.put(st);
  };

  const deleteStamp = async (id: string) => {
    recordUndo();
    setStamps((prev) => prev.filter((st) => st.id !== id));
    await db.stamps.delete(id);
  };

  const handleToggleBookmark = async () => {
    if (!doc) return;
    const existing = doc.bookmarks || [];
    const next = existing.includes(currentPage)
      ? existing.filter((p) => p !== currentPage)
      : [...existing, currentPage].sort((a, b) => a - b);
    setDoc({ ...doc, bookmarks: next });
    await updateDocumentMeta(doc.id, { bookmarks: next });
    pushToast(
      next.includes(currentPage) ? `Bookmarked page ${currentPage}` : `Removed bookmark on page ${currentPage}`,
      'info'
    );
  };

  const handleInsertBlankPage = async (paper: PaperStyle) => {
    if (!doc) return;
    const bp = {
      id: createId('blank'),
      afterPage: currentPage,
      paper,
      strokes: [],
      createdAt: Date.now(),
    };
    const blankPages = [...(doc.blankPages || []), bp];
    setDoc({ ...doc, blankPages });
    await updateDocumentMeta(doc.id, { blankPages });
    pushToast(`Inserted ${paper} note page after page ${currentPage}`, 'success');
  };

  const handleChangeBlankPaper = async (blankId: string, paper: PaperStyle) => {
    if (!doc) return;
    const blankPages = (doc.blankPages || []).map((bp) =>
      bp.id === blankId ? { ...bp, paper } : bp
    );
    setDoc({ ...doc, blankPages });
    await updateDocumentMeta(doc.id, { blankPages });
  };

  const handleDeleteBlankPage = async (blankId: string) => {
    if (!doc) return;
    const blankPages = (doc.blankPages || []).filter((bp) => bp.id !== blankId);
    setDoc({ ...doc, blankPages });
    await updateDocumentMeta(doc.id, { blankPages });
    pushToast('Deleted blank page', 'info');
  };

  // Notebook pages
  const handleAddNotebookPage = async (paper: PaperStyle) => {
    if (!doc) return;
    const page: NotebookPageRecord = {
      id: createId('nb'),
      docId: doc.id,
      index: notebookPages.length,
      paper,
      strokes: [],
      createdAt: Date.now(),
    };
    setNotebookPages((prev) => [...prev, page]);
    await db.notebookPages.put(page);
  };

  const handleChangeNotebookPaper = async (id: string, paper: PaperStyle) => {
    const target = notebookPages.find((p) => p.id === id);
    if (!target) return;
    const updated = { ...target, paper };
    setNotebookPages((prev) => prev.map((p) => (p.id === id ? updated : p)));
    await db.notebookPages.put(updated);
  };

  const handleDeleteNotebookPage = async (id: string) => {
    setNotebookPages((prev) => prev.filter((p) => p.id !== id));
    await db.notebookPages.delete(id);
  };

  // Lumi AI
  const sendLumiMessage = async (
    question: string,
    opts?: { scope?: 'page' | 'doc'; imageDataUrl?: string; page?: number }
  ) => {
    if (!doc) return;
    const targetPage = opts?.page ?? currentPage;
    const userMsg: ChatMessage = {
      id: createId('msg'),
      docId: doc.id,
      role: 'user',
      content: question,
      pageRef: targetPage,
      imageDataUrl: opts?.imageDataUrl,
      createdAt: Date.now(),
    };
    setChats((prev) => [...prev, userMsg]);
    await db.chats.put(userMsg);
    setRightTab('lumi');
    setRightPanelOpen(true);
    setLumiBusy(true);

    try {
      const ctx =
        opts?.scope === 'doc'
          ? Object.entries(textByPage)
              .map(([p, t]) => `[p.${p}] ${t}`)
              .join('\n\n')
          : textByPage[targetPage] || '';
      const res = await askLumi(
        aiSettings,
        question,
        ctx,
        targetPage,
        opts?.imageDataUrl,
        memoryFacts.map((m) => m.text)
      );
      const aiMsg: ChatMessage = {
        id: createId('msg'),
        docId: doc.id,
        role: 'assistant',
        content: res.data.text,
        pageRef: targetPage,
        citations: res.data.citations,
        isLocalFallback: res.isLocalFallback,
        createdAt: Date.now(),
      };
      setChats((prev) => [...prev, aiMsg]);
      await db.chats.put(aiMsg);
    } finally {
      setLumiBusy(false);
    }
  };

  useEffect(() => {
    if (pendingLumiPrompt && doc) {
      const { text, imageDataUrl, page } = pendingLumiPrompt;
      clearPendingLumiPrompt();
      sendLumiMessage(text, { imageDataUrl, page });
    }
  }, [pendingLumiPrompt, doc]);

  const handleSummarizePdf = async () => {
    if (!doc) return;
    setRightTab('lumi');
    setRightPanelOpen(true);
    const userMsg: ChatMessage = {
      id: createId('msg'),
      docId: doc.id,
      role: 'user',
      content: `Summarize the entire document "${doc.title}"`,
      createdAt: Date.now(),
    };
    setChats((prev) => [...prev, userMsg]);
    await db.chats.put(userMsg);
    setLumiBusy(true);
    try {
      const res = await summarizeDocument(aiSettings, textByPage, doc.title);
      const aiMsg: ChatMessage = {
        id: createId('msg'),
        docId: doc.id,
        role: 'assistant',
        content: res.data,
        isLocalFallback: res.isLocalFallback,
        createdAt: Date.now(),
      };
      setChats((prev) => [...prev, aiMsg]);
      await db.chats.put(aiMsg);
    } finally {
      setLumiBusy(false);
    }
  };

  const handleDefineSelection = async (text: string) => {
    if (!doc) return;
    setRightTab('lumi');
    setRightPanelOpen(true);
    const userMsg: ChatMessage = {
      id: createId('msg'),
      docId: doc.id,
      role: 'user',
      content: `Define: "${text}"`,
      pageRef: currentPage,
      createdAt: Date.now(),
    };
    setChats((prev) => [...prev, userMsg]);
    await db.chats.put(userMsg);
    setLumiBusy(true);
    try {
      const res = await lookupDictionary(aiSettings, text);
      const aiMsg: ChatMessage = {
        id: createId('msg'),
        docId: doc.id,
        role: 'assistant',
        content: res.data,
        pageRef: currentPage,
        isLocalFallback: res.isLocalFallback,
        createdAt: Date.now(),
      };
      setChats((prev) => [...prev, aiMsg]);
      await db.chats.put(aiMsg);
    } finally {
      setLumiBusy(false);
    }
  };

  // Read aloud (Web SpeechSynthesis)
  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) {
      pushToast('Text-to-speech is not supported in this browser.', 'warning');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 4000));
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleToggleReadAloud = () => {
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const text = textByPage[currentPage];
    if (!text) {
      pushToast('No text found on this page to read aloud.', 'warning');
      return;
    }
    speakText(text);
  };

  // Selection popover actions
  const applySelectionHighlight = (kind: HighlightKind, color: string) => {
    if (!selection || !doc) return;
    addHighlight({
      id: createId('hl'),
      docId: doc.id,
      page: selection.page,
      kind,
      rects: selection.rects,
      text: selection.text,
      color,
      opacity: kind === 'highlight' ? 0.38 : 0.95,
      createdAt: Date.now(),
    });
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  };

  const handleOcrCurrentPage = async () => {
    if (!doc || !pdf || isOcrBusy) return;
    setIsOcrBusy(true);
    try {
      const page = await pdf.getPage(currentPage);
      const rotation = ((page.rotate || 0) + (doc.rotations?.[currentPage] || 0)) % 360;
      const vp = page.getViewport({ scale: 2.0, rotation });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp } as never).promise;
      const text = await ocrImageSource(canvas, 'eng+ben');
      const ocrTextByPage = { ...(doc.ocrTextByPage || {}), [currentPage]: text };
      setDoc({ ...doc, ocrTextByPage });
      await updateDocumentMeta(doc.id, { ocrTextByPage });
      pushToast(`OCR extracted ${text.length} chars on page ${currentPage}`, 'success');
    } catch (err) {
      pushToast(`Page OCR failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setIsOcrBusy(false);
    }
  };

  const handleTranslateSelection = async (text: string, page: number) => {
    if (!doc) return;
    const targetLang = aiSettings.targetLanguage || 'Bangla';
    setRightTab('lumi');
    setRightPanelOpen(true);
    const userMsg: ChatMessage = {
      id: createId('msg'),
      docId: doc.id,
      role: 'user',
      content: `Translate to ${targetLang}:\n"${text}"`,
      pageRef: page,
      createdAt: Date.now(),
    };
    setChats((prev) => [...prev, userMsg]);
    await db.chats.put(userMsg);
    setLumiBusy(true);
    try {
      const res = await translateText(aiSettings, text, targetLang);
      const aiMsg: ChatMessage = {
        id: createId('msg'),
        docId: doc.id,
        role: 'assistant',
        content: res.data,
        pageRef: page,
        isLocalFallback: res.isLocalFallback,
        createdAt: Date.now(),
      };
      setChats((prev) => [...prev, aiMsg]);
      await db.chats.put(aiMsg);
    } finally {
      setLumiBusy(false);
    }
  };

  const handleSaveDiagram = async (d: AiDiagramRecord) => {
    setDiagrams((prev) => [d, ...prev]);
    await db.diagrams.put(d);
  };

  const handleDeleteDiagram = async (id: string) => {
    setDiagrams((prev) => prev.filter((d) => d.id !== id));
    await db.diagrams.delete(id);
  };

  const handleSaveFlashcards = async (cards: FlashcardRecord[]) => {
    setFlashcards((prev) => [...cards, ...prev]);
    await db.flashcards.bulkPut(cards);
  };

  const handleDeleteFlashcard = async (id: string) => {
    setFlashcards((prev) => prev.filter((c) => c.id !== id));
    await db.flashcards.delete(id);
  };

  const handleCursorMove = useCallback((page: number, pt: NormPoint) => {
    if (!roomRef.current) return;
    roomRef.current.broadcast({
      type: 'cursor',
      peerId: roomRef.current.me.id,
      page,
      x: pt.x,
      y: pt.y,
    });
  }, []);

  if (loading || !doc || !pdf) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--accent)' }} />
        <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
          Opening PDF locally...
        </p>
      </div>
    );
  }

  const canUndo = (undoStacks[doc.id]?.length ?? 0) > 0;
  const canRedo = (redoStacks[doc.id]?.length ?? 0) > 0;
  const pagesArray =
    pageLayout === 'single'
      ? [currentPage]
      : Array.from({ length: doc.pageCount }, (_, i) => i + 1);

  const countsByPage: Record<number, number> = {};
  for (const h of highlights) countsByPage[h.page] = (countsByPage[h.page] || 0) + 1;
  for (const n of notes) countsByPage[n.page] = (countsByPage[n.page] || 0) + 1;
  for (const s of strokes) if (!s.surfaceId) countsByPage[s.page] = (countsByPage[s.page] || 0) + 1;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <ReaderToolbar
        doc={doc}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onRotatePage={handleRotatePage}
        onToggleBookmark={handleToggleBookmark}
        onInsertBlankPage={handleInsertBlankPage}
        onStampImageSelected={(dataUrl) => {
          setPendingStampDataUrl(dataUrl);
          pushToast('Click anywhere on a PDF page to place your image stamp.', 'info');
        }}
        isSpeaking={isSpeaking}
        onToggleReadAloud={handleToggleReadAloud}
        onSummarizePdf={handleSummarizePdf}
        onOpenRoomShare={() => setShareModalOpen(true)}
        isOcrBusy={isOcrBusy}
        onOcrCurrentPage={handleOcrCurrentPage}
      />

      {searchBarOpen && (
        <DocumentSearchBar textByPage={textByPage} onJumpToPage={scrollToPage} />
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {leftOutlineOpen && (
          <ReaderLeftPanel
            pdf={pdf}
            pageCount={doc.pageCount}
            currentPage={currentPage}
            bookmarks={doc.bookmarks || []}
            textByPage={textByPage}
            countsByPage={countsByPage}
            onJumpToPage={scrollToPage}
            onRemoveBookmark={async (p) => {
              const next = (doc.bookmarks || []).filter((x) => x !== p);
              setDoc({ ...doc, bookmarks: next });
              await updateDocumentMeta(doc.id, { bookmarks: next });
            }}
            onClose={() => setLeftOutlineOpen(false)}
          />
        )}

        {/* Scrollable PDF canvas area */}
        <div
          ref={scrollContainerRef}
          onPointerDown={() => selection && setSelection(null)}
          className="flex-1 overflow-auto p-3 sm:p-6 space-y-6"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        >
          {activeTool === 'ai-screenshot' && (
            <div
              className="sticky top-0 z-30 mx-auto w-fit px-3 py-1.5 rounded-full text-xs font-semibold shadow-md"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              Drag over any diagram, formula, or chart to ask Lumi AI
            </div>
          )}

          {pagesArray.map((pageNum) => (
            <PdfPageView
              key={pageNum}
              docId={doc.id}
              pdf={pdf}
              pageNum={pageNum}
              zoom={zoom}
              rotation={doc.rotations?.[pageNum] || 0}
              pdfInvert={pdfInvert}
              activeTool={activeTool}
              inkColor={inkColor}
              highlightColor={highlightColor}
              strokeWidth={strokeWidth}
              opacity={opacity}
              highlights={highlights.filter((h) => h.page === pageNum)}
              strokes={strokes.filter((s) => s.page === pageNum && !s.surfaceId)}
              notes={notes.filter((n) => n.page === pageNum)}
              stamps={stamps.filter((st) => st.page === pageNum)}
              blankPagesAfter={(doc.blankPages || []).filter((bp) => bp.afterPage === pageNum)}
              allBlankStrokes={strokes.filter((s) => !!s.surfaceId)}
              flashHighlightId={flashHighlightId}
              flashNoteId={flashNoteId}
              pendingStampDataUrl={pendingStampDataUrl}
              onConsumeStamp={() => {
                setPendingStampDataUrl(null);
                setActiveTool('select');
              }}
              onAddHighlight={addHighlight}
              onDeleteHighlight={deleteHighlight}
              onAddStroke={addStroke}
              onUpdateStroke={updateStroke}
              onDeleteStroke={deleteStroke}
              onAddNote={addNote}
              onUpdateNote={updateNote}
              onDeleteNote={deleteNote}
              onAddStamp={addStamp}
              onUpdateStamp={updateStamp}
              onDeleteStamp={deleteStamp}
              onCaptureRegionForAi={(pg, dataUrl) => {
                setActiveTool('cursor');
                sendPromptToLumi(
                  `Explain this selected figure, formula, or region from page ${pg}.`,
                  { imageDataUrl: dataUrl, page: pg }
                );
              }}
              onChangeBlankPaper={handleChangeBlankPaper}
              onDeleteBlankPage={handleDeleteBlankPage}
              onTextSelected={(payload) => {
                if (activeTool === 'underline') {
                  addHighlight({
                    id: createId('hl'),
                    docId: doc.id,
                    page: payload.page,
                    kind: 'underline',
                    rects: payload.rects,
                    text: payload.text,
                    color: highlightColor,
                    opacity: 0.95,
                    createdAt: Date.now(),
                  });
                  window.getSelection()?.removeAllRanges();
                } else if (activeTool === 'strike') {
                  addHighlight({
                    id: createId('hl'),
                    docId: doc.id,
                    page: payload.page,
                    kind: 'strike',
                    rects: payload.rects,
                    text: payload.text,
                    color: highlightColor,
                    opacity: 0.95,
                    createdAt: Date.now(),
                  });
                  window.getSelection()?.removeAllRanges();
                } else {
                  setSelection(payload);
                }
              }}
              onCursorMove={activeRoomCode ? handleCursorMove : undefined}
              peerCursors={peerCursors.filter((p) => p.page === pageNum)}
            />
          ))}
        </div>

        {/* Right Side Panel */}
        {rightPanelOpen && (
          <ReaderRightPanel
            docId={doc.id}
            docTitle={doc.title}
            currentPage={currentPage}
            textByPage={textByPage}
            highlights={highlights}
            notes={notes}
            diagrams={diagrams}
            notebookPages={notebookPages}
            allStrokes={strokes}
            chats={chats}
            flashcards={flashcards}
            lumiBusy={lumiBusy}
            onSendLumi={sendLumiMessage}
            onPinAiNote={(text, page) => {
              addNote({
                id: createId('note'),
                docId: doc.id,
                page,
                x: 0.72,
                y: Math.min(0.86, 0.1 + (notes.length % 6) * 0.08),
                text: text.slice(0, 600),
                color: '#bfdbfe',
                tags: ['ai'],
                origin: 'ai',
                createdAt: Date.now(),
              });
              pushToast(`Pinned AI note onto page ${page}`, 'success');
            }}
            onJumpToHighlight={(h) => {
              scrollToPage(h.page);
              setFlashHighlightId(h.id);
              setTimeout(() => setFlashHighlightId(null), 1600);
            }}
            onDeleteHighlight={deleteHighlight}
            onJumpToNote={(n) => {
              scrollToPage(n.page);
              setFlashNoteId(n.id);
              setTimeout(() => setFlashNoteId(null), 1600);
            }}
            onUpdateNote={updateNote}
            onDeleteNote={deleteNote}
            onSaveDiagram={handleSaveDiagram}
            onDeleteDiagram={handleDeleteDiagram}
            onStampDiagram={(dataUrl, page) => {
              addStamp({
                id: createId('stamp'),
                docId: doc.id,
                page,
                x: 0.12,
                y: 0.15,
                w: 0.45,
                h: 0.3,
                dataUrl,
                createdAt: Date.now(),
              });
            }}
            onAddNotebookPage={handleAddNotebookPage}
            onChangeNotebookPaper={handleChangeNotebookPaper}
            onDeleteNotebookPage={handleDeleteNotebookPage}
            onAddStroke={addStroke}
            onUpdateStroke={updateStroke}
            onDeleteStroke={deleteStroke}
            onSaveFlashcards={handleSaveFlashcards}
            onDeleteFlashcard={handleDeleteFlashcard}
            onJumpToPage={scrollToPage}
            onClose={() => setRightPanelOpen(false)}
          />
        )}
      </div>

      {/* Text selection floating popover */}
      {selection && (
        <SelectionPopover
          x={selection.x}
          y={selection.y}
          selectedText={selection.text}
          onHighlight={applySelectionHighlight}
          onAddNote={() => {
            addNote({
              id: createId('note'),
              docId: doc.id,
              page: selection.page,
              x: Math.min(0.85, selection.rects[0].x + selection.rects[0].w),
              y: selection.rects[0].y,
              text: `"${selection.text.slice(0, 140)}"\n\n`,
              color: '#fef08a',
              tags: [],
              origin: 'user',
              createdAt: Date.now(),
            });
            setSelection(null);
            window.getSelection()?.removeAllRanges();
            pushToast('Sticky note added', 'success');
          }}
          onExplain={() => {
            sendLumiMessage(`Explain this passage clearly:\n"${selection.text}"`, {
              page: selection.page,
            });
            setSelection(null);
          }}
          onSummarize={() => {
            sendLumiMessage(`Summarize this excerpt in 3 concise bullet points:\n"${selection.text}"`, {
              page: selection.page,
            });
            setSelection(null);
          }}
          onTranslate={() => {
            handleTranslateSelection(selection.text, selection.page);
            setSelection(null);
          }}
          onDefine={() => {
            handleDefineSelection(selection.text);
            setSelection(null);
          }}
          onQuiz={() => {
            sendLumiMessage(`Create 2 quick quiz questions with answers based on:\n"${selection.text}"`, {
              page: selection.page,
            });
            setSelection(null);
          }}
          onMnemonic={() => {
            sendLumiMessage(`Create a memorable mnemonic to remember:\n"${selection.text}"`, {
              page: selection.page,
            });
            setSelection(null);
          }}
          onSpeak={() => {
            speakText(selection.text);
            setSelection(null);
          }}
          onClose={() => setSelection(null)}
        />
      )}

      {/* Modals */}
      {shareModalOpen && (
        <ShareModal
          doc={doc}
          highlights={highlights}
          notes={notes}
          chats={chats}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      {exportModalOpen && (
        <ExportModal
          doc={doc}
          pdf={pdf}
          highlights={highlights}
          strokes={strokes}
          notes={notes}
          stamps={stamps}
          notebookPages={notebookPages}
          chats={chats}
          onClose={() => setExportModalOpen(false)}
        />
      )}

      {lensModalOpen && (
        <LensTranslateModal
          pageNum={currentPage}
          pageText={textByPage[currentPage] || ''}
          onClose={() => setLensModalOpen(false)}
        />
      )}

      {autoExplainModalOpen && (
        <AutoExplainModal onClose={() => setAutoExplainModalOpen(false)} />
      )}
    </div>
  );
};
