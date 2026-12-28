import type {
  AiSettings,
  DiagramType,
  FlashcardRecord,
  GraphEdge,
  GraphNode,
  KnowledgeGraphData,
  MnemonicItem,
  QuizQuestion,
} from '../types/workspace';
import { createId } from '../utils/id';

export interface AiResult<T> {
  data: T;
  isLocalFallback: boolean;
  providerLabel: string;
}

function formatFallbackProviderLabel(err: unknown, defaultLabel: string): string {
  if (err instanceof Error && err.message && err.message !== 'NO_API_KEY') {
    const clean = err.message.replace(/\s+/g, ' ').trim().slice(0, 60);
    return `Local fallback (API error: ${clean})`;
  }
  return defaultLabel;
}

function formatApiErrorNotice(err: unknown): string {
  if (err instanceof Error && err.message && err.message !== 'NO_API_KEY') {
    const clean = err.message.replace(/\s+/g, ' ').trim().slice(0, 140);
    return `\n\n> **Live AI request failed:** \`${clean}\` — showing local fallback instead.`;
  }
  return '';
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'into', 'have',
  'will', 'more', 'when', 'what', 'which', 'their', 'about', 'there', 'would',
  'could', 'should', 'these', 'those', 'being', 'been', 'were', 'also', 'than',
  'then', 'they', 'them', 'only', 'such', 'some', 'other', 'each', 'many', 'most',
  'over', 'under', 'after', 'before', 'between', 'through', 'during', 'using',
  'used', 'make', 'made', 'does', 'done', 'like', 'very', 'just', 'because',
  'where', 'while', 'both', 'here', 'even', 'well', 'back', 'still', 'must',
  'same', 'much', 'take', 'page', 'section', 'chapter', 'figure', 'table',
]);

async function callConfiguredLlm(
  settings: AiSettings,
  prompt: string,
  systemPrompt: string,
  imageDataUrl?: string
): Promise<string> {
  if (!settings.apiKey && settings.provider !== 'ollama') {
    throw new Error('NO_API_KEY');
  }

  if (settings.provider === 'gemini') {
    const model = settings.model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.apiKey)}`;

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (imageDataUrl) {
      const [meta, data] = imageDataUrl.split(',');
      const mimeType = meta.match(/data:(.*?);/)?.[1] || 'image/png';
      parts.push({ inline_data: { mime_type: mimeType, data } });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.45 },
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Gemini error ${res.status}: ${text.slice(0, 200)}`);
    }
    const json = await res.json();
    const out = json?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || '')
      .join('');
    if (!out) throw new Error('Empty Gemini response');
    return out.trim();
  }

  // OpenAI-compatible (OpenAI, OpenRouter, Ollama)
  const baseUrl =
    settings.baseUrl?.trim() ||
    (settings.provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1'
      : settings.provider === 'ollama'
      ? 'http://127.0.0.1:11434/v1'
      : 'https://api.openai.com/v1');

  const model =
    settings.model ||
    (settings.provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');

  const userContent: unknown = imageDataUrl
    ? [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ]
    : prompt;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      temperature: 0.45,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LLM error ${res.status}: ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  const out = json?.choices?.[0]?.message?.content;
  if (!out) throw new Error('Empty LLM response');
  return String(out).trim();
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 280);
}

