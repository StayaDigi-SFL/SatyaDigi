import { createAuthClient } from '@neon/auth';

/**
 * Create a Neon Managed Better Auth client for the configured branch.
 * Reads NEON_AUTH_BASE_URL from the environment by default.
 */
export function createNeonAuthClient(baseUrl = process.env.NEON_AUTH_BASE_URL) {
  if (!baseUrl) {
    throw new Error('NEON_AUTH_BASE_URL environment variable is not set.');
  }
  return createAuthClient(baseUrl);
}

/**
 * Sign up a user with email, password, and display name.
 * Optionally accepts fetchOptions (e.g., onResponse to capture session cookies in Node).
 */
export async function signUpWithEmail(authClient, { email, password, name }, fetchOptions) {
  return authClient.signUp.email({ email, password, name }, fetchOptions ? { fetchOptions } : undefined);
}

/**
 * Read the current authenticated user from the active session.
 */
export async function getCurrentUser(authClient, fetchOptions) {
  const { data, error } = await authClient.getSession(fetchOptions ? { fetchOptions } : undefined);
  if (error) {
    return { user: null, error };
  }
  return { user: data?.user ?? null, error: null };
}
