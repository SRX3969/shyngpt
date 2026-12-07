export type AppMode = 'chat' | 'notes-proof' | 'saved';

export type AnswerStyle = 'simple' | 'short' | 'exam' | 'detailed';

export type ThemePreference = 'system' | 'light' | 'dark';

export type GeminiModelId = 'gemini-2.5-flash' | 'gemini-2.5-flash-lite' | 'gemini-2.0-flash';

export interface NoteChunk {
  id: number;
  heading: string;
  text: string;
  charStart?: number;
  charEnd?: number;
}

export interface RetrievedChunk extends NoteChunk {
  bm25Score: number;
  cosineScore: number;
  coverage: number;
  combinedScore: number;
  matchedTerms: string[];
}

export interface CitationRef {
  id: number;
  quote: string;
}

export interface NoteDocument {
  id: string;
  title: string;
  subject: string;
  content: string;
  chunks: NoteChunk[];
  updatedAt: string;
}

export interface ChatAttachment {
  id: string;
  kind: 'image' | 'document';
  name: string;
  mimeType?: string;
  data?: string;
  storageId?: string;
  previewUrl?: string;
  content?: string;
  meta?: {
    ext?: string;
    pages?: number;
    slides?: number;
  };
  size?: number;
}

export interface StudyMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  attachments?: ChatAttachment[];
  grounded?: boolean;
  ungroundedFallback?: boolean;
  mode?: 'gemini' | 'gemini-general' | 'local-fallback';
  answerStyle?: AnswerStyle;
  citations?: CitationRef[];
  retrieved?: RetrievedChunk[];
  followUps?: string[];
  noteId?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: StudyMessage[];
  updatedAt: string;
}

export interface QuizCard {
  passageId: number;
  question: string;
  hint: string;
  answer: string;
}

export interface SavedBookmark {
  id: string;
  noteId: string;
  noteTitle: string;
  question: string;
  answer: string;
  citations: CitationRef[];
  savedAt: string;
}

export interface AppSettings {
  apiKey: string;
  model: GeminiModelId;
  answerStyle: AnswerStyle;
  theme: ThemePreference;
  customInstructions: string;
  enterToSend: boolean;
}
