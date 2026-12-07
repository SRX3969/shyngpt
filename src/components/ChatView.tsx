import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Settings,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { AnswerStyle, ChatAttachment, ChatThread, StudyMessage } from '../types';
import { ANSWER_STYLE_OPTIONS } from '../data/answerStyles';
import { MessageContent } from './MessageContent';

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

interface ChatViewProps {
  messages: StudyMessage[];
  recentThreads: ChatThread[];
  onSelectThread: (id: string) => void;
  onOpenHistory: () => void;
  isLoading: boolean;
  isStreaming: boolean;
  error: string | null;
  onDismissError: () => void;
  onSendMessage: (text: string, attachments: ChatAttachment[]) => void;
  onStopStreaming: () => void;
  onRegenerate: () => void;
  onEditMessage: (messageId: string, newText: string) => void;
  onUploadAttachment: (file: File) => Promise<ChatAttachment>;
  onSendDocToStudyMode: (attachment: ChatAttachment) => void;
  answerStyle: AnswerStyle;
  onChangeStyle: (style: AnswerStyle) => void;
  enterToSend: boolean;
  onOpenSettings: () => void;
  onSwitchToStudyMode: () => void;
}

const STARTERS = [
  {
    title: 'Summarize Slides or PDF',
    sub: 'Extract key points from .pptx, .pdf, or .docx',
    prompt: '',
    action: 'upload' as const,
    tone: 'blue' as const,
    icon: 'doc' as const,
  },
  {
    title: 'Analyze Image or Diagram',
    sub: 'Paste a screenshot (Ctrl+V) or upload an image',
    prompt: '',
    action: 'upload' as const,
    tone: 'violet' as const,
    icon: 'image' as const,
  },
  {
    title: 'Open Study Mode',
    sub: 'Verify answers with grounded note citations',
    prompt: '',
    action: 'study' as const,
    tone: 'indigo' as const,
    icon: 'study' as const,
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatFileMeta(att: ChatAttachment): string {
  if (att.kind === 'image') {
    if (att.size) {
      const kb = Math.round(att.size / 1024);
      return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
    }
    return 'Image';
  }
  if (att.meta?.slides) return `${att.meta.slides} slides`;
  if (att.meta?.pages) return `${att.meta.pages} pages`;
  if (att.meta?.ext) return att.meta.ext.toUpperCase();
  return 'Document';
}

function AttachmentIcon({ att }: { att: ChatAttachment }) {
  const ext = att.meta?.ext?.toLowerCase() || '';
  if (att.kind === 'image') return <ImageIcon size={14} />;
  if (ext === 'pptx') return <Presentation size={14} />;
  if (ext === 'csv') return <FileSpreadsheet size={14} />;
  return <FileText size={14} />;
}

export function ChatView({
  messages,
  recentThreads,
  onSelectThread,
  onOpenHistory,
  isLoading,
  isStreaming,
  error,
  onDismissError,
  onSendMessage,
  onStopStreaming,
  onRegenerate,
  onEditMessage,
  onUploadAttachment,
  onSendDocToStudyMode,
  answerStyle,
  onChangeStyle,
  enterToSend,
  onOpenSettings,
  onSwitchToStudyMode,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const dragDepthRef = useRef(0);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  useEffect(() => {
    if (stickToBottomRef.current) {
      scrollToBottom(isStreaming ? 'auto' : 'smooth');
    }
  }, [messages, isLoading, isStreaming]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distance < 90;
    stickToBottomRef.current = atBottom;
    setShowScrollBottom(!atBottom && messages.length > 0);
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadError(null);
    setUploadingCount((c) => c + files.length);

    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) {
        setUploadError(`${file.name} exceeds the 12 MB upload limit.`);
        setUploadingCount((c) => Math.max(0, c - 1));
        continue;
      }
      try {
        const parsed = await onUploadAttachment(file);
        setAttachments((prev) => [...prev, parsed]);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `Failed to attach ${file.name}`);
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await processFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData.items);
    const files: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await processFiles(files);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const submitPrompt = (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if ((!text && attachments.length === 0) || isLoading || uploadingCount > 0) return;
    const outgoingText = text || 'Please summarize and explain the attached file(s).';
    const outgoingAttachments = [...attachments];
    if (overrideText === undefined) {
      setInput('');
    }
    setAttachments([]);
    setUploadError(null);
    stickToBottomRef.current = true;
    onSendMessage(outgoingText, outgoingAttachments);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    submitPrompt();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter') return;
    const isModifierSubmit = e.ctrlKey || e.metaKey;
    if (isModifierSubmit || (enterToSend && !e.shiftKey)) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      submitPrompt();
    }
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

  const lastAssistantIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  const activeError = uploadError || error;

  return (
    <div
      className="chat-view"
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {isDragging ? (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <Paperclip size={24} />
            <strong>Drop images, PDFs, or PowerPoint decks</strong>
            <span>Ask questions or summarize instantly</span>
          </div>
        </div>
      ) : null}

      {messages.length === 0 ? <div className="hero-ambient-glow" aria-hidden="true" /> : null}

      <div className="chat-scroll" ref={scrollContainerRef} onScroll={handleScroll}>
        <div className="chat-container">
          {messages.length === 0 ? (
            <div className="empty-hero">
              <div className="iris-orb-stage" aria-hidden="true">
                <div className="iris-orb-aura" />
                <div className="iris-orb-sphere">
                  <div className="iris-orb-plasma" />
                  <div className="iris-orb-swirl-a" />
                  <div className="iris-orb-swirl-b" />
                  <div className="iris-orb-glass-rim" />
                </div>
              </div>

              <span className="hero-greeting">{getTimeGreeting()}</span>
              <h1 className="hero-headline">WHAT&apos;S ON YOUR MIND?</h1>
              <p className="hero-subline">
                Ask anything, paste images, or drop PDFs &amp; slides for instant synthesis and verified study notes.
              </p>

              <div className="starter-grid">
                {STARTERS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    className={`starter-card tone-${item.tone}`}
                    disabled={isLoading || uploadingCount > 0}
                    onClick={() => {
                      if (item.action === 'upload') {
                        fileInputRef.current?.click();
                      } else if (item.action === 'study') {
                        onSwitchToStudyMode();
                      }
                    }}
                  >
                    <span className={`starter-icon-box tone-${item.tone}`} aria-hidden="true">
                      {item.icon === 'doc' ? (
                        <FileText size={16} />
                      ) : item.icon === 'image' ? (
                        <ImageIcon size={16} />
                      ) : (
                        <GraduationCap size={16} />
                      )}
                    </span>
                    <span className="starter-copy">
                      <span className="starter-title">{item.title}</span>
                      <span className="starter-sub">{item.sub}</span>
                    </span>
                  </button>
                ))}
              </div>

              {recentThreads.length > 0 ? (
                <div className="recent-tree-wrap">
                  <div className="recent-tree-header">
                    <span>Recent Conversations</span>
                  </div>
                  <div className="recent-tree-list">
                    {recentThreads.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className="recent-tree-item"
                        onClick={() => onSelectThread(t.id)}
                      >
                        <span className="recent-tree-q truncate">{t.title}</span>
                        <span className="recent-tree-time">{formatRelativeTime(t.updatedAt)}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="recent-see-more"
                    onClick={onOpenHistory}
                  >
                    <span>See More</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div key={msg.id} className={`msg-row ${msg.role}`}>
                {msg.role === 'user' ? (
                  <div className="user-turn-wrap">
                    {msg.attachments && msg.attachments.length > 0 ? (
                      <div className="msg-attachments">
                        {msg.attachments.map((att) =>
                          att.kind === 'image' && att.previewUrl ? (
                            <img
                              key={att.id}
                              src={att.previewUrl}
                              alt={att.name}
                              className="msg-image-thumb"
                            />
                          ) : (
                            <div key={att.id} className="msg-doc-chip">
                              <AttachmentIcon att={att} />
                              <span className="truncate">{att.name}</span>
                              <span className="att-meta">{formatFileMeta(att)}</span>
                            </div>
                          )
                        )}
                      </div>
                    ) : null}

                    {editingId === msg.id ? (
                      <div className="edit-bubble-box">
                        <textarea
                          className="composer-textarea"
                          autoFocus
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingId(null);
                            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                              e.preventDefault();
                              const nextText = editDraft.trim();
                              if (!nextText || isLoading) return;
                              setEditingId(null);
                              onEditMessage(msg.id, nextText);
                            }
                          }}
                          rows={2}
                          aria-label="Edit message"
                        />
                        <div className="edit-bubble-actions">
                          <button
                            type="button"
                            className="outline-btn"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="accent-btn"
                            disabled={!editDraft.trim() || isLoading}
                            onClick={() => {
                              const nextText = editDraft.trim();
                              if (!nextText || isLoading) return;
                              setEditingId(null);
                              onEditMessage(msg.id, nextText);
                            }}
                          >
                            Save &amp; send
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="user-bubble-group">
                        <button
                          type="button"
                          className="msg-action-btn user-edit-btn"
                          disabled={isLoading}
                          onClick={() => {
                            setEditingId(msg.id);
                            setEditDraft(msg.content);
                          }}
                          aria-label="Edit message"
                          title="Edit message"
                        >
                          <Pencil size={13} />
                        </button>
                        <div className="msg-bubble-user">{msg.content}</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="msg-assistant-card">
                    <div className="msg-meta-row">
                      <span className="msg-role-tag">
                        <span className="assistant-dot" aria-hidden="true">
                          <Sparkles size={12} />
                        </span>
                        <span>ShynGPT</span>
                      </span>
                    </div>

                    {msg.content ? (
                      <MessageContent
                        text={msg.content}
                        isStreaming={isStreaming && idx === lastAssistantIndex}
                      />
                    ) : isLoading && idx === lastAssistantIndex ? (
                      <div className="loading-row" aria-live="polite">
                        <span className="loading-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                        <span>Thinking...</span>
                      </div>
                    ) : null}

                    {msg.content && !(isStreaming && idx === lastAssistantIndex) ? (
                      <div className="msg-actions">
                        <button
                          type="button"
                          className="msg-action-btn"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          aria-label="Copy response"
                        >
                          {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        {idx === lastAssistantIndex && !isLoading ? (
                          <button
                            type="button"
                            className="msg-action-btn"
                            onClick={onRegenerate}
                            aria-label="Regenerate response"
                          >
                            <RefreshCw size={13} />
                            <span>Regenerate</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <form className="composer-area" onSubmit={handleSubmit}>
        {showScrollBottom ? (
          <button
            type="button"
            className="scroll-bottom-btn"
            onClick={() => {
              stickToBottomRef.current = true;
              scrollToBottom('smooth');
            }}
            aria-label="Scroll to latest message"
            title="Scroll to bottom"
          >
            <ArrowDown size={16} />
          </button>
        ) : null}

        {activeError ? (
          <div className="docked-error-wrap">
            <div className="error-banner" role="alert">
              <span>{activeError}</span>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                {activeError.toLowerCase().includes('api key') ? (
                  <button type="button" className="accent-btn" onClick={onOpenSettings}>
                    <Settings size={13} />
                    <span>Open Settings</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="outline-btn"
                  onClick={() => {
                    setUploadError(null);
                    onDismissError();
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="composer-box">
          {attachments.length > 0 || uploadingCount > 0 ? (
            <div className="composer-attachments">
              {attachments.map((att) => (
                <div key={att.id} className="attachment-pill">
                  {att.kind === 'image' && att.previewUrl ? (
                    <img src={att.previewUrl} alt={att.name} className="att-thumb" />
                  ) : (
                    <span className="att-icon-box">
                      <AttachmentIcon att={att} />
                    </span>
                  )}
                  <div className="att-details">
                    <span className="att-name truncate">{att.name}</span>
                    <span className="att-meta">{formatFileMeta(att)}</span>
                  </div>
                  {att.kind === 'document' && att.content ? (
                    <button
                      type="button"
                      className="att-study-btn"
                      onClick={() => onSendDocToStudyMode(att)}
                      title="Open in Study Mode for citation proof & flashcards"
                    >
                      <BookOpen size={12} />
                      <span>Study</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="att-remove-btn"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    aria-label={`Remove ${att.name}`}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
              {uploadingCount > 0 ? (
                <div className="attachment-pill">
                  <span className="loading-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="att-meta">Reading file...</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {attachments.length > 0 && !input.trim() && !isLoading ? (
            <div className="followup-row">
              {[
                'Summarize this clearly with key takeaways',
                'Create 5 study quiz questions from this',
                'Explain the most important concepts simply',
              ].map((quickPrompt) => (
                <button
                  key={quickPrompt}
                  type="button"
                  className="followup-chip"
                  onClick={() => submitPrompt(quickPrompt)}
                >
                  {quickPrompt}
                </button>
              ))}
            </div>
          ) : null}

          <label htmlFor="chat-composer-input" className="visually-hidden">
            Message ShynGPT
          </label>
          <div className="growable-textarea" data-replicated-value={input}>
            <textarea
              id="chat-composer-input"
              className="composer-textarea"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder="Ask Anything... (attach images, PDFs, or PowerPoint)"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.pptx,.docx,.txt,.md,.markdown,.csv,.json,.py,.js,.ts,.tsx,.html,.css"
            onChange={handleFileInputChange}
            style={{ display: 'none' }}
          />

          <div className="composer-footer">
            <div className="composer-tools">
              <button
                type="button"
                className="composer-pill-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Attach images, PDF, PowerPoint (.pptx), Word (.docx), or text"
              >
                <Plus size={15} />
                <span>Attach</span>
              </button>

              <button
                type="button"
                className="composer-pill-btn"
                onClick={onSwitchToStudyMode}
                title="Switch to Study Mode with citation proof & flashcards"
              >
                <GraduationCap size={14} />
                <span>Study mode</span>
              </button>

              <label htmlFor="chat-style-select" className="visually-hidden">
                Answer format
              </label>
              <select
                id="chat-style-select"
                className={`composer-pill-select ${answerStyle !== 'simple' ? 'active' : ''}`}
                value={answerStyle}
                onChange={(e) => onChangeStyle(e.target.value as AnswerStyle)}
                title="Choose how ShynGPT formats answers"
              >
                {ANSWER_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {isStreaming || isLoading ? (
              <button
                type="button"
                className="send-btn stop"
                onClick={onStopStreaming}
                aria-label="Stop generating"
                title="Stop generating"
              >
                <Square size={12} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                className="send-btn"
                disabled={(!input.trim() && attachments.length === 0) || uploadingCount > 0}
                aria-label="Send message"
              >
                <ArrowUp size={16} />
              </button>
            )}
          </div>
        </div>
        <p className="composer-disclaimer">
          ShynGPT can make mistakes. Use Study Mode to verify claims directly against your notes.
        </p>
      </form>
    </div>
  );
}
