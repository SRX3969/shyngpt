import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Id } from './_generated/dataModel';

const attachmentInput = v.object({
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

async function requireUser(ctx: { auth: any; db: any }) {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new Error('Authentication required');
  }
  const user = await ctx.db.get(userId);
  const userEmail: string = user?.email || 'user@shyngpt.local';
  const userName: string = user?.name || userEmail.split('@')[0] || 'User';
  return { userId: userId as Id<'users'>, userEmail, userName };
}

export const getWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    const user = await ctx.db.get(userId);
    const userEmail: string = user?.email || 'user@shyngpt.local';
    const userName: string = user?.name || userEmail.split('@')[0] || 'User';

    const rawThreads = await ctx.db
      .query('threads')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();

    rawThreads.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const threads = await Promise.all(
      rawThreads.map(async (thread) => {
        const msgs = await ctx.db
          .query('messages')
          .withIndex('by_thread', (q) => q.eq('threadId', thread._id))
          .collect();

        msgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

        const resolvedMsgs = await Promise.all(
          msgs.map(async (m) => {
            const attachments = m.attachments
              ? await Promise.all(
                  m.attachments.map(async (att) => {
                    const previewUrl = att.storageId
                      ? await ctx.storage.getUrl(att.storageId)
                      : undefined;
                    return {
                      ...att,
                      previewUrl: previewUrl ?? undefined,
                    };
                  })
                )
              : undefined;

            return {
              id: m._id,
              role: m.role,
              content: m.content,
              attachments,
              mode: m.mode,
              createdAt: m.createdAt,
            };
          })
        );

        return {
          id: thread._id,
          title: thread.title,
          updatedAt: thread.updatedAt,
          messages: resolvedMsgs,
        };
      })
    );

    const rawNotes = await ctx.db
      .query('notes')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    rawNotes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const notes = rawNotes.map((n) => ({
      id: n._id,
      title: n.title,
      subject: n.subject,
      content: n.content,
      chunks: n.chunks,
      updatedAt: n.updatedAt,
    }));

    const rawNoteMsgs = await ctx.db
      .query('noteMessages')
      .withIndex('by_user_note', (q) => q.eq('userId', userId))
      .collect();
    rawNoteMsgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const noteMessagesById: Record<string, any[]> = {};
    for (const nm of rawNoteMsgs) {
      if (!noteMessagesById[nm.noteId]) noteMessagesById[nm.noteId] = [];
      noteMessagesById[nm.noteId].push({
        id: nm._id,
        role: nm.role,
        content: nm.content,
        grounded: nm.grounded,
        ungroundedFallback: nm.ungroundedFallback,
        mode: nm.mode,
        answerStyle: nm.answerStyle,
        citations: nm.citations,
        retrieved: nm.retrieved,
        followUps: nm.followUps,
        noteId: nm.noteId,
        createdAt: nm.createdAt,
      });
    }

    const rawQuizzes = await ctx.db
      .query('quizzes')
      .withIndex('by_user_note', (q) => q.eq('userId', userId))
      .collect();
    const quizByNoteId: Record<string, any[]> = {};
    for (const qz of rawQuizzes) {
      quizByNoteId[qz.noteId] = qz.cards;
    }

    const rawBookmarks = await ctx.db
      .query('bookmarks')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    rawBookmarks.sort((a, b) => b.savedAt.localeCompare(a.savedAt));

    const bookmarks = rawBookmarks.map((b) => ({
      id: b._id,
      noteId: b.noteId,
      noteTitle: b.noteTitle,
      question: b.question,
      answer: b.answer,
      citations: b.citations,
      savedAt: b.savedAt,
    }));

    const userSettings = await ctx.db
      .query('userSettings')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first();

    return {
      viewer: {
        id: userId,
        name: userName,
        email: userEmail,
      },
      threads,
      notes,
      noteMessagesById,
      quizByNoteId,
      bookmarks,
      userSettings: userSettings
        ? {
            model: userSettings.model,
            answerStyle: userSettings.answerStyle,
            theme: userSettings.theme,
            customInstructions: userSettings.customInstructions,
            enterToSend: userSettings.enterToSend,
          }
        : null,
    };
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const createThread = mutation({
  args: {
    title: v.string(),
    content: v.string(),
    attachments: v.optional(v.array(attachmentInput)),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail, userName } = await requireUser(ctx);
    const threadId = await ctx.db.insert('threads', {
      userId,
      userEmail,
      userName,
      title: args.title,
      lastMessagePreview: args.content.slice(0, 120),
      messageCount: 1,
      updatedAt: args.createdAt,
    });
    const messageId = await ctx.db.insert('messages', {
      threadId,
      userId,
      userEmail,
      threadTitle: args.title,
      role: 'user',
      content: args.content,
      attachments: args.attachments,
      createdAt: args.createdAt,
    });
    return { threadId, messageId };
  },
});

