import { useEffect, useRef, useState } from 'react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { anyApi } from 'convex/server';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  LogIn,
  Menu,
  MessageSquare,
  Settings,
  SquarePen,
} from 'lucide-react';
import { SAMPLE_NOTES } from './data/sampleNotes';
import {
  AnswerStyle,
  AppMode,
  AppSettings,
  ChatAttachment,
  ChatThread,
  GeminiModelId,
  NoteDocument,
  QuizCard,
  SavedBookmark,
  StudyMessage,
} from './types';
import {
  applyThemePreference,
  chunkTextClient,
  loadBookmarks,
  loadNoteMessages,
  loadNotes,
  loadQuizzes,
  loadSettings,
  loadThreads,
  saveBookmarks,
  saveNoteMessages,
  saveNotes,
  saveQuizzes,
  saveSettings,
  saveThreads,
} from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { NotesProofView } from './components/NotesProofView';
import { SavedReviewView } from './components/SavedReviewView';
import { SettingsDialog } from './components/SettingsDialog';
import { AuthModal } from './components/AuthModal';

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

const MODEL_LABELS: Record<GeminiModelId, string> = {
  'gemini-2.5-flash': '2.5 Flash',
  'gemini-2.5-flash-lite': '2.5 Flash-Lite',
  'gemini-2.0-flash': '2.0 Flash',
};