function extractTopTerms(text: string, limit = 12): Array<{ word: string; count: number }> {
  const counts = new Map<string, number>();
  const words = text.match(/\b[A-Za-z][A-Za-z-]{3,24}\b/g) || [];
  for (const w of words) {
    const lw = w.toLowerCase();
    if (STOPWORDS.has(lw)) continue;
    counts.set(lw, (counts.get(lw) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

function localExtractiveSummary(text: string, maxSentences = 5): string {
  const sentences = splitSentences(text);
  if (sentences.length === 0) {
    return text.trim()
      ? text.trim().slice(0, 400)
      : 'No selectable text was found on this page. Try running **Extract text (OCR)** on scanned pages.';
  }
  const topTerms = new Set(extractTopTerms(text, 18).map((t) => t.word));
  const scored = sentences.map((s, idx) => {
    const words = (s.toLowerCase().match(/\b[a-z]{4,}\b/g) || []);
    const score = words.reduce((acc, w) => acc + (topTerms.has(w) ? 1 : 0), 0) / Math.sqrt(Math.max(1, words.length));
    return { s, idx, score };
  });
  const picked = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.idx - b.idx);

  return [
    '### Key Takeaways *(Local extractive mode)*',
    '',
    ...picked.map((p) => `- ${p.s}`),
    '',
    '> Add an API key in **Settings** (Gemini, OpenAI, OpenRouter, or local Ollama) for deep AI explanations.',
  ].join('\n');
}

function extractCitationsFromText(text: string): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(/\b(?:p\.|page\s*)(\d{1,4})\b/gi)) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 9999) found.add(num);
  }
  return [...found].sort((a, b) => a - b).slice(0, 8);
}

export async function testAiConnection(settings: AiSettings): Promise<string> {
  return callConfiguredLlm(
    settings,
    'Reply with exactly: "Lumina PDF connection verified."',
    'You are a concise health check assistant.'
  );
}

export async function askLumi(
  settings: AiSettings,
  question: string,
  contextText: string,
  pageRef?: number,
  imageDataUrl?: string,
  memoryFacts?: string[]
): Promise<AiResult<{ text: string; citations: number[] }>> {
  const styleInstructions: Record<AiSettings['explainStyle'], string> = {
    concise: 'Be brief and direct with bullet points.',
    detailed: 'Give a thorough, structured explanation with examples.',
    beginner: 'Explain simply as if teaching a curious beginner, avoiding jargon.',
    exam: 'Focus on exam-ready definitions, key formulas, and likely test questions.',
  };

  const memoryBlock =
    memoryFacts && memoryFacts.length
      ? `\n\nLearner profile & memory:\n${memoryFacts.map((m) => `- ${m}`).join('\n')}`
      : '';

  const systemPrompt = `You are Lumi, an AI study tutor inside Lumina PDF. ${
    styleInstructions[settings.explainStyle]
  } Respond in ${settings.targetLanguage || 'English'}. Use Markdown and LaTeX ($...$ or $$...$$) where helpful. When referencing document pages, cite them as [p.N].${memoryBlock}`;

  const prompt = [
    pageRef ? `Current page: ${pageRef}` : '',
    contextText ? `Document context:\n"""\n${contextText.slice(0, 14000)}\n"""` : '',
    `User question: ${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const text = await callConfiguredLlm(settings, prompt, systemPrompt, imageDataUrl);
    return {
      data: { text, citations: extractCitationsFromText(text) },
      isLocalFallback: false,
      providerLabel: `${settings.provider} (${settings.model})`,
    };
  } catch (err) {
    const apiNotice = formatApiErrorNotice(err);
    if (imageDataUrl) {
      return {
        data: {
          text: `### Vision Screenshot Captured\n\nI captured your selected region on **page ${
            pageRef ?? '?'
          }**, ready for vision analysis.\n\n> Connect a vision-capable API key (**Gemini 2.5 Flash** or **GPT-4o-mini**) in **Settings** to analyze diagrams, charts, and equations automatically.${apiNotice}`,
          citations: pageRef ? [pageRef] : [],
        },
        isLocalFallback: true,
        providerLabel: formatFallbackProviderLabel(err, 'Local preview'),
      };
    }

    const keywords = extractTopTerms(question, 5).map((t) => t.word);
    const sentences = splitSentences(contextText);
    const relevant = sentences
      .filter((s) => keywords.some((k) => s.toLowerCase().includes(k)))
      .slice(0, 4);

    const body =
      relevant.length > 0
        ? [
            `### Relevant Excerpts *(Local search${pageRef ? ` · p.${pageRef}` : ''})*`,
            '',
            ...relevant.map((r) => `> ${r}`),
            '',
            `**Key terms detected:** ${extractTopTerms(contextText, 6)
              .map((t) => `\`${t.word}\``)
              .join(', ')}`,
            '',
            '_Tip: Add a free Gemini API key or connect Ollama in **Settings** for full conversational AI answers._',
          ].join('\n') + apiNotice
        : localExtractiveSummary(contextText, 4) + apiNotice;

    return {
      data: { text: body, citations: pageRef ? [pageRef] : [] },
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local mode'),
    };
  }
}

export async function summarizeDocument(
  settings: AiSettings,
  textByPage: Record<number, string>,
  title: string
): Promise<AiResult<string>> {
  const combined = Object.entries(textByPage)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([p, t]) => `[Page ${p}]\n${t.trim()}`)
    .filter((block) => block.length > 10)
    .join('\n\n');

  try {
    const out = await callConfiguredLlm(
      settings,
      `Summarize the document "${title}" with:\n1. Executive Summary\n2. Section/Topic Breakdown (with [p.N] citations)\n3. Key Terms & Definitions\n\nContent:\n${combined.slice(
        0,
        18000
      )}`,
      `You are an expert academic summarizer. Respond in ${settings.targetLanguage || 'English'}.`
    );
    return { data: out, isLocalFallback: false, providerLabel: settings.provider };
  } catch (err) {
    const top = extractTopTerms(combined, 10)
      .map((t) => `\`${t.word}\` (${t.count})`)
      .join(', ');
    return {
      data: `${localExtractiveSummary(combined, 6)}\n\n**Top recurring concepts:** ${top || 'N/A'}${formatApiErrorNotice(err)}`,
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local extractive'),
    };
  }
}

