// Sign-in needs only the provider's name and the person's id there. We never call Google's APIs on
// anyone's behalf, so its tokens are not saved. No imports, so this is easy to test.
// If a feature ever needs a token, update pages/privacy.tsx in the same change.
// (Type imports disappear when the code is built, so there are still no imports to run.)
import type { Adapter, AdapterAccount } from 'next-auth/adapters';

export function withoutTokens<T extends { linkAccount?: Adapter['linkAccount'] }>(adapter: T) {
  return {
    ...adapter,
    linkAccount: ({ userId, provider, type, providerAccountId }: AdapterAccount) => adapter.linkAccount!({
      userId,
      provider,
      type,
      providerAccountId,
      access_token: null,
      refresh_token: null,
      id_token: null,
      expires_at: null,
      scope: null,
      session_state: null,
      token_type: null,
    } as unknown as AdapterAccount),
  };
}