export const appendMessage = mutation({
  args: {
    threadId: v.id('threads'),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    attachments: v.optional(v.array(attachmentInput)),
    mode: v.optional(v.union(v.literal('gemini'), v.literal('local-fallback'))),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread || thread.userId !== userId) {
      throw new Error('Thread not found');
    }
    const messageId = await ctx.db.insert('messages', {
      threadId: args.threadId,
      userId,
      userEmail,
      threadTitle: thread.title,
      role: args.role,
      content: args.content,
      attachments: args.attachments,
      mode: args.mode,
      createdAt: args.createdAt,
    });
    await ctx.db.patch(args.threadId, {
      lastMessagePreview: args.content.slice(0, 120) || thread.lastMessagePreview,
      messageCount: thread.messageCount + 1,
      updatedAt: args.createdAt,
    });
    return messageId;
  },
});

export const updateMessageContent = mutation({
  args: {
    messageId: v.id('messages'),
    content: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const msg = await ctx.db.get(args.messageId);
    if (!msg || msg.userId !== userId) return;
    await ctx.db.patch(args.messageId, { content: args.content });
    await ctx.db.patch(msg.threadId, {
      lastMessagePreview: args.content.slice(0, 120),
      updatedAt: args.updatedAt,
    });
  },
});

export const truncateThreadAfterMessage = mutation({
  args: {
    threadId: v.id('threads'),
    keepCount: v.number(),
    updatedLastContent: v.optional(v.object({ messageId: v.id('messages'), content: v.string() })),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread || thread.userId !== userId) return;

    const msgs = await ctx.db
      .query('messages')
      .withIndex('by_thread', (q) => q.eq('threadId', args.threadId))
      .collect();
    msgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const toDelete = msgs.slice(args.keepCount);
    for (const m of toDelete) {
      await ctx.db.delete(m._id);
    }

    if (args.updatedLastContent) {
      await ctx.db.patch(args.updatedLastContent.messageId, {
        content: args.updatedLastContent.content,
      });
    }

    const now = new Date().toISOString();
    await ctx.db.patch(args.threadId, {
      messageCount: Math.max(0, args.keepCount),
      updatedAt: now,
    });
  },
});

export const deleteThread = mutation({
  args: { threadId: v.id('threads') },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const thread = await ctx.db.get(args.threadId);
    if (!thread || thread.userId !== userId) return;
    const msgs = await ctx.db
      .query('messages')
      .withIndex('by_thread', (q) => q.eq('threadId', args.threadId))
      .collect();
    for (const m of msgs) {
      await ctx.db.delete(m._id);
    }
    await ctx.db.delete(args.threadId);
  },
});

export const clearAllThreads = mutation({
  args: {},
  handler: async (ctx) => {
    const { userId } = await requireUser(ctx);
    const threads = await ctx.db
      .query('threads')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    for (const t of threads) {
      await ctx.db.delete(t._id);
    }
    const msgs = await ctx.db
      .query('messages')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    for (const m of msgs) {
      await ctx.db.delete(m._id);
    }
  },
});

export const createNote = mutation({
  args: {
    title: v.string(),
    subject: v.string(),
    content: v.string(),
    chunks: v.array(
      v.object({
        id: v.number(),
        heading: v.string(),
        text: v.string(),
        charStart: v.number(),
        charEnd: v.number(),
      })
    ),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    return await ctx.db.insert('notes', {
      userId,
      userEmail,
      title: args.title,
      subject: args.subject,
      content: args.content,
      chunks: args.chunks,
      updatedAt: args.updatedAt,
    });
  },
});

