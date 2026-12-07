import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  Monitor,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, GeminiModelId, ThemePreference } from '../types';
import { ANSWER_STYLE_OPTIONS } from '../data/answerStyles';

type SettingsTab = 'general' | 'personalization' | 'models' | 'data';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  hasServerKey: boolean;
  onSave: (next: AppSettings) => void;
  threadCount: number;
  noteCount: number;
  bookmarkCount: number;
  onExportChats: () => void;
  onClearChats: () => void;
  onResetNotes: () => void;
}

const MODEL_OPTIONS: { id: GeminiModelId; name: string; desc: string; badge?: string }[] = [
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    desc: 'Best balance of speed, reasoning, vision, and document synthesis.',
    badge: 'Recommended',
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash-Lite',
    desc: 'Fastest lightweight replies for quick study checks and high volume.',
  },
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    desc: 'Stable multimodal workhorse for general chat and slides.',
  },
];

const INSTRUCTION_PRESETS = [
  {
    label: 'Clear Tutor',
    text: 'Explain concepts step by step using intuitive examples before formulas, and end with a quick check-for-understanding question.',
  },
  {
    label: 'Concise & Direct',
    text: 'Keep responses crisp and direct. Lead with the answer, then list key supporting points without fluff.',
  },
  {
    label: 'Code Reviewer',
    text: 'When reviewing or writing code, prioritize correctness, edge cases, clean types, and brief explanations of trade-offs.',
  },
  {
    label: 'Socratic Coach',
    text: 'Guide me toward the solution with probing hints instead of giving away the full answer immediately unless I ask.',
  },
];

