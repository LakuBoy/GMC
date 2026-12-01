// Sign-in setup (Auth.js / NextAuth 4). Sessions are stored in our database.
import PostgresAdapter from '@auth/pg-adapter';
import type { NextAuthOptions } from 'next-auth';
import type { Adapter } from 'next-auth/adapters';
import GoogleProvider from 'next-auth/providers/google';
import type { Provider } from 'next-auth/providers/index';
import type { SessionUser } from '../types';
import { publicName } from '../community';
import { withoutTokens } from './accounts';
import { isAdminEmail } from './admin-rules';
import { adapterClient, sql } from './db';

const dev = process.env.NODE_ENV === 'development';

// Email sign-in links. In development the link is printed to the server log.
// There is no sending service yet, so this is off in production: a link there must never be logged.
// Written out by hand because next-auth's own email provider requires nodemailer, which we do not use.
const devEmail = {
  id: 'email',
  type: 'email',
  name: 'Email',
  maxAge: 15 * 60,
  options: {},
  async sendVerificationRequest({ identifier, url }: { identifier: string; url: string }) {
    console.log(`\n[sign-in link for ${identifier}] (development only, valid 15 minutes)\n${url}\n`);
  },
};

const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  ? GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET })
  : null;

export const authOptions: NextAuthOptions = {
  // @auth/pg-adapter is typed for Auth.js, but the same functions are what NextAuth 4 calls.
  adapter: withoutTokens(PostgresAdapter(adapterClient) as unknown as Adapter) as Adapter,
  providers: [google, dev ? devEmail : null].filter(Boolean) as unknown as Provider[],
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: 'database' },
  pages: { signIn: '/signin', verifyRequest: '/signin?sent=1', error: '/signin' },
  callbacks: {
    // Send the browser only what it needs.
    async session({ session, user }) {
      const [row] = await sql`select name, display_name from users where id = ${user.id}`;
      const me: SessionUser = { id: Number(user.id), email: user.email!, name: publicName(row) };
      if (isAdminEmail(user.email)) me.admin = true; // only shows the menu link; the API checks again
      return { expires: session.expires, user: me };
    },
  },
};