export async function translateText(
  settings: AiSettings,
  text: string,
  targetLanguage: string
): Promise<AiResult<string>> {
  try {
    const out = await callConfiguredLlm(
      settings,
      `Translate the following academic text accurately into ${targetLanguage}. Preserve formulas, citations, and formatting.\n\n"""\n${text.slice(
        0,
        6000
      )}\n"""`,
      'You are a precise multilingual academic translator.'
    );
    return { data: out, isLocalFallback: false, providerLabel: settings.provider };
  } catch (err) {
    return {
      data: `**Translation target:** ${targetLanguage}\n\n> Add an API key in **Settings** (Gemini / OpenAI / OpenRouter / Ollama) to translate full pages live into Bangla, English, Spanish, Arabic, and more.\n\n**Original excerpt (${text.length} chars):**\n\n${text.slice(
        0,
        900
      )}${formatApiErrorNotice(err)}`,
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local preview'),
    };
  }
}

export async function lookupDictionary(
  settings: AiSettings,
  word: string
): Promise<AiResult<string>> {
  const cleanWord = word.trim().split(/\s+/)[0].replace(/[^A-Za-z'-]/g, '');
  if (cleanWord) {
    try {
      const res = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`
      );
      if (res.ok) {
        const data = await res.json();
        const entry = data?.[0];
        if (entry?.meanings?.length) {
          const lines: string[] = [];
          lines.push(
            `### ${entry.word}${entry.phonetic ? ` \`${entry.phonetic}\`` : ''}`
          );
          for (const meaning of entry.meanings.slice(0, 3)) {
            lines.push(`\n**${meaning.partOfSpeech}**`);
            for (const def of meaning.definitions.slice(0, 2)) {
              lines.push(`- ${def.definition}`);
              if (def.example) lines.push(`  _Example: "${def.example}"_`);
            }
          }
          return {
            data: lines.join('\n'),
            isLocalFallback: false,
            providerLabel: 'Free Dictionary API',
          };
        }
      }
    } catch {
      // Fallback to AI below
    }
  }
  try {
    const aiDef = await callConfiguredLlm(
      settings,
      `Define "${word}" clearly with part of speech, simple meaning, and an example sentence.`,
      `You are a concise, accurate academic dictionary assistant. Respond in ${settings.targetLanguage || 'English'} using clean Markdown.`
    );
    return {
      data: aiDef,
      isLocalFallback: false,
      providerLabel: `${settings.provider} (${settings.model})`,
    };
  } catch (err) {
    const term = word.trim() || cleanWord || 'the selected term';
    return {
      data: [
        `### Dictionary Lookup: "${term}"`,
        '',
        `Could not retrieve a live definition for **${term}** right now (offline or not found in the free dictionary index).`,
        '',
        '> Connect an internet connection for automatic English definitions, or add an API key in **Settings** (Gemini, OpenAI, OpenRouter, or local Ollama) for AI-powered contextual definitions and multi-word phrase lookups.' +
          formatApiErrorNotice(err),
      ].join('\n'),
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local dictionary'),
    };
  }
}

