import React, { useEffect, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Palette,
  Plus,
  Settings,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { clearAllData, getStorageStats } from '../../db/database';
import { testAiConnection } from '../../services/aiService';
import {
  ALL_TOOLBAR_TOOLS,
  TOOLBAR_PRESETS,
  type AiProvider,
  type StorageStats,
  type ThemeMode,
  type ToolbarPresetId,
} from '../../types/workspace';
import { formatBytes } from '../../utils/id';

export const SettingsView: React.FC = () => {
  const {
    theme,
    setTheme,
    aiSettings,
    updateAiSettings,
    memoryFacts,
    addMemoryFact,
    deleteMemoryFact,
    toolbarPreset,
    enabledTools,
    applyToolbarPreset,
    toggleToolbarTool,
    pushToast,
    setView,
  } = useWorkspaceStore();
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const loadStats = () => getStorageStats().then(setStats);
  useEffect(() => {
    loadStats();
  }, []);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const reply = await testAiConnection(aiSettings);
      setTestResult(`Connected: ${reply}`);
      pushToast('AI provider connected!', 'success');
    } catch (err) {
      setTestResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
      pushToast('Connection test failed', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Delete all locally stored PDFs, annotations, and chats?')) return;
    await clearAllData();
    loadStats();
    pushToast('Cleared local IndexedDB storage.', 'info');
    setView('home');
  };

  const providerDefaults: Record<AiProvider, string> = {
    gemini: 'gemini-2.5-flash',
    openai: 'gpt-4o-mini',
    openrouter: 'openai/gpt-4o-mini',
    ollama: 'llama3.2',
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Settings className="w-6 h-6" style={{ color: 'var(--accent)' }} />
            Settings
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
            Open-source &amp; self-funded — no accounts or hosted AI services. Bring your own API key and keep everything in your browser.
          </p>
        </div>

        {/* Simple BYOK API Key */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleTest();
          }}
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold flex items-center gap-2 text-base">
              <KeyRound className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              Your API Key
            </h2>
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
              style={{
                backgroundColor:
                  aiSettings.provider === 'ollama' || aiSettings.apiKey.trim()
                    ? 'rgba(15, 118, 110, 0.14)'
                    : 'var(--bg-muted)',
                color:
                  aiSettings.provider === 'ollama' || aiSettings.apiKey.trim()
                    ? 'var(--success)'
                    : 'var(--fg-muted)',
              }}
            >
              {aiSettings.provider === 'ollama'
                ? 'Local Ollama'
                : aiSettings.apiKey.trim()
                ? 'Saved locally'
                : 'No key — offline mode'}
            </span>
          </div>

          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            Stored only in your browser&apos;s <code className="px-1 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-muted)' }}>localStorage</code> and sent straight from your device to your chosen provider. Leave empty to use built-in offline tools. Need a free key?{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="underline font-medium" style={{ color: 'var(--accent)' }}>
              Google AI Studio
            </a>
            {' · '}
            <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="underline font-medium" style={{ color: 'var(--accent)' }}>
              OpenRouter
            </a>
            {' · '}
            <a href="https://ollama.com" target="_blank" rel="noreferrer" className="underline font-medium" style={{ color: 'var(--accent)' }}>
              Ollama (local)
            </a>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-medium" style={{ color: 'var(--fg-muted)' }}>Provider</span>
              <select
                value={aiSettings.provider}
                onChange={(e) => {
                  const provider = e.target.value as AiProvider;
                  updateAiSettings({ provider, model: providerDefaults[provider] });
                  setTestResult(null);
                }}
                className="w-full h-10 px-3 rounded-xl border text-sm outline-none"
                style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Ollama (Local)</option>
              </select>
            </label>

            {aiSettings.provider !== 'ollama' ? (
              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="font-medium" style={{ color: 'var(--fg-muted)' }}>API Key</span>
                <div className="relative flex items-center">
                  <input
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="Paste your API key here..."
                    value={aiSettings.apiKey}
                    onChange={(e) => {
                      updateAiSettings({ apiKey: e.target.value.trim() });
                      setTestResult(null);
                    }}
                    className="w-full h-10 pl-3 pr-10 rounded-xl border text-sm outline-none font-mono"
                    style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 p-1 rounded cursor-pointer opacity-70 hover:opacity-100"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            ) : (
              <div className="sm:col-span-2 flex items-end">
                <div
                  className="w-full h-10 px-3 rounded-xl border text-xs flex items-center"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                >
                  No API key needed — connects to Ollama on your computer.
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={testing || (aiSettings.provider !== 'ollama' && !aiSettings.apiKey.trim())}
              className="px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Test Key
            </button>

            {aiSettings.provider !== 'ollama' && aiSettings.apiKey && (
              <button
                type="button"
                onClick={() => {
                  updateAiSettings({ apiKey: '' });
                  setTestResult(null);
                  pushToast('API key removed from this browser.', 'info');
                }}
                className="px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Key
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="ml-auto px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
              style={{ color: 'var(--fg-muted)' }}
            >
              Advanced
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {testResult && (
            <div
              className="text-xs px-3 py-2 rounded-lg border"
              style={{
                borderColor: testResult.startsWith('Error') ? 'var(--danger)' : 'var(--success)',
                color: testResult.startsWith('Error') ? 'var(--danger)' : 'var(--success)',
                backgroundColor: 'var(--bg)',
              }}
            >
              {testResult}
            </div>
          )}

          {showAdvanced && (
            <div className="pt-3 border-t grid grid-cols-1 sm:grid-cols-2 gap-3" style={{ borderColor: 'var(--border)' }}>
              <label className="space-y-1 text-xs">
                <span className="font-medium" style={{ color: 'var(--fg-muted)' }}>Model</span>
                <input
                  type="text"
                  value={aiSettings.model}
                  onChange={(e) => updateAiSettings({ model: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border text-sm outline-none"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                />
              </label>

              {aiSettings.provider !== 'gemini' && (
                <label className="space-y-1 text-xs">
                  <span className="font-medium" style={{ color: 'var(--fg-muted)' }}>Base URL (optional)</span>
                  <input
                    type="text"
                    placeholder={
                      aiSettings.provider === 'ollama'
                        ? 'http://127.0.0.1:11434/v1'
                        : aiSettings.provider === 'openrouter'
                        ? 'https://openrouter.ai/api/v1'
                        : 'https://api.openai.com/v1'
                    }
                    value={aiSettings.baseUrl}
                    onChange={(e) => updateAiSettings({ baseUrl: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg border text-sm outline-none"
                    style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                  />
                </label>
              )}
            </div>
          )}
        </form>

        {/* Theme */}
        <section
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <h2 className="font-semibold flex items-center gap-2 text-sm">
            <Palette className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            Appearance
          </h2>
          <div className="grid grid-cols-3 gap-2.5">
            {(['light', 'dark', 'sepia'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className="py-3 rounded-xl border text-sm font-medium capitalize cursor-pointer"
                style={{
                  borderColor: theme === mode ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: theme === mode ? 'var(--accent-soft)' : 'var(--bg)',
                  color: theme === mode ? 'var(--accent)' : 'var(--fg)',
                }}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        {/* AI Memory & Study Profile */}
        <section
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <h2 className="font-semibold flex items-center gap-2 text-sm">
            <Brain className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            Lumi Memory & Study Profile
          </h2>
          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            Add preferences or background facts (e.g., &ldquo;I am preparing for medical admission exams&rdquo; or &ldquo;Give examples in Bangla&rdquo;). Lumi includes these automatically in every reply.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Add a memory fact for Lumi..."
              value={memoryDraft}
              onChange={(e) => setMemoryDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && memoryDraft.trim()) {
                  addMemoryFact(memoryDraft);
                  setMemoryDraft('');
                }
              }}
              className="flex-1 h-9 px-3 rounded-lg border text-xs outline-none"
              style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
            />
            <button
              type="button"
              onClick={() => {
                if (memoryDraft.trim()) {
                  addMemoryFact(memoryDraft);
                  setMemoryDraft('');
                }
              }}
              className="h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {memoryFacts.length > 0 && (
            <div className="space-y-1.5">
              {memoryFacts.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                >
                  <span>{m.text}</span>
                  <button
                    type="button"
                    onClick={() => deleteMemoryFact(m.id)}
                    className="p-0.5 cursor-pointer opacity-70 hover:opacity-100"
                    style={{ color: 'var(--danger)' }}
                    aria-label="Delete memory fact"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Reader Toolbar Presets & Customizer */}
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <h2 className="font-semibold flex items-center gap-2 text-sm">
            <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            Reader Toolbar Presets
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(Object.keys(TOOLBAR_PRESETS) as ToolbarPresetId[]).map((id) => {
              const preset = TOOLBAR_PRESETS[id];
              const active = toolbarPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyToolbarPreset(id)}
                  className="text-left p-3 rounded-xl border cursor-pointer transition"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg)',
                  }}
                >
                  <div className="text-xs font-semibold">{preset.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                    {preset.blurb}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              Toggle individual tools
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_TOOLBAR_TOOLS.map((t) => {
                const on = enabledTools.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleToolbarTool(t.id)}
                    className="px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer"
                    style={{
                      borderColor: on ? 'var(--accent)' : 'var(--border)',
                      backgroundColor: on ? 'var(--accent-soft)' : 'transparent',
                      color: on ? 'var(--accent)' : 'var(--fg-muted)',
                    }}
                  >
                    {on ? '✓ ' : ''}{t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Storage */}
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <h2 className="font-semibold flex items-center gap-2 text-sm">
            <HardDrive className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            Offline Storage (IndexedDB)
          </h2>
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {[
                ['PDFs', stats.docCount],
                ['Total Size', formatBytes(stats.pdfBytes)],
                ['Highlights', stats.highlightsCount],
                ['Strokes', stats.strokesCount],
                ['Notes', stats.notesCount],
                ['Stamps', stats.stampsCount],
                ['Diagrams', stats.diagramsCount],
                ['Flashcards', stats.flashcardsCount],
                ['Chats', stats.chatsCount],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-xl border p-2.5" style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}>
                  <div className="text-base font-bold">{val}</div>
                  <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{label}</div>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={handleClear}
            className="px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Local Data
          </button>
        </section>
      </div>
    </div>
  );
};
