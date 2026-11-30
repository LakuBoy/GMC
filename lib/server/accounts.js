// Sign-in needs only the provider's name and the person's id there. We never call Google's APIs on
// anyone's behalf, so its tokens are not saved. No imports, so this is easy to test.
// If a feature ever needs a token, update pages/privacy.js in the same change.
export function withoutTokens(adapter) {
  return {
    ...adapter,
    linkAccount: ({ userId, provider, type, providerAccountId }) => adapter.linkAccount({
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
    }),
  };
}