export async function generateFlashcards(
  settings: AiSettings,
  docId: string,
  textByPage: Record<number, string>,
  count = 6
): Promise<AiResult<FlashcardRecord[]>> {
  const combined = Object.entries(textByPage)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([p, t]) => `[Page ${p}] ${t.trim()}`)
    .join('\n\n');

  try {
    const raw = await callConfiguredLlm(
      settings,
      `Generate ${count} high-yield study flashcards from this document. Return STRICT JSON array only: [{"front":"question","back":"concise answer","page":1}].\n\nContent:\n${combined.slice(
        0,
        14000
      )}`,
      'Output valid JSON array only with no markdown fences.'
    );
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Array<{
      front: string;
      back: string;
      page?: number;
    }>;
    const cards: FlashcardRecord[] = parsed.slice(0, count).map((c) => ({
      id: createId('fc'),
      docId,
      front: String(c.front || ''),
      back: String(c.back || ''),
      page: Number(c.page) || 1,
      createdAt: Date.now(),
    }));
    return { data: cards, isLocalFallback: false, providerLabel: settings.provider };
  } catch (err) {
    const cards: FlashcardRecord[] = [];
    for (const [pageKey, text] of Object.entries(textByPage)) {
      const pageNum = Number(pageKey);
      const sentences = splitSentences(text);
      for (const s of sentences) {
        if (cards.length >= count) break;
        const terms = extractTopTerms(s, 1);
        if (!terms.length) continue;
        const term = terms[0].word;
        const regex = new RegExp(`\\b${term}\\b`, 'i');
        if (!regex.test(s)) continue;
        cards.push({
          id: createId('fc'),
          docId,
          front: `Fill in the blank (p.${pageNum}): ${s.replace(regex, '______')}`,
          back: `${term} — "${s}"`,
          page: pageNum,
          createdAt: Date.now(),
        });
      }
      if (cards.length >= count) break;
    }
    if (!cards.length) {
      cards.push({
        id: createId('fc'),
        docId,
        front: 'How do I unlock AI-generated flashcards?',
        back: 'Open Settings and add a Gemini, OpenAI, OpenRouter, or local Ollama configuration.',
        page: 1,
        createdAt: Date.now(),
      });
    }
    return {
      data: cards,
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local cloze generator'),
    };
  }
}

export async function generateQuiz(
  settings: AiSettings,
  textByPage: Record<number, string>,
  count = 5
): Promise<AiResult<QuizQuestion[]>> {
  const combined = Object.entries(textByPage)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([p, t]) => `[Page ${p}] ${t.trim()}`)
    .join('\n\n');

  try {
    const raw = await callConfiguredLlm(
      settings,
      `Generate ${count} multiple-choice quiz questions from this document. Return STRICT JSON array only: [{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"...","page":1}].\n\nContent:\n${combined.slice(
        0,
        14000
      )}`,
      'Output valid JSON array only with no markdown fences.'
    );
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Array<Omit<QuizQuestion, 'id'>>;
    return {
      data: parsed.slice(0, count).map((q) => ({
        id: createId('quiz'),
        question: q.question,
        options: Array.isArray(q.options) ? q.options.slice(0, 4) : ['A', 'B', 'C', 'D'],
        correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
        explanation: q.explanation || '',
        page: Number(q.page) || 1,
      })),
      isLocalFallback: false,
      providerLabel: settings.provider,
    };
  } catch (err) {
    const allTerms = extractTopTerms(combined, 20).map((t) => t.word);
    const questions: QuizQuestion[] = [];
    for (const [pageKey, text] of Object.entries(textByPage)) {
      const pageNum = Number(pageKey);
      for (const s of splitSentences(text)) {
        if (questions.length >= count) break;
        const hit = extractTopTerms(s, 1)[0]?.word;
        if (!hit || allTerms.length < 4) continue;
        const distractors = allTerms.filter((t) => t !== hit).slice(0, 3);
        const options = [hit, ...distractors];
        const correctIdx = questions.length % options.length;
        // rotate deterministically so correct answer isn't always A
        const rotated = options.map((_, i) => options[(i - correctIdx + options.length) % options.length]);
        questions.push({
          id: createId('quiz'),
          question: `Which term best completes this statement from page ${pageNum}?\n"${s.replace(
            new RegExp(`\\b${hit}\\b`, 'i'),
            '______'
          )}"`,
          options: rotated,
          correctIndex: rotated.indexOf(hit),
          explanation: `Original sentence (p.${pageNum}): "${s}"`,
          page: pageNum,
        });
      }
      if (questions.length >= count) break;
    }
    return {
      data: questions,
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local quiz builder'),
    };
  }
}

