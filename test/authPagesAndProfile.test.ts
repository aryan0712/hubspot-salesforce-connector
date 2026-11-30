import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp, type App } from '../src/app.js';
import { buildHttpApp, type HttpApp } from '../src/httpApp.js';
import {
  InMemoryIdentityStore,
  LocalPasswordProvider,
  SessionService,
} from '../src/security/identity.js';
import { TenantApps } from '../src/tenancy.js';
import type { RuntimePolicy } from '../src/security/runtimeGuard.js';

const TENANT = '00000000-0000-4000-8000-00000000000a';
const PASSWORD = 'correct horse battery staple';

const runtime: RuntimePolicy = {
  production: false,
  authRequired: true,
  demoRoutes: false,
  publicBaseUrl: 'http://localhost:3000',
  multiTenant: true,
};

let app: App;
let http: HttpApp;
let store: InMemoryIdentityStore;
let sessions: SessionService;
let listener: Server;
let base: string;

beforeAll(async () => {
  app = await createApp({ mock: true });
  store = new InMemoryIdentityStore();
  sessions = new SessionService(store, new LocalPasswordProvider(store));
  http = await buildHttpApp(app, {
    runtime,
    sessions,
    tenants: new TenantApps(async () => app),
  });
  listener = http.server.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => listener.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`;

  await sessions.addMember({
    tenantId: TENANT,
    email: 'user@example.com',
    role: 'admin',
    password: PASSWORD,
  });
});

afterAll(async () => {
  listener.closeAllConnections();
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  await http.stopBackground();
});

beforeEach(() => {
  vi.restoreAllMocks();
});

interface Browser {
  cookies: Map<string, string>;
  csrf(): string;
  fetch(path: string, init?: RequestInit & { csrf?: boolean }): Promise<Response>;
}

function browser(): Browser {
  const cookies = new Map<string, string>();
  return {
    cookies,
    csrf: () => decodeURIComponent(cookies.get('crm_csrf') ?? ''),
    async fetch(path, init = {}) {
      const headers = new Headers(init.headers);
      if (cookies.size) headers.set('cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '));
      if (init.csrf && cookies.has('crm_csrf')) headers.set('x-csrf-token', decodeURIComponent(cookies.get('crm_csrf')!));
      const response = await fetch(`${base}${path}`, { ...init, headers, redirect: 'manual' });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(';');
        const [key, ...value] = pair!.split('=');
        if (/Max-Age=0/.test(cookie)) cookies.delete(key!);
        else cookies.set(key!, value.join('='));
      }
      return response;
    },
  };
}

async function signIn(email: string, password = PASSWORD): Promise<{ b: Browser; response: Response }> {
  const b = browser();
  const response = await b.fetch('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email, password }).toString(),
  });
  return { b, response };
}

const json = { 'content-type': 'application/json' };

describe('Sign up and authentication flows', () => {
  it('GET /auth/signup renders signup HTML page with form and inputs', async () => {
    const res = await fetch(`${base}/auth/signup`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Create your account');
    expect(html).toContain('action="/auth/signup"');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain('name="confirmPassword"');
  });

  it('POST /auth/signup rejects invalid emails', async () => {
    const b = browser();
    const res = await b.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'invalid-email',
        password: 'validpassword123',
        confirmPassword: 'validpassword123',
      }).toString(),
    });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('valid work email');
  });

  it('POST /auth/signup rejects mismatched passwords', async () => {
    const b = browser();
    const res = await b.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'newuser@example.com',
        password: 'validpassword123',
        confirmPassword: 'differentpassword123',
      }).toString(),
    });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('Passwords do not match');
  });

  it('POST /auth/signup rejects passwords under 12 characters', async () => {
    const b = browser();
    const res = await b.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'newuser@example.com',
        password: 'short',
        confirmPassword: 'short',
      }).toString(),
    });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('12 characters');
  });

  it('POST /auth/signup successfully registers a new user, sets cookies, and redirects', async () => {
    const b = browser();
    const res = await b.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'registered@example.com',
        workspaceName: 'Acme Sync Org',
        password: 'secure-passphrase-2026',
        confirmPassword: 'secure-passphrase-2026',
      }).toString(),
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/');

    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith('crm_session='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('crm_csrf='))).toBe(true);

    const sessionRes = await b.fetch('/api/session');
    expect(sessionRes.status).toBe(200);
    const session = (await sessionRes.json()) as { email: string; role: string };
    expect(session.email).toBe('registered@example.com');
    expect(session.role).toBe('owner');
  });

  it('POST /auth/signup rejects registration if email already exists', async () => {
    const b = browser();
    const res = await b.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'user@example.com',
        password: 'another-secure-password-123',
        confirmPassword: 'another-secure-password-123',
      }).toString(),
    });
    expect(res.status).toBe(409);
    const html = await res.text();
    expect(html).toContain('already exists');
  });

  it('POST /auth/signup cannot claim an invited member who has no password yet', async () => {
    await sessions.addMember({ tenantId: TENANT, email: 'invited@example.com', role: 'admin' });
    const b = browser();
    const res = await b.fetch('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'invited@example.com',
        password: 'attacker-chosen-password',
        confirmPassword: 'attacker-chosen-password',
      }).toString(),
    });
    expect(res.status).toBe(409);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('crm_session='))).toBe(false);
    const user = await store.userByEmail('invited@example.com');
    expect(user?.passwordHash).toBeFalsy();
    await expect(
      sessions.login({ email: 'invited@example.com', password: 'attacker-chosen-password', ip: '127.0.0.1' }),
    ).rejects.toThrow();
  });

  it('GET /auth/login ignores free-text error/message query strings', async () => {
    const res = await fetch(`${base}/auth/login?error=${encodeURIComponent('Call +1-555 to restore access')}`);
    expect(await res.text()).not.toContain('Call +1-555');
  });

  it('GET and POST /auth/forgot-password handles password reset requests', async () => {
    const getRes = await fetch(`${base}/auth/forgot-password`);
    expect(getRes.status).toBe(200);
    expect(await getRes.text()).toContain('Reset your password');

    const b = browser();
    const postRes = await b.fetch('/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'user@example.com' }).toString(),
    });
    expect(postRes.status).toBe(303);
    expect(postRes.headers.get('location')).toBe('/auth/forgot-password?sent=1');

    const sentPage = await fetch(`${base}/auth/forgot-password?sent=1`);
    expect(await sentPage.text()).toContain('Password reset emails are not sent yet');
  });
});

describe('User Profile and Account management', () => {
  it('GET /profile redirects unauthenticated users to /auth/login', async () => {
    const res = await fetch(`${base}/profile`, { redirect: 'manual' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/auth/login?returnTo=/profile');
  });

  it('GET /profile serves profile HTML page for authenticated users', async () => {
    const { b } = await signIn('user@example.com');
    const res = await b.fetch('/profile');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('User Profile');
    expect(html).toContain('Personal Identity');
    expect(html).toContain('Workspace Memberships');
    expect(html).toContain('Change Password');
    expect(html).toContain('Session &amp; Access');
  });

  it('GET /api/profile returns profile information for the signed-in user', async () => {
    const { b } = await signIn('user@example.com');
    const res = await b.fetch('/api/profile');
    expect(res.status).toBe(200);
    const profile = (await res.json()) as { user: { email: string }; role: string; tenantId: string; via: string };
    expect(profile.user.email).toBe('user@example.com');
    expect(profile.role).toBe('admin');
    expect(profile.tenantId).toBe(TENANT);
    expect(profile.via).toBe('session');
  });

  it('POST /api/profile/change-password validates current password and updates password', async () => {
    const other = await signIn('user@example.com');
    const { b } = await signIn('user@example.com');

    // Wrong current password
    const wrongRes = await b.fetch('/api/profile/change-password', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        currentPassword: 'wrong-current-password',
        newPassword: 'new-valid-passphrase-2026',
        confirmPassword: 'new-valid-passphrase-2026',
      }),
      csrf: true,
    });
    expect(wrongRes.status).toBe(400);
    expect(await wrongRes.json()).toMatchObject({ error: 'current_password_incorrect' });

    // Weak new password
    const weakRes = await b.fetch('/api/profile/change-password', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        currentPassword: PASSWORD,
        newPassword: 'short',
        confirmPassword: 'short',
      }),
      csrf: true,
    });
    expect(weakRes.status).toBe(400);
    expect(await weakRes.json()).toMatchObject({ error: 'weak_password' });

    // Passwords mismatch
    const mismatchRes = await b.fetch('/api/profile/change-password', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        currentPassword: PASSWORD,
        newPassword: 'new-valid-passphrase-2026',
        confirmPassword: 'different-passphrase-2026',
      }),
      csrf: true,
    });
    expect(mismatchRes.status).toBe(400);
    expect(await mismatchRes.json()).toMatchObject({ error: 'passwords_do_not_match' });

    // Valid change
    const validRes = await b.fetch('/api/profile/change-password', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        currentPassword: PASSWORD,
        newPassword: 'new-valid-passphrase-2026',
        confirmPassword: 'new-valid-passphrase-2026',
      }),
      csrf: true,
    });
    expect(validRes.status).toBe(200);
    expect(await validRes.json()).toMatchObject({ ok: true });

    // The changing session survives; every other session of the user is revoked.
    expect((await b.fetch('/api/session')).status).toBe(200);
    expect((await other.b.fetch('/api/session')).status).toBe(401);

    // Verify signing in with the NEW password works
    const newLogin = await signIn('user@example.com', 'new-valid-passphrase-2026');
    expect(newLogin.response.status).toBe(303);

    // Verify signing in with the OLD password fails
    const oldLogin = await signIn('user@example.com', PASSWORD);
    expect(oldLogin.response.status).toBe(401);
  });

  it('POST /api/profile/revoke-other-sessions revokes other sessions while keeping current session', async () => {
    // Sign in twice to establish two active sessions
    const session1 = await signIn('user@example.com', 'new-valid-passphrase-2026');
    const session2 = await signIn('user@example.com', 'new-valid-passphrase-2026');

    // Both sessions are currently valid
    expect((await session1.b.fetch('/api/profile')).status).toBe(200);
    expect((await session2.b.fetch('/api/profile')).status).toBe(200);

    // Session 2 revokes other sessions
    const revokeRes = await session2.b.fetch('/api/profile/revoke-other-sessions', {
      method: 'POST',
      headers: json,
      csrf: true,
    });
    expect(revokeRes.status).toBe(200);
    const result = (await revokeRes.json()) as { ok: boolean; revokedCount: number };
    expect(result.ok).toBe(true);
    expect(result.revokedCount).toBeGreaterThanOrEqual(1);

    // Session 2 is STILL active
    expect((await session2.b.fetch('/api/profile')).status).toBe(200);

    // Session 1 is NOW revoked (401)
    expect((await session1.b.fetch('/api/profile')).status).toBe(401);
  });
});
