import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bookmark,
  Check,
  Copy,
  Eye,
  FilePlus2,
  Pencil,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AnswerStyle,
  NoteDocument,
  QuizCard,
  RetrievedChunk,
  SavedBookmark,
  StudyMessage,
} from '../types';
import { ANSWER_STYLE_OPTIONS, getAnswerStyleLabel } from '../data/answerStyles';
import { MessageContent } from './MessageContent';

interface NotesProofViewProps {
  notes: NoteDocument[];
  activeNote: NoteDocument;
  onSelectNote: (id: string) => void;
  onAddNote: (title: string, subject: string, content: string) => void;
  onUpdateNote: (noteId: string, title: string, subject: string, content: string) => void;
  onDeleteNote: (noteId: string) => void;
  onUploadFile: (file: File) => Promise<void>;
  messages: StudyMessage[];
  isLoading: boolean;
  error: string | null;
  onDismissError: () => void;
  onAskDoubt: (question: string, allowGeneralFallback?: boolean, styleOverride?: AnswerStyle) => void;
  onClearChat: () => void;
  answerStyle: AnswerStyle;
  onChangeStyle: (style: AnswerStyle) => void;
  enterToSend: boolean;
  bookmarks: SavedBookmark[];
  onToggleBookmark: (bookmark: Omit<SavedBookmark, 'id' | 'savedAt'>) => void;
  onOpenSettings: () => void;
  pendingJumpCitationId: number | null;
  onClearPendingJump: () => void;
  quizCards: QuizCard[];
  isGeneratingQuiz: boolean;
  onGenerateQuiz: () => void;
}