export async function generateMnemonics(
  settings: AiSettings,
  text: string,
  style: string,
  page?: number
): Promise<AiResult<MnemonicItem[]>> {
  try {
    const raw = await callConfiguredLlm(
      settings,
      `Create 4 memorable ${style} mnemonics from this text. Return STRICT JSON array only: [{"concept":"...","hook":"...","explanation":"...","style":"${style}","page":${
        page || 1
      }}].\n\nText:\n${text.slice(0, 6000)}`,
      'Output valid JSON array only.'
    );
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Array<Omit<MnemonicItem, 'id'>>;
    return {
      data: parsed.map((m) => ({ ...m, id: createId('mn'), style, page: m.page || page })),
      isLocalFallback: false,
      providerLabel: settings.provider,
    };
  } catch (err) {
    const terms = extractTopTerms(text, 8);
    const items: MnemonicItem[] = [];
    if (terms.length >= 3) {
      const group = terms.slice(0, 4);
      const acronym = group.map((t) => t.word[0].toUpperCase()).join('');
      items.push({
        id: createId('mn'),
        concept: 'Core Keywords Acronym',
        hook: `${acronym} — ${group.map((t) => t.word.toUpperCase()).join(' · ')}`,
        explanation: `Remember the first letters "${acronym}" to recall the most frequent terms on ${
          page ? `page ${page}` : 'this document'
        }.`,
        style,
        page,
      });
    }
    if (terms.length >= 6) {
      const group = terms.slice(4, 8);
      const acronym = group.map((t) => t.word[0].toUpperCase()).join('');
      items.push({
        id: createId('mn'),
        concept: 'Supporting Concepts Acronym',
        hook: `${acronym} — ${group.map((t) => t.word.toUpperCase()).join(' · ')}`,
        explanation: `Pair with the core terms above when reviewing for active recall.`,
        style,
        page,
      });
    }
    if (!items.length) {
      items.push({
        id: createId('mn'),
        concept: 'Add API Key for Creative Mnemonics',
        hook: 'Acronyms · Stories · Visual Hooks',
        explanation:
          'Configure an AI provider in Settings to craft custom rhymes, stories, and analogies.',
        style,
        page,
      });
    }
    return {
      data: items,
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local acronym builder'),
    };
  }
}