export function App() {
  const { isAuthenticated } = useConvexAuth();
  const { signOut } = useAuthActions();
  const workspace = useQuery(anyApi.workspace.getWorkspace, isAuthenticated ? {} : 'skip');

  const createThreadMut = useMutation(anyApi.workspace.createThread);
  const appendMessageMut = useMutation(anyApi.workspace.appendMessage);
  const truncateThreadMut = useMutation(anyApi.workspace.truncateThreadAfterMessage);
  const deleteThreadMut = useMutation(anyApi.workspace.deleteThread);
  const clearAllThreadsMut = useMutation(anyApi.workspace.clearAllThreads);
  const generateUploadUrlMut = useMutation(anyApi.workspace.generateUploadUrl);
  const createNoteMut = useMutation(anyApi.workspace.createNote);
  const seedSampleNotesMut = useMutation(anyApi.workspace.seedSampleNotes);
  const updateNoteMut = useMutation(anyApi.workspace.updateNote);
  const deleteNoteMut = useMutation(anyApi.workspace.deleteNote);
  const addNoteMessageMut = useMutation(anyApi.workspace.addNoteMessage);
  const clearNoteMessagesMut = useMutation(anyApi.workspace.clearNoteMessages);
  const saveQuizMut = useMutation(anyApi.workspace.saveQuiz);
  const toggleBookmarkMut = useMutation(anyApi.workspace.toggleBookmark);
  const deleteBookmarkMut = useMutation(anyApi.workspace.deleteBookmark);
  const saveUserSettingsMut = useMutation(anyApi.workspace.saveUserSettings);

  const [mode, setMode] = useState<AppMode>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [hasServerKey, setHasServerKey] = useState(false);

  const [localThreads, setLocalThreads] = useState<ChatThread[]>(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [streamingDraft, setStreamingDraft] = useState<{
    threadId: string;
    message: StudyMessage;
  } | null>(null);

  const [localNotes, setLocalNotes] = useState<NoteDocument[]>(() => loadNotes(SAMPLE_NOTES));
  const [activeNoteId, setActiveNoteId] = useState<string>(() => loadNotes(SAMPLE_NOTES)[0].id);
  const [pendingJumpCitationId, setPendingJumpCitationId] = useState<number | null>(null);
  const [localNoteMessagesById, setLocalNoteMessagesById] = useState<Record<string, StudyMessage[]>>(
    () => loadNoteMessages()
  );
  const [localQuizByNoteId, setLocalQuizByNoteId] = useState<Record<string, QuizCard[]>>(() =>
    loadQuizzes()
  );
  const [localBookmarks, setLocalBookmarks] = useState<SavedBookmark[]>(() => loadBookmarks());

  const cloudReady = isAuthenticated && workspace !== undefined && workspace !== null;
  const threads: ChatThread[] = cloudReady ? workspace.threads : localThreads;
  const notes: NoteDocument[] =
    cloudReady && workspace.notes.length > 0 ? workspace.notes : localNotes;
  const noteMessagesById: Record<string, StudyMessage[]> = cloudReady
    ? workspace.noteMessagesById
    : localNoteMessagesById;
  const quizByNoteId: Record<string, QuizCard[]> = cloudReady
    ? workspace.quizByNoteId
    : localQuizByNoteId;
  const bookmarks: SavedBookmark[] = cloudReady ? workspace.bookmarks : localBookmarks;
  const viewer = cloudReady ? workspace.viewer : null;

  const seededNotesRef = useRef(false);
  useEffect(() => {
    if (cloudReady && workspace.notes.length === 0 && !seededNotesRef.current) {
      seededNotesRef.current = true;
      seedSampleNotesMut({
        notes: SAMPLE_NOTES.map((n) => ({
          title: n.title,
          subject: n.subject,
          content: n.content,
          chunks: n.chunks.map((c, idx) => ({
            id: c.id,
            heading: c.heading,
            text: c.text,
            charStart: c.charStart ?? idx * 100,
            charEnd: c.charEnd ?? idx * 100 + c.text.length,
          })),
          updatedAt: n.updatedAt,
        })),
      }).catch(() => {});
    }
  }, [cloudReady, workspace, seedSampleNotesMut]);

  useEffect(() => {
    if (cloudReady && workspace.notes.length > 0) {
      if (!workspace.notes.some((n: NoteDocument) => n.id === activeNoteId)) {
        setActiveNoteId(workspace.notes[0].id);
      }
    }
  }, [cloudReady, workspace, activeNoteId]);

  const [chatLoading, setChatLoading] = useState(false);
  const [chatStreaming, setChatStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    applyThemePreference(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data) => {
        if (data?.hasServerKey) setHasServerKey(true);
      })
      .catch(() => {
        // Ignore offline health probe
      });
  }, []);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (cloudReady) return;
    const res = saveThreads(localThreads);
    if (!res.ok) {
      setChatError('Browser storage is full — clear old chats in Settings to keep saving history.');
    } else if (res.strippedAttachments) {
      setChatError(
        'Browser storage limit reached: older attachment previews/files were trimmed to preserve chat text.'
      );
    }
  }, [localThreads, cloudReady]);

  useEffect(() => {
    if (cloudReady) return;
    const ok = saveNotes(localNotes);
    if (!ok) {
      setNotesError(
        'Browser storage is full — delete unused notes or large uploads so new notes persist after refresh.'
      );
    }
  }, [localNotes, cloudReady]);

  useEffect(() => {
    if (cloudReady) return;
    saveNoteMessages(localNoteMessagesById);
  }, [localNoteMessagesById, cloudReady]);

  useEffect(() => {
    if (cloudReady) return;
    saveQuizzes(localQuizByNoteId);
  }, [localQuizByNoteId, cloudReady]);

  useEffect(() => {
    if (cloudReady) return;
    saveBookmarks(localBookmarks);
  }, [localBookmarks, cloudReady]);

  const rawActiveThread = threads.find((t) => t.id === activeThreadId) || null;
  const activeThread =
    rawActiveThread && streamingDraft && streamingDraft.threadId === rawActiveThread.id
      ? {
          ...rawActiveThread,
          messages: [...rawActiveThread.messages, streamingDraft.message],
        }
      : rawActiveThread;
  const activeNote = notes.find((n) => n.id === activeNoteId) || notes[0];

  const apiHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.apiKey.trim()) {
      headers['x-gemini-api-key'] = settings.apiKey.trim();
    }
    return headers;
  };

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setActiveThreadId(null);
    setChatError(null);
    setChatLoading(false);
    setChatStreaming(false);
    setMode('chat');
  };

  const handleDeleteThread = (id: string) => {
    if (cloudReady) {
      deleteThreadMut({ threadId: id }).catch(() => {});
    } else {
      setLocalThreads((prev) => prev.filter((t) => t.id !== id));
    }
    if (activeThreadId === id) {
      setActiveThreadId(null);
    }
  };

  const handleChangeStyle = (style: AnswerStyle) => {
    setSettings((prev) => ({ ...prev, answerStyle: style }));
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setChatLoading(false);
    setChatStreaming(false);
  };

  const streamConversation = async (targetThreadId: string, historyForApi: StudyMessage[]) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const assistantId = createId('msg');
    const placeholderAssistant: StudyMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      mode: 'gemini',
    };

    if (cloudReady) {
      setStreamingDraft({ threadId: targetThreadId, message: placeholderAssistant });
    } else {
      setLocalThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                messages: [...t.messages, placeholderAssistant],
                updatedAt: new Date().toISOString(),
              }
            : t
        )
      );
    }

    const outgoing = historyForApi.map((m) => ({
      role: m.role,
      content: m.content,
      attachments: m.attachments?.map((a) => ({
        kind: a.kind,
        name: a.name,
        mimeType: a.mimeType,
        data: a.data,
        content: a.content,
        meta: a.meta,
      })),
    }));

    setChatLoading(true);
    setChatStreaming(false);

    try {
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: apiHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          messages: outgoing,
          model: settings.model,
          style: settings.answerStyle,
          customInstructions: settings.customInstructions,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || errBody.detail || 'Failed to get response from ShynGPT.');
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      setChatStreaming(true);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let receivedDone = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const event of events) {
          const lines = event.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;
            let parsed: { delta?: string; error?: string; done?: boolean } | null = null;
            try {
              parsed = JSON.parse(rawJson);
            } catch {
              continue;
            }
            if (parsed?.error) {
              throw new Error(parsed.error);
            }
            if (parsed?.done) {
              receivedDone = true;
            }
            if (parsed?.delta) {
              accumulated += parsed.delta;
              if (cloudReady) {
                setStreamingDraft({
                  threadId: targetThreadId,
                  message: { ...placeholderAssistant, content: accumulated },
                });
              } else {
                setLocalThreads((prev) =>
                  prev.map((t) =>
                    t.id === targetThreadId
                      ? {
                          ...t,
                          messages: t.messages.map((m) =>
                            m.id === assistantId ? { ...m, content: accumulated } : m
                          ),
                          updatedAt: new Date().toISOString(),
                        }
                      : t
                  )
                );
              }
            }
          }
        }
      }

      if (!accumulated.trim()) {
        if (cloudReady) {
          setStreamingDraft(null);
        } else {
          setLocalThreads((prev) =>
            prev.map((t) =>
              t.id === targetThreadId
                ? { ...t, messages: t.messages.filter((m) => m.id !== assistantId) }
                : t
            )
          );
        }
        if (!receivedDone) {
          throw new Error('Connection closed before a response arrived. Try again.');
        }
      } else {
        if (cloudReady) {
          await appendMessageMut({
            threadId: targetThreadId,
            role: 'assistant',
            content: accumulated,
            mode: 'gemini',
            createdAt: new Date().toISOString(),
          });
          setStreamingDraft(null);
        }
        if (!receivedDone) {
          setChatError('Response stream ended unexpectedly — output may be partial.');
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (cloudReady) setStreamingDraft(null);
        return;
      }
      if (cloudReady) {
        setStreamingDraft(null);
      } else {
        setLocalThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  messages: t.messages.filter((m) => m.id !== assistantId || m.content.trim() !== ''),
                }
              : t
          )
        );
      }
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setChatLoading(false);
      setChatStreaming(false);
    }
  };

  const handleSendChatMessage = async (text: string, attachments: ChatAttachment[]) => {
    setChatError(null);
    const now = new Date().toISOString();
    const userMsg: StudyMessage = {
      id: createId('msg'),
      role: 'user',
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
      createdAt: now,
    };

    const cloudAttachments =
      attachments.length > 0
        ? attachments.map((a) => ({
            id: a.id,
            kind: a.kind,
            name: a.name,
            mimeType: a.mimeType,
            storageId: a.storageId,
            content: a.content,
            meta: a.meta,
            size: a.size,
          }))
        : undefined;

    let targetThreadId = activeThreadId;
    let baseMessages: StudyMessage[] = activeThread?.messages || [];

    if (!targetThreadId) {
      const titleSource =
        text !== 'Please summarize and explain the attached file(s).'
          ? text
          : attachments[0]?.name || 'New chat';
      const title = titleSource.slice(0, 48);

      if (cloudReady) {
        const created = await createThreadMut({
          title,
          content: text,
          attachments: cloudAttachments,
          createdAt: now,
        });
        targetThreadId = created.threadId;
        baseMessages = [];
        setActiveThreadId(targetThreadId);
      } else {
        const newThread: ChatThread = {
          id: createId('chat'),
          title,
          messages: [userMsg],
          updatedAt: now,
        };
        targetThreadId = newThread.id;
        baseMessages = [];
        setLocalThreads((prev) => [newThread, ...prev]);
        setActiveThreadId(targetThreadId);
      }
    } else if (cloudReady) {
      await appendMessageMut({
        threadId: targetThreadId,
        role: 'user',
        content: text,
        attachments: cloudAttachments,
        createdAt: now,
      });
    } else {
      setLocalThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? { ...t, messages: [...t.messages, userMsg], updatedAt: now }
            : t
        )
      );
    }

    await streamConversation(targetThreadId!, [...baseMessages, userMsg]);
  };

  const handleRegenerate = async () => {
    if (!activeThread || chatLoading) return;
    const msgs = [...activeThread.messages];
    while (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    if (msgs.length === 0) return;

    setChatError(null);
    if (cloudReady) {
      await truncateThreadMut({
        threadId: activeThread.id,
        keepCount: msgs.length,
      });
    } else {
      setLocalThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? { ...t, messages: msgs, updatedAt: new Date().toISOString() }
            : t
        )
      );
    }
    await streamConversation(activeThread.id, msgs);
  };

  const handleEditMessage = async (messageId: string, newText: string) => {
    if (!activeThread || chatLoading) return;
    const idx = activeThread.messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;

    const updatedUserMsg: StudyMessage = {
      ...activeThread.messages[idx],
      content: newText,
    };
    const truncated = [...activeThread.messages.slice(0, idx), updatedUserMsg];

    setChatError(null);
    if (cloudReady) {
      await truncateThreadMut({
        threadId: activeThread.id,
        keepCount: idx + 1,
        updatedLastContent: { messageId, content: newText },
      });
    } else {
      setLocalThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? { ...t, messages: truncated, updatedAt: new Date().toISOString() }
            : t
        )
      );
    }
    await streamConversation(activeThread.id, truncated);
  };

  const handleUploadAttachment = async (file: File): Promise<ChatAttachment> => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: form,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || data.detail || `Could not read ${file.name}.`);
    }

    let storageId: string | undefined;
    if (cloudReady) {
      try {
        const postUrl = await generateUploadUrlMut({});
        const uploadRes = await fetch(postUrl, {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        if (uploadRes.ok) {
          const uploaded = await uploadRes.json();
          storageId = uploaded.storageId;
        }
      } catch {
        // Keep attachment working even if Convex file upload fails
      }
    }

    if (data.kind === 'image') {
      return {
        id: createId('att'),
        kind: 'image',
        name: data.filename || file.name,
        mimeType: data.mimeType,
        data: data.data,
        storageId,
        previewUrl: `data:${data.mimeType};base64,${data.data}`,
        size: data.size,
      };
    }

    return {
      id: createId('att'),
      kind: 'document',
      name: data.filename || file.name,
      storageId,
      content: data.content,
      meta: data.meta,
      size: data.size,
    };
  };

  const normalizeChunks = (chunks: NoteDocument['chunks']) =>
    chunks.map((c, idx) => ({
      id: c.id,
      heading: c.heading,
      text: c.text,
      charStart: c.charStart ?? idx * 100,
      charEnd: c.charEnd ?? idx * 100 + c.text.length,
    }));

  const handleSendDocToStudyMode = async (att: ChatAttachment) => {
    if (!att.content) return;
    const title = att.name.replace(/\.[^.]+$/, '');
    const subject = att.meta?.slides ? 'Presentation' : 'Uploaded';
    const chunks = chunkTextClient(att.content);
    const updatedAt = new Date().toISOString();

    if (cloudReady) {
      const noteId = await createNoteMut({
        title,
        subject,
        content: att.content,
        chunks: normalizeChunks(chunks),
        updatedAt,
      });
      setActiveNoteId(noteId);
    } else {
      const newNote: NoteDocument = {
        id: createId('note'),
        title,
        subject,
        content: att.content,
        chunks,
        updatedAt,
      };
      setLocalNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(newNote.id);
    }
    setMode('notes-proof');
  };

  const handleAddNote = async (title: string, subject: string, content: string) => {
    const chunks = chunkTextClient(content);
    const updatedAt = new Date().toISOString();
    if (cloudReady) {
      const noteId = await createNoteMut({
        title,
        subject,
        content,
        chunks: normalizeChunks(chunks),
        updatedAt,
      });
      setActiveNoteId(noteId);
    } else {
      const newNote: NoteDocument = {
        id: createId('note'),
        title,
        subject,
        content,
        chunks,
        updatedAt,
      };
      setLocalNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(newNote.id);
    }
    setNotesError(null);
  };

  const handleUpdateNote = async (
    noteId: string,
    title: string,
    subject: string,
    content: string
  ) => {
    const updatedChunks = chunkTextClient(content);
    const updatedAt = new Date().toISOString();
    if (cloudReady) {
      await updateNoteMut({
        noteId,
        title,
        subject,
        content,
        chunks: normalizeChunks(updatedChunks),
        updatedAt,
      });
    } else {
      setLocalNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? { ...n, title, subject, content, chunks: updatedChunks, updatedAt }
            : n
        )
      );
    }
    setNotesError(null);
  };

  const handleDeleteNote = async (noteId: string) => {
    if (notes.length <= 1) return;
    const remaining = notes.filter((n) => n.id !== noteId);
    if (cloudReady) {
      await deleteNoteMut({ noteId });
      if (activeNoteId === noteId) {
        setActiveNoteId(remaining[0].id);
      }
    } else {
      setLocalNotes(remaining);
      if (activeNoteId === noteId) {
        setActiveNoteId(remaining[0].id);
      }
      setLocalNoteMessagesById((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
      setLocalQuizByNoteId((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
    }
    setNotesError(null);
  };

  const handleUploadFile = async (file: File) => {
    setNotesError(null);
    const form = new FormData();
    form.append('file', file);

    try {
      const res = await fetch('/api/parse-file', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Could not parse file.');
      }
      if (data.kind === 'image') {
        throw new Error('Upload images in Chat mode to analyze them with vision.');
      }

      const subject = data.meta?.slides ? 'Presentation' : 'Uploaded';
      const updatedAt = new Date().toISOString();

      if (cloudReady) {
        const noteId = await createNoteMut({
          title: data.title,
          subject,
          content: data.content,
          chunks: normalizeChunks(data.chunks),
          updatedAt,
        });
        setActiveNoteId(noteId);
      } else {
        const uploadedNote: NoteDocument = {
          id: createId('note'),
          title: data.title,
          subject,
          content: data.content,
          chunks: data.chunks,
          updatedAt,
        };
        setLocalNotes((prev) => [uploadedNote, ...prev]);
        setActiveNoteId(uploadedNote.id);
      }
    } catch (err) {
      setNotesError(err instanceof Error ? err.message : 'File upload failed.');
    }
  };

  const handleAskNotesDoubt = async (
    question: string,
    allowGeneralFallback = false,
    styleOverride?: AnswerStyle
  ) => {
    setNotesError(null);
    const noteId = activeNote.id;
    const noteTitle = activeNote.title;
    const currentHistory = noteMessagesById[noteId] || [];
    const targetStyle = styleOverride ?? settings.answerStyle;
    const userText = allowGeneralFallback ? `${question} (general AI)` : question;
    const now = new Date().toISOString();

    const userMsg: StudyMessage = {
      id: createId('nmsg'),
      role: 'user',
      content: userText,
      createdAt: now,
      noteId,
    };

    if (!allowGeneralFallback) {
      if (cloudReady) {
        await addNoteMessageMut({
          noteId,
          noteTitle,
          role: 'user',
          content: userText,
          createdAt: now,
        });
      } else {
        setLocalNoteMessagesById((prev) => ({
          ...prev,
          [noteId]: [...(prev[noteId] || []), userMsg],
        }));
      }
    }

    setNotesLoading(true);
    try {
      const res = await fetch('/api/notes-proof', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({
          question,
          content: activeNote.content,
          history: currentHistory.slice(-4).map((m) => ({ role: m.role, content: m.content })),
          model: settings.model,
          style: targetStyle,
          allowGeneralFallback,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Study Mode request failed.');
      }

      const assistantCreatedAt = new Date().toISOString();
      if (cloudReady) {
        await addNoteMessageMut({
          noteId,
          noteTitle,
          role: 'assistant',
          content: data.answer || '',
          grounded: data.grounded,
          ungroundedFallback: data.ungroundedFallback,
          mode: data.mode,
          answerStyle: data.answerStyle || targetStyle,
          citations: data.citations || [],
          retrieved: (data.retrieved || []).map((r: any) => ({
            id: r.id,
            heading: r.heading,
            text: r.text,
            bm25Score: r.bm25Score,
            cosineScore: r.cosineScore,
            coverageScore: r.coverage ?? r.coverageScore ?? 0,
            combinedScore: r.combinedScore,
            matchedTerms: r.matchedTerms || [],
          })),
          followUps: data.followUps || [],
          createdAt: assistantCreatedAt,
        });
      } else {
        const assistantMsg: StudyMessage = {
          id: createId('nmsg'),
          role: 'assistant',
          content: data.answer || '',
          createdAt: assistantCreatedAt,
          grounded: data.grounded,
          ungroundedFallback: data.ungroundedFallback,
          mode: data.mode,
          answerStyle: data.answerStyle || targetStyle,
          citations: data.citations || [],
          retrieved: data.retrieved || [],
          followUps: data.followUps || [],
          noteId,
        };

        setLocalNoteMessagesById((prev) => ({
          ...prev,
          [noteId]: [...(prev[noteId] || []), assistantMsg],
        }));
      }
    } catch (err) {
      setNotesError(err instanceof Error ? err.message : 'Study Mode query failed.');
    } finally {
      setNotesLoading(false);
    }
  };

  const handleClearNoteChat = (noteId: string) => {
    if (cloudReady) {
      clearNoteMessagesMut({ noteId }).catch(() => {});
    } else {
      setLocalNoteMessagesById((prev) => ({ ...prev, [noteId]: [] }));
    }
    setNotesError(null);
  };

  const handleGenerateQuiz = async () => {
    setNotesError(null);
    setQuizLoading(true);
    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({
          content: activeNote.content,
          model: settings.model,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.detail || 'Quiz generation failed.');
      }
      const cards = data.cards || [];
      if (cloudReady) {
        await saveQuizMut({
          noteId: activeNote.id,
          noteTitle: activeNote.title,
          cards,
          updatedAt: new Date().toISOString(),
        });
      } else {
        setLocalQuizByNoteId((prev) => ({
          ...prev,
          [activeNote.id]: cards,
        }));
      }
    } catch (err) {
      setNotesError(err instanceof Error ? err.message : 'Quiz generation failed.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleToggleBookmark = (entry: Omit<SavedBookmark, 'id' | 'savedAt'>) => {
    if (cloudReady) {
      toggleBookmarkMut({
        noteId: entry.noteId,
        noteTitle: entry.noteTitle,
        question: entry.question,
        answer: entry.answer,
        citations: entry.citations,
        savedAt: new Date().toISOString(),
      }).catch(() => {});
      return;
    }
    setLocalBookmarks((prev) => {
      const existing = prev.find(
        (b) =>
          b.noteId === entry.noteId &&
          b.question.trim() === entry.question.trim() &&
          b.answer.trim() === entry.answer.trim()
      );
      if (existing) {
        return prev.filter((b) => b.id !== existing.id);
      }
      const newBookmark: SavedBookmark = {
        ...entry,
        id: createId('bm'),
        savedAt: new Date().toISOString(),
      };
      return [newBookmark, ...prev];
    });
  };

  const handleExportChats = () => {
    const payload = JSON.stringify(threads, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shyngpt-chats-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleClearChats = () => {
    if (cloudReady) {
      clearAllThreadsMut({}).catch(() => {});
    } else {
      setLocalThreads([]);
    }
    setActiveThreadId(null);
  };

  const handleResetNotes = () => {
    setLocalNotes(SAMPLE_NOTES);
    setActiveNoteId(SAMPLE_NOTES[0].id);
    setLocalNoteMessagesById({});
    setLocalQuizByNoteId({});
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    if (cloudReady) {
      saveUserSettingsMut({
        model: next.model,
        answerStyle: next.answerStyle,
        theme: next.theme,
        customInstructions: next.customInstructions,
        enterToSend: next.enterToSend,
      }).catch(() => {});
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        isOpen={sidebarOpen}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setSidebarOpen(false)}
        mode={mode}
        onSelectMode={setMode}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectThread={setActiveThreadId}
        onNewChat={handleNewChat}
        onDeleteThread={handleDeleteThread}
        notes={notes}
        activeNoteId={activeNote.id}
        onSelectNote={setActiveNoteId}
        bookmarkCount={bookmarks.length}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenSettings={() => setSettingsOpen(true)}
        viewer={viewer}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={() => {
          signOut().catch(() => {});
          setActiveThreadId(null);
        }}
      />

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu size={18} />
            </button>

            <nav className="topbar-breadcrumbs" aria-label="Breadcrumb">
              <button
                type="button"
                className="crumb-root"
                onClick={handleNewChat}
              >
                ShynGPT
              </button>
              <ChevronRight size={13} className="crumb-sep" aria-hidden="true" />
              <span className="crumb-current">
                {mode === 'chat'
                  ? 'AI Assistant'
                  : mode === 'notes-proof'
                    ? 'Study Mode'
                    : 'Saved Cards'}
              </span>
            </nav>

            {mode !== 'saved' ? (
              <div className="model-switcher-wrap">
                <label htmlFor="topbar-model-select" className="visually-hidden">
                  Select model
                </label>
                <select
                  id="topbar-model-select"
                  className="topbar-model-select"
                  value={settings.model}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      model: e.target.value as GeminiModelId,
                    }))
                  }
                >
                  {(Object.keys(MODEL_LABELS) as GeminiModelId[]).map((id) => (
                    <option key={id} value={id}>
                      {MODEL_LABELS[id]}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="select-chevron" aria-hidden="true" />
              </div>
            ) : null}
          </div>

          <div className="topbar-right">
            <div className="glass-mode-toggle" role="group" aria-label="Workspace mode">
              <button
                type="button"
                className={`glass-mode-btn ${mode === 'chat' ? 'active' : ''}`}
                onClick={() => setMode('chat')}
              >
                <MessageSquare size={13} />
                <span>Chat Mode</span>
              </button>
              <button
                type="button"
                className={`glass-mode-btn ${mode === 'notes-proof' ? 'active' : ''}`}
                onClick={() => setMode('notes-proof')}
              >
                <GraduationCap size={13} />
                <span>Study Mode</span>
              </button>
              <button
                type="button"
                className={`glass-mode-btn ${mode === 'saved' ? 'active' : ''}`}
                onClick={() => setMode('saved')}
              >
                <Bookmark size={13} />
                <span>Saved</span>
              </button>
            </div>

            <button
              type="button"
              className="glass-status-pill"
              onClick={() => setSettingsOpen(true)}
              title={
                hasServerKey || settings.apiKey.trim()
                  ? 'Gemini API connected — click to configure'
                  : 'Local fallback mode — click to add Gemini API key'
              }
            >
              <span
                className={`status-dot ${hasServerKey || settings.apiKey.trim() ? 'online' : ''
                  }`}
                aria-hidden="true"
              />
              <span className="status-label">
                {hasServerKey || settings.apiKey.trim() ? 'AI Ready' : 'Local'}
              </span>
              <span className="status-count">{notes.length}</span>
            </button>

            {mode === 'chat' && activeThread ? (
              <button
                type="button"
                className="outline-btn new-chat-btn"
                onClick={handleNewChat}
                title="New chat"
                aria-label="New chat"
              >
                <SquarePen size={14} />
                <span>New chat</span>
              </button>
            ) : null}

            {!isAuthenticated ? (
              <button
                type="button"
                className="outline-btn"
                onClick={() => setAuthOpen(true)}
                title="Sign in to save chats forever"
              >
                <LogIn size={14} />
                <span>Sign in</span>
              </button>
            ) : null}

            <button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(true)}
              title="Settings"
              aria-label="Open settings"
            >
              <Settings size={16} />
            </button>
          </div>
        </header>

        {mode === 'chat' ? (
          <ChatView
            messages={activeThread?.messages || []}
            recentThreads={threads.slice(0, 4)}
            onSelectThread={(id) => {
              setActiveThreadId(id);
              setMode('chat');
            }}
            onOpenHistory={() => {
              setSidebarCollapsed(false);
              setSidebarOpen(true);
            }}
            isLoading={chatLoading}
            isStreaming={chatStreaming}
            error={chatError}
            onDismissError={() => setChatError(null)}
            onSendMessage={handleSendChatMessage}
            onStopStreaming={handleStopStreaming}
            onRegenerate={handleRegenerate}
            onEditMessage={handleEditMessage}
            onUploadAttachment={handleUploadAttachment}
            onSendDocToStudyMode={handleSendDocToStudyMode}
            answerStyle={settings.answerStyle}
            onChangeStyle={handleChangeStyle}
            enterToSend={settings.enterToSend}
            onOpenSettings={() => setSettingsOpen(true)}
            onSwitchToStudyMode={() => setMode('notes-proof')}
          />
        ) : mode === 'notes-proof' ? (
          <NotesProofView
            notes={notes}
            activeNote={activeNote}
            onSelectNote={setActiveNoteId}
            onAddNote={handleAddNote}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={handleDeleteNote}
            onUploadFile={handleUploadFile}
            messages={noteMessagesById[activeNote.id] || []}
            isLoading={notesLoading}
            error={notesError}
            onDismissError={() => setNotesError(null)}
            onAskDoubt={handleAskNotesDoubt}
            onClearChat={() => handleClearNoteChat(activeNote.id)}
            answerStyle={settings.answerStyle}
            onChangeStyle={handleChangeStyle}
            enterToSend={settings.enterToSend}
            bookmarks={bookmarks}
            onToggleBookmark={handleToggleBookmark}
            onOpenSettings={() => setSettingsOpen(true)}
            pendingJumpCitationId={pendingJumpCitationId}
            onClearPendingJump={() => setPendingJumpCitationId(null)}
            quizCards={quizByNoteId[activeNote.id] || []}
            isGeneratingQuiz={quizLoading}
            onGenerateQuiz={handleGenerateQuiz}
          />
        ) : (
          <SavedReviewView
            bookmarks={bookmarks}
            onDeleteBookmark={(id) => {
              if (cloudReady) {
                deleteBookmarkMut({ bookmarkId: id }).catch(() => {});
              } else {
                setLocalBookmarks((prev) => prev.filter((b) => b.id !== id));
              }
            }}
            onOpenNote={(noteId, citationId) => {
              if (noteId && notes.some((n) => n.id === noteId)) {
                setActiveNoteId(noteId);
              }
              setPendingJumpCitationId(citationId ?? null);
              setMode('notes-proof');
            }}
          />
        )}
      </main>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        hasServerKey={hasServerKey}
        onSave={handleSaveSettings}
        threadCount={threads.length}
        noteCount={notes.length}
        bookmarkCount={bookmarks.length}
        onExportChats={handleExportChats}
        onClearChats={handleClearChats}
        onResetNotes={handleResetNotes}
      />

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
export default App;
