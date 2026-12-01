import type { SessionUser } from '../lib/types';

declare module 'next-auth' {
  interface Session {
    user: SessionUser;
  }
}
