import { defineApp } from 'convex/server';
import auth from '@convex-dev/auth/convex.config';
import authPassword from '@convex-dev/auth/components/password/convex.config';
import authUsername from '@convex-dev/auth/components/username/convex.config';
import authGoogle from '@convex-dev/auth/components/google/convex.config';

const app = defineApp();
app.use(auth);
app.use(authPassword);
app.use(authUsername);
app.use(authGoogle, {
  httpPrefix: '/oauth/google',
  env: {
    CLIENT_ID: (app as any).env.AUTH_GOOGLE_CLIENT_ID,
    CLIENT_SECRET: (app as any).env.AUTH_GOOGLE_CLIENT_SECRET,
  },
});

export default app;