export function SettingsDialog({
  open,
  onClose,
  settings,
  hasServerKey,
  onSave,
  threadCount,
  noteCount,
  bookmarkCount,
  onExportChats,
  onClearChats,
  onResetNotes,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmResetNotes, setConfirmResetNotes] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemScheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setConfirmClear(false);
      setConfirmResetNotes(false);
      setKeyStatus(null);
    }
  }, [settings, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without <dialog closedby>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const isDialogContent =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isDialogContent) {
        onClose();
      }
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, [onClose]);

  const updateDraft = (patch: Partial<AppSettings>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onSave(next);
  };

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyStatus(null);
    try {
      const headers: Record<string, string> = {};
      if (draft.apiKey.trim()) {
        headers['x-gemini-api-key'] = draft.apiKey.trim();
      }
      const res = await fetch('/api/test-key', { method: 'POST', headers });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid API key');
      }
      setKeyStatus({ kind: 'ok', msg: 'Connection verified — ready to stream.' });
    } catch (err) {
      setKeyStatus({
        kind: 'err',
        msg: err instanceof Error ? err.message : 'Could not verify key.',
      });
    } finally {
      setTestingKey(false);
    }
  };

  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: 'General', icon: <SlidersHorizontal size={15} /> },
    { id: 'personalization', label: 'Personalization', icon: <Sparkles size={15} /> },
    { id: 'models', label: 'Models & API', icon: <Cpu size={15} /> },
    { id: 'data', label: 'Data controls', icon: <Database size={15} /> },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const order = tabs.map((t) => t.id);
    const idx = order.indexOf(activeTab);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = order.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = order[nextIdx];
      setActiveTab(nextTab);
      tabBtnRefs.current[nextTab]?.focus();
    }
  };

  const hasConfiguredKey = Boolean(draft.apiKey.trim()) || hasServerKey;

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog settings-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="settings-shell">
        <div className="dialog-header">
          <h1 id="settings-title" className="dialog-h1">
            Settings
          </h1>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={16} />
          </button>
        </div>

        <div className="settings-layout">
          <div
            className="settings-nav"
            role="tablist"
            aria-label="Settings categories"
            onKeyDown={handleTabKeyDown}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                ref={(el) => {
                  tabBtnRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                tabIndex={activeTab === tab.id ? 0 : -1}
                aria-selected={activeTab === tab.id}
                className={`settings-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="settings-content">
            {activeTab === 'general' ? (
              <div role="tabpanel" aria-labelledby="tab-general" className="settings-panel">
                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Theme</span>
                    <span className="setting-desc">
                      {draft.theme === 'system'
                        ? `Matching device (currently ${systemScheme})`
                        : `Locked to ${draft.theme} appearance`}
                    </span>
                  </div>
                  <div className="segmented-control" role="group" aria-label="Theme preference">
                    {(
                      [
                        { id: 'system', label: 'System', icon: <Monitor size={13} /> },
                        { id: 'light', label: 'Light', icon: <Sun size={13} /> },
                        { id: 'dark', label: 'Dark', icon: <Moon size={13} /> },
                      ] as { id: ThemePreference; label: string; icon: React.ReactNode }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`seg-btn ${draft.theme === opt.id ? 'active' : ''}`}
                        onClick={() => updateDraft({ theme: opt.id })}
                      >
                        <span className="inline-icon-label">
                          {opt.icon}
                          <span>{opt.label}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Default answer format</span>
                    <span className="setting-desc">
                      Choose how ShynGPT structures answers in Chat and Study Mode.
                    </span>
                  </div>
                  <fieldset className="answer-type-fieldset">
                    <legend className="visually-hidden">Default answer format</legend>
                    <div className="answer-type-pills">
                      {ANSWER_STYLE_OPTIONS.map((opt) => (
                        <div key={opt.id} className="answer-radio-item">
                          <input
                            type="radio"
                            id={`settings-style-${opt.id}`}
                            name="settings-answer-style"
                            className="visually-hidden"
                            checked={draft.answerStyle === opt.id}
                            onChange={() => updateDraft({ answerStyle: opt.id })}
                          />
                          <label
                            htmlFor={`settings-style-${opt.id}`}
                            className="answer-radio-label"
                            title={opt.desc}
                          >
                            {opt.label}
                          </label>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <label htmlFor="enter-send-toggle" className="setting-label">
                      Press Enter to send
                    </label>
                    <span className="setting-desc">
                      Use Shift+Enter for a new line. Turn off to require Ctrl/Cmd+Enter or Send.
                    </span>
                  </div>
                  <label className="switch">
                    <input
                      id="enter-send-toggle"
                      type="checkbox"
                      checked={draft.enterToSend}
                      onChange={(e) => updateDraft({ enterToSend: e.target.checked })}
                    />
                    <span className="switch-track" aria-hidden="true" />
                  </label>
                </div>
              </div>
            ) : null}

            {activeTab === 'personalization' ? (
              <div role="tabpanel" aria-labelledby="tab-personalization" className="settings-panel">
                <div className="field-group">
                  <label htmlFor="custom-instructions-input">Custom instructions</label>
                  <textarea
                    id="custom-instructions-input"
                    className="field-textarea"
                    style={{ minHeight: 130, fontFamily: 'var(--font-family-sans)' }}
                    value={draft.customInstructions}
                    onChange={(e) => updateDraft({ customInstructions: e.target.value })}
                    placeholder="e.g., I'm a computer science undergrad. Keep math intuitive, show Python examples when relevant, and summarize slide decks with key takeaways."
                  />
                  <span className="field-help">
                    Applied automatically to every new message in ShynGPT chat.
                  </span>
                </div>

                <div className="field-group">
                  <span className="setting-label">Quick presets</span>
                  <div className="followup-row">
                    {INSTRUCTION_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="followup-chip"
                        onClick={() => updateDraft({ customInstructions: preset.text })}
                      >
                        {preset.label}
                      </button>
                    ))}
                    {draft.customInstructions ? (
                      <button
                        type="button"
                        className="followup-chip"
                        onClick={() => updateDraft({ customInstructions: '' })}
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {activeTab === 'models' ? (
              <div role="tabpanel" aria-labelledby="tab-models" className="settings-panel">
                <div className="field-group">
                  <span className="setting-label">Active model</span>
                  <div className="model-option-list">
                    {MODEL_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`model-option-card ${draft.model === m.id ? 'active' : ''}`}
                        onClick={() => updateDraft({ model: m.id })}
                      >
                        <div className="model-option-top">
                          <span className="model-option-name">{m.name}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {m.badge ? <span className="nav-badge">{m.badge}</span> : null}
                            {draft.model === m.id ? <Check size={14} /> : null}
                          </div>
                        </div>
                        <span className="setting-desc">{m.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field-group">
                  <div className="msg-meta-row">
                    <label htmlFor="gemini-key-input">Gemini API key</label>
                    <span className={`key-status-pill ${hasConfiguredKey ? 'ready' : ''}`}>
                      {draft.apiKey.trim()
                        ? 'Saved in browser'
                        : hasServerKey
                          ? 'Configured on server'
                          : 'Not configured'}
                    </span>
                  </div>
                  <div className="key-input-row">
                    <input
                      id="gemini-key-input"
                      type={showKey ? 'text' : 'password'}
                      className="field-input"
                      value={draft.apiKey}
                      onChange={(e) => {
                        setKeyStatus(null);
                        updateDraft({ apiKey: e.target.value });
                      }}
                      placeholder={
                        hasServerKey
                          ? 'Using server .env.local key (paste here to override)'
                          : 'Paste your Gemini API key (AIza...)'
                      }
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="outline-btn"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    >
                      {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      className="outline-btn"
                      disabled={testingKey || !hasConfiguredKey}
                      onClick={handleTestKey}
                    >
                      {testingKey ? 'Testing...' : 'Test'}
                    </button>
                  </div>
                  {keyStatus ? (
                    <span
                      className="field-help"
                      style={{
                        color:
                          keyStatus.kind === 'ok'
                            ? 'var(--color-accent-text)'
                            : 'var(--color-danger)',
                      }}
                    >
                      {keyStatus.msg}
                    </span>
                  ) : (
                    <span className="field-help">
                      Free key from Google AI Studio (aistudio.google.com/apikey). Stored locally on
                      this device.
                    </span>
                  )}
                </div>
              </div>
            ) : null}

            {activeTab === 'data' ? (
              <div role="tabpanel" aria-labelledby="tab-data" className="settings-panel">
                <div className="data-summary-grid">
                  <div className="data-stat-card">
                    <span className="data-stat-num">{threadCount}</span>
                    <span className="setting-desc">Chats</span>
                  </div>
                  <div className="data-stat-card">
                    <span className="data-stat-num">{noteCount}</span>
                    <span className="setting-desc">Study docs</span>
                  </div>
                  <div className="data-stat-card">
                    <span className="data-stat-num">{bookmarkCount}</span>
                    <span className="setting-desc">Saved cards</span>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Export conversations</span>
                    <span className="setting-desc">
                      Download your chat threads as a portable JSON file.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="outline-btn"
                    disabled={threadCount === 0}
                    onClick={onExportChats}
                  >
                    <Download size={14} />
                    <span>Export</span>
                  </button>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Clear chat history</span>
                    <span className="setting-desc">
                      Permanently remove all saved conversations from this browser.
                    </span>
                  </div>
                  {confirmClear ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() => setConfirmClear(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="danger-btn"
                        onClick={() => {
                          onClearChats();
                          setConfirmClear(false);
                        }}
                      >
                        Confirm delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="outline-btn"
                      disabled={threadCount === 0}
                      onClick={() => setConfirmClear(true)}
                    >
                      <Trash2 size={14} />
                      <span>Clear all</span>
                    </button>
                  )}
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Reset study library</span>
                    <span className="setting-desc">
                      Restore the default sample notes in Study Mode.
                    </span>
                  </div>
                  {confirmResetNotes ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() => setConfirmResetNotes(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="danger-btn"
                        onClick={() => {
                          onResetNotes();
                          setConfirmResetNotes(false);
                        }}
                      >
                        Reset notes
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="outline-btn"
                      onClick={() => setConfirmResetNotes(true)}
                    >
                      <span>Restore defaults</span>
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </dialog>
  );
}
