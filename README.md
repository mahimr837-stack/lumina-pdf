# Lumina PDF

A **100% free, open-source, local-first AI PDF workspace** for students, researchers, and self-learners (an independent open-source alternative to Protiva, NotebookLM, and Adobe Reader — bring your own API key).

No accounts. No subscriptions. No backend server required. Every PDF, highlight, drawing, note, flashcard, and diagram stays privately on your device inside IndexedDB.

> *Lumina PDF is an independent open-source project and is not affiliated with, endorsed by, or officially connected to Protiva or any other commercial product.*

## Live Links
- **Web App (Cloudflare Pages):** https://lumina-pdf-bnb.pages.dev
- **Web App (GitHub Pages Mirror):** https://mahimr837-stack.github.io/lumina-pdf/
- **Android APK:** Download the latest `lumina-pdf-android.apk` from the [Releases](https://github.com/mahimr837-stack/lumina-pdf/releases) page (or build via the `Build Android APK` GitHub Action).
- **Install as App (PWA):** Open the web app on Android, iPhone, or Desktop and tap **Install / Add to Home Screen** for a full-screen offline experience.

## Features
- **Local-First PDF Reader:** PDF.js canvas + selectable text layer, cross-page search (`Ctrl+F`), thumbnails / outline / bookmarks drawer, single-page or continuous scroll, Dark PDF invert mode, page rotation (`Q`/`E` or `[`/`]`), and blank note paper insertion (`white`, `ruled`, `grid`, `engineering`).
- **Full Annotation Suite:** Select & move strokes, Pen, Highlighter, Region Highlight (for scanned PDFs), Underline, Strikethrough, Rectangle, Ellipse, Arrow, Sticky Notes with `#tags`, Image Stamps (drag & corner-resize), Eraser, Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), custom colors, opacity slider, and saved ink presets.
- **4 Export Formats (+ Round-Trip Import):** Flattened PDF (`pdf-lib`), `.lpdf` bundle (PDF + annotations + notebook), Markdown Digest, and high-DPI PNG ZIP + JSON sidecar — plus shareable Read-Only HTML snapshots.
- **Lumi AI Study Assistant (BYOK):** Bring your own API key (Gemini, OpenAI, OpenRouter, or local Ollama) — or use built-in offline fallbacks with zero API key! Supports Markdown + KaTeX math, page/full-PDF context, clickable page citations, pin-to-page notes, Vision Screenshot Explain, Lens Translator, Dictionary, Whole-PDF Summary, and custom AI Memory.
- **Active Recall & Visuals:** Flashcards, interactive Quizzes, **Timed Mock Exams**, Mnemonics, clickable SVG Knowledge Graph, **AI Diagrams** (Mermaid flowcharts/mindmaps/sequence/timeline that can be stamped directly onto PDFs), Focus Timer (`25 / 45 / 90m`), and Drawable Notebook.
- **OCR & Writing Tools:** Built-in English + Bangla OCR (`tesseract.js`) for scanned PDFs and photos, plus a dual-pass EN/BN Humanizer.
- **Serverless Study Rooms:** Share a 6-character code and QR invite to sync pages, live cursors, highlights, and chat across tabs (`BroadcastChannel`) and across devices peer-to-peer via WebRTC (`PeerJS`).

## How Students Get a Free AI Key (30 Seconds)
1. Open [Google AI Studio](https://aistudio.google.com/apikey) and sign in with Google.
2. Click **Create API Key** and copy it.
3. In **Lumina PDF → Settings → Your API Key**, select **Google Gemini**, paste your key, and click **Test Key**.

> Your key is stored only in your browser's `localStorage` and sent directly from your device to your chosen AI provider.

## Local Development
```bash
npm install
npm run dev
```

Build for production:
```bash
npm run build
```

## Host Your Own Copy for Free (No Domain Needed)
Anyone who forks this repository can host their own free copy:
- **GitHub Pages:** Already configured in `.github/workflows/deploy-pages.yml` (`https://<username>.github.io/<repo>/`).
- **Cloudflare Pages:** Connect your GitHub fork in Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**, set build command `npm run build` and output directory `dist`, then deploy for free on `*.pages.dev` with unlimited bandwidth.

## License
[MIT](LICENSE)
