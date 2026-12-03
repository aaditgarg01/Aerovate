import { createAuthClient } from '@neon/auth';
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters';

// Neon Auth (Neon Console -> your project -> Auth -> Configuration -> Auth URL).
// Users and sessions live in your own Neon database, in the neon_auth schema.
const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;

if (!authUrl) {
  console.warn('[auth] VITE_NEON_AUTH_URL is not set. The Certificates section cannot sign anyone in until you add it to .env.');
}

export const authClient = createAuthClient(authUrl || 'http://localhost/auth', {
  // The site and the Neon Auth URL are different origins, so the session cookie must be sent cross-origin.
  adapter: BetterAuthReactAdapter({ fetchOptions: { credentials: 'include' } }),
});
