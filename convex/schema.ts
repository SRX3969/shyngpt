import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

const attachmentValidator = v.object({
  id: v.string(),
  kind: v.union(v.literal('image'), v.literal('document')),
  name: v.string(),
  mimeType: v.optional(v.string()),
  storageId: v.optional(v.id('_storage')),
  content: v.optional(v.string()),
  meta: v.optional(
    v.object({
      ext: v.optional(v.string()),
      pages: v.optional(v.number()),
      slides: v.optional(v.number()),
      chars: v.optional(v.number()),
    })
  ),
  size: v.optional(v.number()),
});

const citationValidator = v.object({
  id: v.number(),
  quote: v.string(),
});

const retrievedValidator = v.object({
  id: v.number(),
  heading: v.string(),
  text: v.string(),
  bm25Score: v.number(),
  cosineScore: v.number(),
  coverageScore: v.number(),
  combinedScore: v.number(),
  matchedTerms: v.array(v.string()),
});

const chunkValidator = v.object({
  id: v.number(),
  heading: v.string(),
  text: v.string(),
  charStart: v.number(),
  charEnd: v.number(),
});

const quizCardValidator = v.object({
  question: v.string(),
  answer: v.string(),
  passageId: v.number(),
  hint: v.optional(v.string()),
});

export default defineSchema({
  users: defineTable({
    name: v.string(),
    username: v.optional(v.string()),
    email: v.optional(v.string()),
    image: v.optional(v.string()),
  })
    .index('by_username', ['username'])
    .index('by_email', ['email']),

  threads: defineTable({
    userId: v.id('users'),
    userEmail: v.string(),
    userName: v.string(),
    title: v.string(),
    lastMessagePreview: v.string(),
    messageCount: v.number(),
    updatedAt: v.string(),
  })
    .index('by_user', ['userId'])
    .index('by_user_updated', ['userId', 'updatedAt']),

  messages: defineTable({
    threadId: v.id('threads'),
    userId: v.id('users'),
    userEmail: v.string(),
    threadTitle: v.string(),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    attachments: v.optional(v.array(attachmentValidator)),
    mode: v.optional(v.union(v.literal('gemini'), v.literal('local-fallback'))),
    createdAt: v.string(),
  })
    .index('by_thread', ['threadId'])
    .index('by_user', ['userId']),

  notes: defineTable({
    userId: v.id('users'),
    userEmail: v.string(),
    clientKey: v.optional(v.string()),
    title: v.string(),
    subject: v.string(),
    content: v.string(),
    chunks: v.array(chunkValidator),
    updatedAt: v.string(),
  }).index('by_user', ['userId']),

  noteMessages: defineTable({
    userId: v.id('users'),
    userEmail: v.string(),
    noteId: v.string(),
    noteTitle: v.string(),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    grounded: v.optional(v.boolean()),
    ungroundedFallback: v.optional(v.boolean()),
    mode: v.optional(v.union(v.literal('gemini'), v.literal('local-fallback'))),
    answerStyle: v.optional(v.string()),
    citations: v.optional(v.array(citationValidator)),
    retrieved: v.optional(v.array(retrievedValidator)),
    followUps: v.optional(v.array(v.string())),
    createdAt: v.string(),
  }).index('by_user_note', ['userId', 'noteId']),

  quizzes: defineTable({
    userId: v.id('users'),
    userEmail: v.string(),
    noteId: v.string(),
    noteTitle: v.string(),
    cards: v.array(quizCardValidator),
    updatedAt: v.string(),
  }).index('by_user_note', ['userId', 'noteId']),

  bookmarks: defineTable({
    userId: v.id('users'),
    userEmail: v.string(),
    noteId: v.string(),
    noteTitle: v.string(),
    question: v.string(),
    answer: v.string(),
    citations: v.array(citationValidator),
    savedAt: v.string(),
  }).index('by_user', ['userId']),

  userSettings: defineTable({
    userId: v.id('users'),
    userEmail: v.string(),
    model: v.string(),
    answerStyle: v.string(),
    theme: v.string(),
    customInstructions: v.string(),
    enterToSend: v.boolean(),
  }).index('by_user', ['userId']),
});
