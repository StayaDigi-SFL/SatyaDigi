import { createNeonAuthClient, getCurrentUser, signUpWithEmail } from '../lib/neon-auth.mjs';

const authClient = createNeonAuthClient();

const uniqueId = Date.now();
const testUser = {
  name: 'Neon Auth Test User',
  email: `neon-auth-test-${uniqueId}@example.com`,
  password: `TestPass!${uniqueId}Aa`,
};

let sessionCookie = '';

const signUpResult = await signUpWithEmail(authClient, testUser, {
  onResponse(context) {
    const setCookie = context.response.headers.get('set-cookie');
    if (setCookie) {
      sessionCookie = setCookie
        .split(/,(?=\s*[^;]+=)/)
        .map((part) => part.split(';')[0].trim())
        .join('; ');
    }
  },
});

if (signUpResult.error) {
  console.error('Sign-up failed:', signUpResult.error.message || signUpResult.error);
  process.exit(1);
}

console.log('Signed up user:', {
  id: signUpResult.data?.user?.id,
  email: signUpResult.data?.user?.email,
  name: signUpResult.data?.user?.name,
});

const { user, error: sessionError } = await getCurrentUser(
  authClient,
  sessionCookie ? { headers: { cookie: sessionCookie } } : undefined,
);

if (sessionError || !user) {
  console.error('Failed to read current user back:', sessionError || 'No active user session');
  process.exit(1);
}

console.log('Read current user back:', {
  id: user.id,
  email: user.email,
  name: user.name,
});