export function NotesProofView({
  notes,
  activeNote,
  onSelectNote,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onUploadFile,
  messages,
  isLoading,
  error,
  onDismissError,
  onAskDoubt,
  onClearChat,
  answerStyle,
  onChangeStyle,
  enterToSend,
  bookmarks,
  onToggleBookmark,
  onOpenSettings,
  pendingJumpCitationId,
  onClearPendingJump,
  quizCards,
  isGeneratingQuiz,
  onGenerateQuiz,
}: NotesProofViewProps) {
  const [rightTab, setRightTab] = useState<'qa' | 'quiz'>('qa');
  const [mobilePane, setMobilePane] = useState<'qa' | 'source'>('qa');
  const [noteSearch, setNoteSearch] = useState('');
  const [activeCitationId, setActiveCitationId] = useState<number | null>(null);
  const [showInspector, setShowInspector] = useState(false);
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedQuiz, setRevealedQuiz] = useState<Record<number, boolean>>({});
  const [isUploading, setIsUploading] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState(false);

  const noteDialogRef = useRef<HTMLDialogElement>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('AI / ML');
  const [newContent, setNewContent] = useState('');
  const [dialogValidationError, setDialogValidationError] = useState<string | null>(null);

  const qaTabRef = useRef<HTMLButtonElement>(null);
  const quizTabRef = useRef<HTMLButtonElement>(null);
  const passageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingJumpIdRef = useRef<number | null>(null);
  const qaScrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clear highlight & delete confirm when switching notes
  useEffect(() => {
    setActiveCitationId(null);
    setRevealedQuiz({});
    setNoteSearch('');
    setConfirmDeleteNote(false);
  }, [activeNote.id]);

  // Light-dismiss fallback for the Note Add/Edit <dialog>
  useEffect(() => {
    const dialog = noteDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, []);

  // Auto-scroll Q&A thread when messages or loading state updates
  useEffect(() => {
    if (rightTab !== 'qa') return;
    const el = qaScrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, isLoading, rightTab]);

  // Complete deferred jump if search filter had to be cleared first
  useEffect(() => {
    const targetId = pendingJumpIdRef.current;
    if (targetId === null) return;
    const el = passageRefs.current[targetId];
    if (el) {
      pendingJumpIdRef.current = null;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [noteSearch, activeNote.id, mobilePane]);

  const jumpToPassage = (id: number) => {
    setActiveCitationId(id);
    setMobilePane('source');
    const el = passageRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      pendingJumpIdRef.current = id;
    } else {
      pendingJumpIdRef.current = id;
      if (noteSearch.trim()) setNoteSearch('');
    }
  };

  // Jump to cited passage when opened from Saved Cards
  useEffect(() => {
    if (pendingJumpCitationId !== null) {
      jumpToPassage(pendingJumpCitationId);
      onClearPendingJump();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingJumpCitationId, activeNote.id]);

  const latestRetrieved: RetrievedChunk[] = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const r = messages[i].retrieved;
      if (r && r.length > 0) return r;
    }
    return [];
  })();

  const scoreByChunkId = new Map<number, RetrievedChunk>(
    latestRetrieved.map((chunk) => [chunk.id, chunk])
  );

  const filteredChunks = activeNote.chunks.filter((chunk) => {
    const q = noteSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      chunk.heading.toLowerCase().includes(q) ||
      chunk.text.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setRightTab('qa');
    setInput('');
    onAskDoubt(trimmed);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      await onUploadFile(file);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const openAddNoteDialog = () => {
    setEditingNoteId(null);
    setNewTitle('');
    setNewSubject('AI / ML');
    setNewContent('');
    setDialogValidationError(null);
    noteDialogRef.current?.showModal();
  };

  const openEditNoteDialog = () => {
    setEditingNoteId(activeNote.id);
    setNewTitle(activeNote.title);
    setNewSubject(activeNote.subject);
    setNewContent(activeNote.content);
    setDialogValidationError(null);
    noteDialogRef.current?.showModal();
  };

  const handleSaveNoteDialog = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    const content = newContent.trim();
    if (!title || !content) {
      setDialogValidationError('Both note title and note content are required.');
      return;
    }
    const subject = newSubject.trim() || 'General';
    if (editingNoteId) {
      onUpdateNote(editingNoteId, title, subject, content);
    } else {
      onAddNote(title, subject, content);
    }
    setDialogValidationError(null);
    noteDialogRef.current?.close();
  };

  const findPromptForAssistant = (idx: number): string => {
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') return messages[i].content;
    }
    return `Question on ${activeNote.title}`;
  };

  const isMessageBookmarked = (question: string, answer: string): boolean => {
    const q = question.trim();
    const a = answer.trim();
    return bookmarks.some(
      (b) => b.noteId === activeNote.id && b.question.trim() === q && b.answer.trim() === a
    );
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRightTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowLeft' ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      e.preventDefault();
      const next: 'qa' | 'quiz' =
        e.key === 'Home'
          ? 'qa'
          : e.key === 'End'
            ? 'quiz'
            : rightTab === 'qa'
              ? 'quiz'
              : 'qa';
      setRightTab(next);
      (next === 'qa' ? qaTabRef : quizTabRef).current?.focus();
    }
  };

  return (
    <div className="notes-workspace-wrap">
      {/* Mobile Pane Switcher (<= 960px) */}
      <div className="mobile-pane-bar">
        <div className="segmented-control" role="group" aria-label="Study mode panes">
          <button
            type="button"
            className={`seg-btn ${mobilePane === 'qa' ? 'active' : ''}`}
            onClick={() => setMobilePane('qa')}
          >
            Ask &amp; Quiz
          </button>
          <button
            type="button"
            className={`seg-btn ${mobilePane === 'source' ? 'active' : ''}`}
            onClick={() => setMobilePane('source')}
          >
            Source Notes ({activeNote.chunks.length})
          </button>
        </div>
      </div>

      <div className={`notes-workspace mobile-pane-${mobilePane}`}>
        {/* Left Pane — Source Reader */}
        <section className="source-pane" aria-label="Uploaded notes source reader">
          {activeCitationId !== null ? (
            <button
              type="button"
              className="mobile-back-qa-btn"
              onClick={() => setMobilePane('qa')}
            >
              <span>← Back to Q&amp;A (Viewing [{activeCitationId}])</span>
            </button>
          ) : null}
          <div className="pane-toolbar">
            <div className="pane-toolbar-group">
              <select
                className="note-select"
                value={activeNote.id}
                onChange={(e) => onSelectNote(e.target.value)}
                aria-label="Select study note"
              >
                {notes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title} ({n.chunks.length})
                  </option>
                ))}
              </select>

              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.markdown,.pdf,.pptx,.docx"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="icon-btn"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                title="Upload PDF, PowerPoint (.pptx), Word (.docx), Markdown, or Text"
                aria-label="Upload study file"
              >
                <Upload size={15} />
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={openAddNoteDialog}
                title="Paste new study notes"
                aria-label="Paste new study notes"
              >
                <FilePlus2 size={15} />
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={openEditNoteDialog}
                title="Edit current note"
                aria-label={`Edit ${activeNote.title}`}
              >
                <Pencil size={13} />
              </button>

              {confirmDeleteNote ? (
                <div style={{ display: 'inline-flex', gap: 4 }}>
                  <button
                    type="button"
                    className="danger-btn"
                    onClick={() => {
                      onDeleteNote(activeNote.id);
                      setConfirmDeleteNote(false);
                    }}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="outline-btn"
                    onClick={() => setConfirmDeleteNote(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  disabled={notes.length <= 1}
                  onClick={() => setConfirmDeleteNote(true)}
                  title={
                    notes.length <= 1
                      ? 'Keep at least one study note'
                      : `Delete ${activeNote.title}`
                  }
                  aria-label={`Delete ${activeNote.title}`}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>

            <button
              type="button"
              className={`icon-btn ${showInspector ? 'active-icon-btn' : ''}`}
              onClick={() => setShowInspector((v) => !v)}
              title="Toggle hybrid retrieval score inspector"
              aria-label="Toggle retrieval score inspector"
            >
              <Eye size={15} />
            </button>
          </div>

          <search style={{ padding: '8px 12px', borderBottom: '1px solid var(--color-border-subtle)' }}>
            <div className="search-input-wrap">
              <Search size={13} aria-hidden="true" />
              <label htmlFor="note-passage-search" className="visually-hidden">
                Search passages inside current note
              </label>
              <input
                id="note-passage-search"
                type="search"
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder={`Search ${activeNote.chunks.length} passages in ${activeNote.title}`}
              />
            </div>
          </search>

          <div className="source-scroll">
            {filteredChunks.length === 0 ? (
              <div className="abstention-card">
                <h3>No matching passages</h3>
                <p>Try a different keyword or clear the passage filter.</p>
                <div>
                  <button
                    type="button"
                    className="outline-btn"
                    onClick={() => setNoteSearch('')}
                  >
                    Clear filter
                  </button>
                </div>
              </div>
            ) : (
              filteredChunks.map((chunk) => {
                const retrievedInfo = scoreByChunkId.get(chunk.id);
                const isHighlighted = activeCitationId === chunk.id;

                return (
                  <div
                    key={chunk.id}
                    ref={(el) => {
                      passageRefs.current[chunk.id] = el;
                    }}
                    className={`passage-card ${isHighlighted ? 'highlighted' : ''}`}
                  >
                    <div className="passage-header">
                      <div className="passage-id">
                        <span className="passage-num">[{chunk.id}]</span>
                        <span>{chunk.heading}</span>
                      </div>
                      {retrievedInfo ? (
                        <span className="passage-score">
                          Score {retrievedInfo.combinedScore}
                        </span>
                      ) : null}
                    </div>
                    <p className="passage-text">{chunk.text}</p>
                  </div>
                );
              })
            )}
          </div>

          {showInspector ? (
            <div className="inspector-box" aria-label="Retrieval score inspector">
              <div className="sidebar-section-label" style={{ padding: 0 }}>
                <span>Hybrid Retrieval Inspector (Latest Query)</span>
              </div>
              {latestRetrieved.length === 0 ? (
                <span className="composer-hint">
                  Ask a question on the right to inspect BM25, TF-IDF cosine, and keyword coverage scores.
                </span>
              ) : (
                latestRetrieved.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="inspector-row"
                    onClick={() => jumpToPassage(item.id)}
                  >
                    <span className="truncate">
                      [{item.id}] {item.heading}
                      {item.matchedTerms.length > 0 ? ` (${item.matchedTerms.join(', ')})` : ''}
                    </span>
                    <span>
                      BM25 {item.bm25Score} · Cos {item.cosineScore} · Total {item.combinedScore}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </section>

        {/* Right Pane — Grounded Q&A & Quiz */}
        <section className="qa-pane" aria-label="Study questions and verified answers">
          <div className="pane-toolbar">
            <div
              className="segmented-control"
              role="tablist"
              aria-label="Study Mode views"
              onKeyDown={handleRightTabKeyDown}
            >
              <button
                ref={qaTabRef}
                type="button"
                role="tab"
                id="study-tab-qa"
                tabIndex={rightTab === 'qa' ? 0 : -1}
                aria-selected={rightTab === 'qa'}
                className={`seg-btn ${rightTab === 'qa' ? 'active' : ''}`}
                onClick={() => setRightTab('qa')}
              >
                Ask &amp; Verify
              </button>
              <button
                ref={quizTabRef}
                type="button"
                role="tab"
                id="study-tab-quiz"
                tabIndex={rightTab === 'quiz' ? 0 : -1}
                aria-selected={rightTab === 'quiz'}
                className={`seg-btn ${rightTab === 'quiz' ? 'active' : ''}`}
                onClick={() => setRightTab('quiz')}
              >
                Flashcards ({quizCards.length})
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {rightTab === 'qa' && messages.length > 0 ? (
                <button
                  type="button"
                  className="outline-btn"
                  disabled={isLoading}
                  onClick={onClearChat}
                  title="Clear study Q&A history for this note"
                >
                  <RotateCcw size={13} />
                  <span>Clear Q&amp;A</span>
                </button>
              ) : null}

              <button
                type="button"
                className="accent-btn"
                disabled={isGeneratingQuiz}
                onClick={() => {
                  setRightTab('quiz');
                  onGenerateQuiz();
                }}
              >
                <Sparkles size={13} />
                <span>{isGeneratingQuiz ? 'Generating...' : 'Quiz me on note'}</span>
              </button>
            </div>
          </div>

          {error ? (
            <div className="docked-error-wrap">
              <div className="error-banner" role="alert">
                <span>{error}</span>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {error.toLowerCase().includes('api key') ? (
                    <button type="button" className="accent-btn" onClick={onOpenSettings}>
                      <Settings size={13} />
                      <span>Open Settings</span>
                    </button>
                  ) : null}
                  <button type="button" className="outline-btn" onClick={onDismissError}>
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {rightTab === 'quiz' ? (
            <div className="quiz-panel" role="tabpanel" aria-labelledby="study-tab-quiz">
              {quizCards.length === 0 && !isGeneratingQuiz ? (
                <div className="abstention-card">
                  <h3>Active-recall flashcards</h3>
                  <p>
                    Generate study flashcards directly from <strong>{activeNote.title}</strong>.
                    Each card links back to the exact proof passage on the left.
                  </p>
                  <div>
                    <button type="button" className="accent-btn" onClick={onGenerateQuiz}>
                      <Sparkles size={13} />
                      <span>Generate flashcards</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {isGeneratingQuiz ? (
                <div className="loading-row" aria-live="polite">
                  <span className="loading-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span>Building flashcards from {activeNote.title}...</span>
                </div>
              ) : null}

              {quizCards.map((card, idx) => {
                const isRevealed = Boolean(revealedQuiz[idx]);
                return (
                  <div key={idx} className="quiz-card">
                    <div className="msg-meta-row">
                      <span className="msg-role-tag">Card {idx + 1}</span>
                      <button
                        type="button"
                        className={`cite-badge ${activeCitationId === card.passageId ? 'active' : ''}`}
                        onClick={() => jumpToPassage(card.passageId)}
                        title={`View passage [${card.passageId}]`}
                      >
                        [{card.passageId}]
                      </button>
                    </div>
                    <strong style={{ fontSize: 15 }}>{card.question}</strong>
                    {card.hint ? <span className="composer-hint">{card.hint}</span> : null}

                    {isRevealed ? (
                      <div className="quiz-answer">{card.answer}</div>
                    ) : null}

                    <div>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() =>
                          setRevealedQuiz((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                      >
                        {isRevealed ? 'Hide answer' : 'Reveal answer'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              role="tabpanel"
              aria-labelledby="study-tab-qa"
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
            >
              <div className="chat-scroll" ref={qaScrollRef} style={{ padding: '16px 20px' }}>
                <div className="chat-container">
                  {messages.length === 0 ? (
                    <div className="study-empty-state">
                      <span className="study-empty-badge" aria-hidden="true">
                        <Sparkles size={16} />
                      </span>
                      <h3>{activeNote.title}</h3>
                      <p>
                        Ask any question to get a verified answer with clickable{' '}
                        <strong>[1]</strong> proof citations from your notes.
                      </p>
                      <div className="followup-row" style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="followup-chip"
                          disabled={isLoading}
                          onClick={() =>
                            onAskDoubt(`Summarize ${activeNote.title} with key takeaways`)
                          }
                        >
                          Summarize note
                        </button>
                        <button
                          type="button"
                          className="followup-chip"
                          disabled={isLoading}
                          onClick={() => {
                            onChangeStyle('detailed');
                            onAskDoubt(
                              `Generate potential 10-mark and 2-mark exam questions with grounded outlines from ${activeNote.title}`,
                              false,
                              'detailed'
                            );
                          }}
                        >
                          Exam questions
                        </button>
                        <button
                          type="button"
                          className="followup-chip"
                          disabled={isLoading}
                          onClick={() => {
                            onChangeStyle('exam');
                            onAskDoubt(
                              `What are the key formulas, definitions, or steps in ${activeNote.title}?`,
                              false,
                              'exam'
                            );
                          }}
                        >
                          Key concepts
                        </button>
                      </div>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const matchedQuestion = findPromptForAssistant(idx);
                      const saved =
                        msg.role === 'assistant' && isMessageBookmarked(matchedQuestion, msg.content);
                      return (
                        <div key={msg.id} className={`msg-row ${msg.role}`}>
                          {msg.role === 'user' ? (
                            <div className="msg-bubble-user">{msg.content}</div>
                          ) : msg.grounded === false && !msg.ungroundedFallback ? (
                            <div className="abstention-card" style={{ width: '100%' }}>
                              <div className="msg-meta-row">
                                <span className="ungrounded-chip">
                                  Not found in your uploaded notes
                                </span>
                              </div>
                              <p>
                                None of the passages in <strong>{activeNote.title}</strong> contain
                                enough verified evidence to answer this without guessing.
                              </p>
                              <div>
                                <button
                                  type="button"
                                  className="outline-btn"
                                  disabled={isLoading}
                                  onClick={() => onAskDoubt(matchedQuestion, true)}
                                >
                                  Ask general SHYN 2.5 anyway (ungrounded)
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="msg-assistant-card">
                              <div className="msg-meta-row">
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span className="msg-role-tag">ShynGPT</span>
                                  {msg.ungroundedFallback ? (
                                    <span className="ungrounded-chip">
                                      General AI (not from notes)
                                    </span>
                                  ) : (
                                    <span className="proof-chip">
                                      {msg.mode === 'local-fallback'
                                        ? 'Verified proof (local mode)'
                                        : 'Verified from notes'}
                                    </span>
                                  )}
                                  {msg.answerStyle ? (
                                    <span className="answer-type-badge">
                                      {getAnswerStyleLabel(msg.answerStyle)}
                                    </span>
                                  ) : null}
                                </div>

                                <div className="msg-actions">
                                  {!msg.ungroundedFallback ? (
                                    <button
                                      type="button"
                                      className={`msg-action-btn ${saved ? 'saved' : ''}`}
                                      onClick={() =>
                                        onToggleBookmark({
                                          noteId: activeNote.id,
                                          noteTitle: activeNote.title,
                                          question: matchedQuestion,
                                          answer: msg.content,
                                          citations: msg.citations || [],
                                        })
                                      }
                                    >
                                      <Bookmark
                                        size={13}
                                        fill={saved ? 'currentColor' : 'none'}
                                      />
                                      <span>{saved ? 'Saved' : 'Save for review'}</span>
                                    </button>
                                  ) : null}

                                  <button
                                    type="button"
                                    className="msg-action-btn"
                                    onClick={() => handleCopy(msg.id, msg.content)}
                                  >
                                    {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                                    <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                                  </button>
                                </div>
                              </div>

                              <MessageContent
                                text={msg.content}
                                activeCitationId={activeCitationId}
                                onCiteClick={jumpToPassage}
                                showCitations
                              />

                              {!msg.ungroundedFallback && idx === messages.length - 1 ? (
                                <div className="reformat-row">
                                  <span className="composer-hint">Re-answer as:</span>
                                  {ANSWER_STYLE_OPTIONS.filter(
                                    (opt) => opt.id !== (msg.answerStyle || answerStyle)
                                  ).map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      className="followup-chip"
                                      disabled={isLoading}
                                      onClick={() => {
                                        onChangeStyle(opt.id);
                                        onAskDoubt(matchedQuestion, false, opt.id);
                                      }}
                                    >
                                      {opt.shortLabel}
                                    </button>
                                  ))}
                                </div>
                              ) : null}

                              {msg.followUps && msg.followUps.length > 0 ? (
                                <div className="followup-row">
                                  {msg.followUps.map((f) => (
                                    <button
                                      key={f}
                                      type="button"
                                      className="followup-chip"
                                      disabled={isLoading}
                                      onClick={() => onAskDoubt(f)}
                                    >
                                      {f}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {isLoading ? (
                    <div className="loading-row" aria-live="polite">
                      <span className="loading-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span>Checking {activeNote.title} for proof...</span>
                    </div>
                  ) : null}
                </div>
              </div>

              <form
                className="composer-area"
                onSubmit={handleSubmit}
                style={{ padding: '10px 20px 16px' }}
              >
                <div className="composer-box">
                  <label htmlFor="study-composer-input" className="visually-hidden">
                    Ask a doubt about selected notes
                  </label>
                  <div className="growable-textarea" data-replicated-value={input}>
                    <textarea
                      id="study-composer-input"
                      className="composer-textarea"
                      rows={1}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        const isModifierSubmit = e.ctrlKey || e.metaKey;
                        if (isModifierSubmit || (enterToSend && !e.shiftKey)) {
                          e.preventDefault();
                          if (e.nativeEvent.isComposing || e.keyCode === 229) {
                            return;
                          }
                          handleSubmit();
                        }
                      }}
                      placeholder={`Ask a question or request a summary of "${activeNote.title}"...`}
                    />
                  </div>
                  <div className="composer-footer">
                    <div className="composer-tools">
                      <label htmlFor="study-style-select" className="visually-hidden">
                        Answer type
                      </label>
                      <select
                        id="study-style-select"
                        className={`composer-pill-select ${answerStyle !== 'simple' ? 'active' : ''}`}
                        value={answerStyle}
                        onChange={(e) => onChangeStyle(e.target.value as AnswerStyle)}
                        title="Choose answer format"
                      >
                        {ANSWER_STYLE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="submit"
                      className="send-btn"
                      disabled={!input.trim() || isLoading}
                    >
                      <ArrowUp size={14} />
                      <span>Ask with proof</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Notes Native Dialog */}
      <dialog
        ref={noteDialogRef}
        className="app-dialog"
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="paste-note-title"
        onClose={() => setDialogValidationError(null)}
      >
        <form onSubmit={handleSaveNoteDialog}>
          <div className="dialog-header">
            <h2 id="paste-note-title">{editingNoteId ? 'Edit study notes' : 'Add study notes'}</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => noteDialogRef.current?.close()}
              aria-label="Close modal"
            >
              <X size={16} />
            </button>
          </div>
          <div className="dialog-body">
            {dialogValidationError ? (
              <div className="error-banner" role="alert">
                <span>{dialogValidationError}</span>
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="note-title-input">Note title</label>
              <input
                id="note-title-input"
                className="field-input"
                required
                value={newTitle}
                onChange={(e) => {
                  setDialogValidationError(null);
                  setNewTitle(e.target.value);
                }}
                placeholder="e.g., Lecture 5: Gradient Descent & Optimizers"
              />
            </div>

            <div className="field-group">
              <label htmlFor="note-subject-input">Subject</label>
              <input
                id="note-subject-input"
                className="field-input"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g., Machine Learning"
              />
            </div>

            <div className="field-group">
              <label htmlFor="note-body-input">
                Notes content (Markdown headings # or ## supported)
              </label>
              <textarea
                id="note-body-input"
                className="field-textarea"
                required
                value={newContent}
                onChange={(e) => {
                  setDialogValidationError(null);
                  setNewContent(e.target.value);
                }}
                placeholder="Paste your lecture notes here..."
              />
            </div>
          </div>
          <div className="dialog-footer">
            <button
              type="button"
              className="outline-btn"
              onClick={() => noteDialogRef.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="accent-btn">
              {editingNoteId ? 'Save changes' : 'Save & chunk note'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
