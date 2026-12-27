import Dexie, { type Table } from 'dexie';
import type {
  AiDiagramRecord,
  ChatMessage,
  FlashcardRecord,
  HighlightAnnotation,
  ImageStampAnnotation,
  NotebookPageRecord,
  PdfDocumentRecord,
  StickyNoteAnnotation,
  StorageStats,
  StrokeAnnotation,
} from '../types/workspace';

class LuminaPdfDatabase extends Dexie {
  documents!: Table<PdfDocumentRecord, string>;
  highlights!: Table<HighlightAnnotation, string>;
  strokes!: Table<StrokeAnnotation, string>;
  notes!: Table<StickyNoteAnnotation, string>;
  stamps!: Table<ImageStampAnnotation, string>;
  diagrams!: Table<AiDiagramRecord, string>;
  notebookPages!: Table<NotebookPageRecord, string>;
  chats!: Table<ChatMessage, string>;
  flashcards!: Table<FlashcardRecord, string>;

  constructor() {
    super('LuminaPdfDB');
    this.version(1).stores({
      documents: 'id, title, lastOpenedAt, createdAt',
      highlights: 'id, docId, page, kind, createdAt',
      strokes: 'id, docId, page, surfaceId, kind, createdAt',
      notes: 'id, docId, page, origin, createdAt',
      stamps: 'id, docId, page, createdAt',
      notebookPages: 'id, docId, index, createdAt',
      chats: 'id, docId, createdAt',
      flashcards: 'id, docId, createdAt',
    });
    this.version(2).stores({
      documents: 'id, title, lastOpenedAt, createdAt',
      highlights: 'id, docId, page, kind, createdAt',
      strokes: 'id, docId, page, surfaceId, kind, createdAt',
      notes: 'id, docId, page, origin, createdAt',
      stamps: 'id, docId, page, createdAt',
      diagrams: 'id, docId, page, createdAt',
      notebookPages: 'id, docId, index, createdAt',
      chats: 'id, docId, createdAt',
      flashcards: 'id, docId, createdAt',
    });
  }
}

export const db = new LuminaPdfDatabase();

export async function getAllDocuments(): Promise<PdfDocumentRecord[]> {
  return db.documents.orderBy('lastOpenedAt').reverse().toArray();
}

export async function getDocumentById(id: string): Promise<PdfDocumentRecord | undefined> {
  return db.documents.get(id);
}

export async function saveDocument(doc: PdfDocumentRecord): Promise<void> {
  await db.documents.put(doc);
}

export async function updateDocumentMeta(
  id: string,
  patch: Partial<Omit<PdfDocumentRecord, 'id'>>
): Promise<void> {
  await db.documents.update(id, patch);
}

export async function deleteDocumentCascade(docId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.documents,
      db.highlights,
      db.strokes,
      db.notes,
      db.stamps,
      db.diagrams,
      db.notebookPages,
      db.chats,
      db.flashcards,
    ],
    async () => {
      await db.documents.delete(docId);
      await db.highlights.where('docId').equals(docId).delete();
      await db.strokes.where('docId').equals(docId).delete();
      await db.notes.where('docId').equals(docId).delete();
      await db.stamps.where('docId').equals(docId).delete();
      await db.diagrams.where('docId').equals(docId).delete();
      await db.notebookPages.where('docId').equals(docId).delete();
      await db.chats.where('docId').equals(docId).delete();
      await db.flashcards.where('docId').equals(docId).delete();
    }
  );
}

export async function loadDocumentAnnotations(docId: string) {
  const [highlights, strokes, notes, stamps, diagrams, notebookPages, chats, flashcards] =
    await Promise.all([
      db.highlights.where('docId').equals(docId).sortBy('createdAt'),
      db.strokes.where('docId').equals(docId).sortBy('createdAt'),
      db.notes.where('docId').equals(docId).sortBy('createdAt'),
      db.stamps.where('docId').equals(docId).sortBy('createdAt'),
      db.diagrams.where('docId').equals(docId).sortBy('createdAt'),
      db.notebookPages.where('docId').equals(docId).sortBy('index'),
      db.chats.where('docId').equals(docId).sortBy('createdAt'),
      db.flashcards.where('docId').equals(docId).sortBy('createdAt'),
    ]);
  return { highlights, strokes, notes, stamps, diagrams, notebookPages, chats, flashcards };
}

export async function replaceDocumentAnnotations(
  docId: string,
  data: {
    highlights: HighlightAnnotation[];
    strokes: StrokeAnnotation[];
    notes: StickyNoteAnnotation[];
    stamps: ImageStampAnnotation[];
  }
): Promise<void> {
  await db.transaction('rw', [db.highlights, db.strokes, db.notes, db.stamps], async () => {
    await db.highlights.where('docId').equals(docId).delete();
    await db.strokes.where('docId').equals(docId).delete();
    await db.notes.where('docId').equals(docId).delete();
    await db.stamps.where('docId').equals(docId).delete();
    if (data.highlights.length) await db.highlights.bulkPut(data.highlights);
    if (data.strokes.length) await db.strokes.bulkPut(data.strokes);
    if (data.notes.length) await db.notes.bulkPut(data.notes);
    if (data.stamps.length) await db.stamps.bulkPut(data.stamps);
  });
}

export async function getStorageStats(): Promise<StorageStats> {
  const [
    docs,
    highlightsCount,
    strokesCount,
    notesCount,
    stampsCount,
    diagramsCount,
    notebookPagesCount,
    chatsCount,
    flashcardsCount,
  ] = await Promise.all([
    db.documents.toArray(),
    db.highlights.count(),
    db.strokes.count(),
    db.notes.count(),
    db.stamps.count(),
    db.diagrams.count(),
    db.notebookPages.count(),
    db.chats.count(),
    db.flashcards.count(),
  ]);
  const pdfBytes = docs.reduce((sum, d) => sum + (d.fileSize || d.pdfBytes?.byteLength || 0), 0);
  return {
    docCount: docs.length,
    pdfBytes,
    highlightsCount,
    strokesCount,
    notesCount,
    stampsCount,
    diagramsCount,
    notebookPagesCount,
    chatsCount,
    flashcardsCount,
  };
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.documents,
      db.highlights,
      db.strokes,
      db.notes,
      db.stamps,
      db.diagrams,
      db.notebookPages,
      db.chats,
      db.flashcards,
    ],
    async () => {
      await Promise.all([
        db.documents.clear(),
        db.highlights.clear(),
        db.strokes.clear(),
        db.notes.clear(),
        db.stamps.clear(),
        db.diagrams.clear(),
        db.notebookPages.clear(),
        db.chats.clear(),
        db.flashcards.clear(),
      ]);
    }
  );
}