export const seedSampleNotes = mutation({
  args: {
    notes: v.array(
      v.object({
        title: v.string(),
        subject: v.string(),
        content: v.string(),
        chunks: v.array(
          v.object({
            id: v.number(),
            heading: v.string(),
            text: v.string(),
            charStart: v.number(),
            charEnd: v.number(),
          })
        ),
        updatedAt: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    const existing = await ctx.db
      .query('notes')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first();
    if (existing) return;
    for (const n of args.notes) {
      await ctx.db.insert('notes', {
        userId,
        userEmail,
        title: n.title,
        subject: n.subject,
        content: n.content,
        chunks: n.chunks,
        updatedAt: n.updatedAt,
      });
    }
  },
});

export const updateNote = mutation({
  args: {
    noteId: v.id('notes'),
    title: v.string(),
    subject: v.string(),
    content: v.string(),
    chunks: v.array(
      v.object({
        id: v.number(),
        heading: v.string(),
        text: v.string(),
        charStart: v.number(),
        charEnd: v.number(),
      })
    ),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const note = await ctx.db.get(args.noteId);
    if (!note || note.userId !== userId) return;
    await ctx.db.patch(args.noteId, {
      title: args.title,
      subject: args.subject,
      content: args.content,
      chunks: args.chunks,
      updatedAt: args.updatedAt,
    });
  },
});

export const deleteNote = mutation({
  args: { noteId: v.id('notes') },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const note = await ctx.db.get(args.noteId);
    if (!note || note.userId !== userId) return;
    await ctx.db.delete(args.noteId);

    const nms = await ctx.db
      .query('noteMessages')
      .withIndex('by_user_note', (q) => q.eq('userId', userId).eq('noteId', args.noteId))
      .collect();
    for (const nm of nms) await ctx.db.delete(nm._id);

    const qzs = await ctx.db
      .query('quizzes')
      .withIndex('by_user_note', (q) => q.eq('userId', userId).eq('noteId', args.noteId))
      .collect();
    for (const qz of qzs) await ctx.db.delete(qz._id);
  },
});

export const addNoteMessage = mutation({
  args: {
    noteId: v.string(),
    noteTitle: v.string(),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    grounded: v.optional(v.boolean()),
    ungroundedFallback: v.optional(v.boolean()),
    mode: v.optional(v.union(v.literal('gemini'), v.literal('local-fallback'))),
    answerStyle: v.optional(v.string()),
    citations: v.optional(v.array(v.object({ id: v.number(), quote: v.string() }))),
    retrieved: v.optional(
      v.array(
        v.object({
          id: v.number(),
          heading: v.string(),
          text: v.string(),
          bm25Score: v.number(),
          cosineScore: v.number(),
          coverageScore: v.number(),
          combinedScore: v.number(),
          matchedTerms: v.array(v.string()),
        })
      )
    ),
    followUps: v.optional(v.array(v.string())),
    createdAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    return await ctx.db.insert('noteMessages', {
      userId,
      userEmail,
      ...args,
    });
  },
});

export const clearNoteMessages = mutation({
  args: { noteId: v.string() },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const rows = await ctx.db
      .query('noteMessages')
      .withIndex('by_user_note', (q) => q.eq('userId', userId).eq('noteId', args.noteId))
      .collect();
    for (const r of rows) await ctx.db.delete(r._id);
  },
});

export const saveQuiz = mutation({
  args: {
    noteId: v.string(),
    noteTitle: v.string(),
    cards: v.array(
      v.object({
        question: v.string(),
        answer: v.string(),
        passageId: v.number(),
        hint: v.optional(v.string()),
      })
    ),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    const existing = await ctx.db
      .query('quizzes')
      .withIndex('by_user_note', (q) => q.eq('userId', userId).eq('noteId', args.noteId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        cards: args.cards,
        noteTitle: args.noteTitle,
        updatedAt: args.updatedAt,
      });
    } else {
      await ctx.db.insert('quizzes', {
        userId,
        userEmail,
        noteId: args.noteId,
        noteTitle: args.noteTitle,
        cards: args.cards,
        updatedAt: args.updatedAt,
      });
    }
  },
});

export const toggleBookmark = mutation({
  args: {
    noteId: v.string(),
    noteTitle: v.string(),
    question: v.string(),
    answer: v.string(),
    citations: v.array(v.object({ id: v.number(), quote: v.string() })),
    savedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    const all = await ctx.db
      .query('bookmarks')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    const match = all.find(
      (b) =>
        b.noteId === args.noteId &&
        b.question.trim() === args.question.trim() &&
        b.answer.trim() === args.answer.trim()
    );
    if (match) {
      await ctx.db.delete(match._id);
      return { saved: false };
    }
    await ctx.db.insert('bookmarks', {
      userId,
      userEmail,
      ...args,
    });
    return { saved: true };
  },
});

export const deleteBookmark = mutation({
  args: { bookmarkId: v.id('bookmarks') },
  handler: async (ctx, args) => {
    const { userId } = await requireUser(ctx);
    const row = await ctx.db.get(args.bookmarkId);
    if (!row || row.userId !== userId) return;
    await ctx.db.delete(args.bookmarkId);
  },
});

export const saveUserSettings = mutation({
  args: {
    model: v.string(),
    answerStyle: v.string(),
    theme: v.string(),
    customInstructions: v.string(),
    enterToSend: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { userId, userEmail } = await requireUser(ctx);
    const existing = await ctx.db
      .query('userSettings')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, args);
    } else {
      await ctx.db.insert('userSettings', {
        userId,
        userEmail,
        ...args,
      });
    }
  },
});