export async function extractKnowledgeGraph(
  settings: AiSettings,
  textByPage: Record<number, string>
): Promise<AiResult<KnowledgeGraphData>> {
  const entries = Object.entries(textByPage).sort((a, b) => Number(a[0]) - Number(b[0]));
  const combined = entries.map(([, t]) => t).join('\n');

  try {
    const raw = await callConfiguredLlm(
      settings,
      `Extract a concept knowledge graph of 10-14 key concepts and their relationships from this document. Return STRICT JSON only: {"nodes":[{"id":"n1","label":"Term","category":"concept","page":1,"weight":5}],"edges":[{"source":"n1","target":"n2","weight":2}]}.\n\nContent:\n${entries
        .map(([p, t]) => `[p.${p}] ${t}`)
        .join('\n')
        .slice(0, 14000)}`,
      'Output valid JSON object only.'
    );
    const match = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : raw) as {
      nodes: GraphNode[];
      edges: GraphEdge[];
    };
    return {
      data: {
        nodes: parsed.nodes.slice(0, 18),
        edges: parsed.edges.slice(0, 32),
        generatedAt: Date.now(),
      },
      isLocalFallback: false,
      providerLabel: settings.provider,
    };
  } catch (err) {
    const top = extractTopTerms(combined, 12);
    const nodes: GraphNode[] = top.map((t, i) => {
      // Find first page mentioning term
      let page = 1;
      for (const [p, txt] of entries) {
        if (txt.toLowerCase().includes(t.word)) {
          page = Number(p);
          break;
        }
      }
      return {
        id: `term_${i}`,
        label: t.word.charAt(0).toUpperCase() + t.word.slice(1),
        category: i < 4 ? 'concept' : 'term',
        page,
        weight: t.count,
      };
    });

    // Build co-occurrence edges by sentence
    const edges: GraphEdge[] = [];
    const sentences = splitSentences(combined);
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        let co = 0;
        for (const s of sentences) {
          const ls = s.toLowerCase();
          if (ls.includes(top[i].word) && ls.includes(top[j].word)) co++;
        }
        if (co > 0) {
          edges.push({ source: `term_${i}`, target: `term_${j}`, weight: co });
        }
      }
    }

    return {
      data: {
        nodes,
        edges: edges.sort((a, b) => b.weight - a.weight).slice(0, 24),
        generatedAt: Date.now(),
      },
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local co-occurrence graph'),
    };
  }
}

