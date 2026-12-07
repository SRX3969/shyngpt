import {
  AppSettings,
  ChatThread,
  NoteChunk,
  NoteDocument,
  QuizCard,
  SavedBookmark,
  StudyMessage,
  ThemePreference,
} from '../types';
import { isValidAnswerStyle } from '../data/answerStyles';

const KEYS = {
  settings: 'shyngpt_settings_v1',
  theme: 'shyngpt_theme_v1',
  threads: 'shyngpt_threads_v1',
  notes: 'shyngpt_notes_v1',
  noteMessages: 'shyngpt_note_qa_v1',
  quizzes: 'shyngpt_quiz_v1',
  bookmarks: 'shyngpt_bookmarks_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  model: 'gemini-2.5-flash',
  answerStyle: 'simple',
  theme: 'dark',
  customInstructions: '',
  enterToSend: true,
};

export function applyThemePreference(theme: ThemePreference): void {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="color-scheme"]');
  const value = theme === 'light' || theme === 'dark' ? theme : 'light dark';
  if (meta) {
    meta.setAttribute('content', value);
  }
  if (theme === 'light' || theme === 'dark') {
    root.dataset.theme = theme;
  } else {
    delete root.dataset.theme;
  }
  try {
    if (theme === 'system') {
      localStorage.removeItem(KEYS.theme);
    } else {
      localStorage.setItem(KEYS.theme, theme);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.settings);
    const savedTheme = localStorage.getItem(KEYS.theme);
    const parsed = raw ? JSON.parse(raw) : {};
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...parsed };
    if (!isValidAnswerStyle(merged.answerStyle)) {
      merged.answerStyle = 'simple';
    }
    if (savedTheme === 'light' || savedTheme === 'dark') {
      merged.theme = savedTheme;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore storage error
  }
  applyThemePreference(settings.theme);
}

export function loadThreads(): ChatThread[] {
  try {
    const raw = localStorage.getItem(KEYS.threads);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export interface StorageSaveResult {
  ok: boolean;
  strippedAttachments?: boolean;
}

export function saveThreads(threads: ChatThread[]): StorageSaveResult {
  try {
    localStorage.setItem(KEYS.threads, JSON.stringify(threads));
    return { ok: true };
  } catch {
    // Strip heavy base64 image data on quota overflow while keeping chat text & document titles
    try {
      const compact = threads.map((t) => ({
        ...t,
        messages: t.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({
            id: a.id,
            kind: a.kind,
            name: a.name,
            mimeType: a.mimeType,
            meta: a.meta,
            size: a.size,
          })),
        })),
      }));
      localStorage.setItem(KEYS.threads, JSON.stringify(compact));
      return { ok: true, strippedAttachments: true };
    } catch {
      return { ok: false };
    }
  }
}

export function loadNotes(fallback: NoteDocument[]): NoteDocument[] {
  try {
    const raw = localStorage.getItem(KEYS.notes);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function saveNotes(notes: NoteDocument[]): boolean {
  try {
    localStorage.setItem(KEYS.notes, JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}

export function loadNoteMessages(): Record<string, StudyMessage[]> {
  try {
    const raw = localStorage.getItem(KEYS.noteMessages);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveNoteMessages(messagesById: Record<string, StudyMessage[]>): boolean {
  try {
    localStorage.setItem(KEYS.noteMessages, JSON.stringify(messagesById));
    return true;
  } catch {
    return false;
  }
}

export function loadQuizzes(): Record<string, QuizCard[]> {
  try {
    const raw = localStorage.getItem(KEYS.quizzes);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveQuizzes(quizByNoteId: Record<string, QuizCard[]>): boolean {
  try {
    localStorage.setItem(KEYS.quizzes, JSON.stringify(quizByNoteId));
    return true;
  } catch {
    return false;
  }
}

export function loadBookmarks(): SavedBookmark[] {
  try {
    const raw = localStorage.getItem(KEYS.bookmarks);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(bookmarks: SavedBookmark[]): void {
  try {
    localStorage.setItem(KEYS.bookmarks, JSON.stringify(bookmarks));
  } catch {
    // Ignore storage error
  }
}

export function chunkTextClient(rawText: string): NoteChunk[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const rawBlocks: { heading: string; text: string }[] = [];
  let currentHeading = 'General Notes';
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join('\n').trim();
    if (joined) rawBlocks.push({ heading: currentHeading, text: joined });
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flush();
      currentHeading = headingMatch[1].trim();
      continue;
    }
    if (line.trim() === '') {
      flush();
    } else {
      buffer.push(line);
    }
  }
  flush();

  const merged: { heading: string; text: string }[] = [];
  for (const block of rawBlocks) {
    if (
      merged.length > 0 &&
      merged[merged.length - 1].heading === block.heading &&
      merged[merged.length - 1].text.length < 180 &&
      merged[merged.length - 1].text.length + block.text.length < 620
    ) {
      merged[merged.length - 1].text += `\n${block.text}`;
      continue;
    }
    if (block.text.length <= 650) {
      merged.push(block);
    } else {
      const sentences = block.text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [block.text];
      let chunkBuf = '';
      for (const sentence of sentences) {
        if ((chunkBuf + sentence).length > 620 && chunkBuf.trim()) {
          merged.push({ heading: block.heading, text: chunkBuf.trim() });
          chunkBuf = sentence;
        } else {
          chunkBuf += sentence;
        }
      }
      if (chunkBuf.trim()) {
        merged.push({ heading: block.heading, text: chunkBuf.trim() });
      }
    }
  }

  return merged.map((item, idx) => ({
    id: idx + 1,
    heading: item.heading,
    text: item.text,
  }));
}
