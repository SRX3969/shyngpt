import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
import { vGoogleProfile } from '@convex-dev/auth/methods/google/server';

export const createUserPassword = internalMutation({
  args: {
    method: v.object({
      name: v.literal('usernamePassword'),
    }),
    profile: v.object({
      username: v.string(),
    }),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('users')
      .withIndex('by_username', (q) => q.eq('username', args.profile.username))
      .first();
    if (existing) return existing._id;

    return await ctx.db.insert('users', {
      name: args.profile.username,
      username: args.profile.username,
      email: `${args.profile.username}@shyngpt.local`,
    });
  },
});

export const createUserGoogle = internalMutation({
  args: {
    method: v.object({
      name: v.literal('google'),
    }),
    profile: vGoogleProfile,
  },
  handler: async (ctx, args) => {
    if (args.profile.emailVerified && args.profile.email) {
      const existing = await ctx.db
        .query('users')
        .withIndex('by_email', (q) => q.eq('email', args.profile.email))
        .first();
      if (existing) {
        return existing._id;
      }
    }

    return await ctx.db.insert('users', {
      name: args.profile.name || args.profile.email?.split('@')[0] || 'Google User',
      email: args.profile.email,
      image: args.profile.picture,
    });
  },
});