export async function generateDiagram(
  settings: AiSettings,
  text: string,
  diagramType: DiagramType,
  focusPrompt: string,
  page?: number
): Promise<AiResult<{ title: string; mermaidCode: string }>> {
  const cleanLabel = (s: string, max = 26) =>
    s
      .replace(/["'`()[\]{}<>:;|#]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max) || 'Concept';

  try {
    const raw = await callConfiguredLlm(
      settings,
      `Generate a concise, syntactically valid Mermaid ${diagramType} diagram visualizing the key ideas from this page${
        focusPrompt ? ` focusing on: ${focusPrompt}` : ''
      }. Output ONLY the raw Mermaid code block starting with "${
        diagramType === 'flowchart'
          ? 'flowchart TD'
          : diagramType === 'sequence'
          ? 'sequenceDiagram'
          : diagramType === 'timeline'
          ? 'timeline'
          : 'mindmap'
      }". Avoid quotes/brackets inside labels.\n\nContent:\n${text.slice(0, 6000)}`,
      'You output only valid Mermaid diagram syntax without markdown fences or explanation.'
    );
    const stripped = raw
      .replace(/^```(?:mermaid)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    if (!stripped) throw new Error('Empty mermaid');
    return {
      data: {
        title: focusPrompt || `${diagramType[0].toUpperCase() + diagramType.slice(1)} · p.${page ?? 1}`,
        mermaidCode: stripped,
      },
      isLocalFallback: false,
      providerLabel: settings.provider,
    };
  } catch (err) {
    const terms = extractTopTerms(text, 7).map((t) =>
      cleanLabel(t.word.charAt(0).toUpperCase() + t.word.slice(1), 18)
    );
    const core = cleanLabel(focusPrompt || terms[0] || `Page ${page ?? 1}`, 22);
    const rest = terms.slice(1, 6);
    while (rest.length < 3) rest.push(`Idea ${rest.length + 1}`);

    let code = '';
    if (diagramType === 'flowchart') {
      const nodes = rest.map((r, i) => `  N${i}["${r}"]`);
      const edges = rest.map((_, i) => (i === 0 ? `  ROOT --> N0` : `  N${i - 1} --> N${i}`));
      code = `flowchart TD\n  ROOT["${core}"]\n${nodes.join('\n')}\n${edges.join('\n')}\n  N${rest.length - 1} --> END["Review & Recall"]`;
    } else if (diagramType === 'mindmap') {
      code = `mindmap\n  root((${core}))\n${rest.map((r) => `    ${r}`).join('\n')}`;
    } else if (diagramType === 'sequence') {
      code = `sequenceDiagram\n  participant A as ${core}\n  participant B as ${rest[0]}\n  participant C as ${rest[1]}\n  A->>B: Introduces\n  B->>C: Connects to\n  C-->>A: Reinforces`;
    } else {
      code = `timeline\n  title ${core}\n${rest
        .map((r, i) => `  Step ${i + 1} : ${r}`)
        .join('\n')}`;
    }

    return {
      data: {
        title: focusPrompt || `${diagramType[0].toUpperCase() + diagramType.slice(1)} · p.${page ?? 1}`,
        mermaidCode: code,
      },
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local diagram builder'),
    };
  }
}

export async function humanizeText(
  settings: AiSettings,
  draft: string,
  language: 'English' | 'Bangla',
  tone: 'natural' | 'academic' | 'casual'
): Promise<
  AiResult<{ rewritten: string; critique: string; passCount: number }>
> {
  try {
    const pass1 = await callConfiguredLlm(
      settings,
      `Rewrite the following ${language} text to sound authentically human with natural rhythm, varied sentence lengths, and a ${tone} tone. Keep every fact intact.\n\n"""\n${draft}\n"""`,
      `You are an expert ${language} editor. Remove robotic phrasing, repetitive transitions, and stiff AI cadence.`
    );
    const pass2 = await callConfiguredLlm(
      settings,
      `Review this rewrite critically for any remaining AI-sounding phrases, awkward transitions, or uniform sentence lengths. Output STRICT JSON: {"critique":"1-2 sentence assessment","polished":"improved final version"}.\n\nRewrite:\n"""\n${pass1}\n"""`,
      `You are a second independent ${language} editor judging human-likeness. Output valid JSON only.`
    );
    try {
      const m = pass2.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(m ? m[0] : pass2) as {
        critique: string;
        polished: string;
      };
      return {
        data: {
          rewritten: parsed.polished || pass1,
          critique: parsed.critique || 'Verified by independent second-pass editor.',
          passCount: 2,
        },
        isLocalFallback: false,
        providerLabel: `${settings.provider} (dual-pass)`,
      };
    } catch {
      return {
        data: {
          rewritten: pass1,
          critique: 'Completed rewrite pass.',
          passCount: 1,
        },
        isLocalFallback: false,
        providerLabel: settings.provider,
      };
    }
  } catch (err) {
    // Local stylistic cleanup pass for offline preview
    const replacements: Array<[RegExp, string]> = [
      [/\bFurthermore,\s*/gi, 'Also, '],
      [/\bMoreover,\s*/gi, 'On top of that, '],
      [/\bIn conclusion,\s*/gi, 'To wrap up, '],
      [/\bIt is important to note that\s+/gi, 'Notably, '],
      [/\bdelve into\b/gi, 'explore'],
      [/\butilize\b/gi, 'use'],
      [/\bleverage\b/gi, 'use'],
      [/\bcommence\b/gi, 'start'],
      [/\bfacilitate\b/gi, 'help'],
    ];
    let out = draft;
    let changes = 0;
    for (const [re, rep] of replacements) {
      if (re.test(out)) {
        out = out.replace(re, rep);
        changes++;
      }
    }
    const apiErrSuffix =
      err instanceof Error && err.message && err.message !== 'NO_API_KEY'
        ? ` (API error: ${err.message.replace(/\s+/g, ' ').trim().slice(0, 100)})`
        : '';
    return {
      data: {
        rewritten: out,
        critique: `Local stylistic pass applied (${changes} stiff phrase${
          changes === 1 ? '' : 's'
        } softened). Connect an API key in Settings for full dual-model ${language} rewriting.${apiErrSuffix}`,
        passCount: 1,
      },
      isLocalFallback: true,
      providerLabel: formatFallbackProviderLabel(err, 'Local phrase polish'),
    };
  }
}
