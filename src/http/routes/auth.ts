import crypto from 'node:crypto';
import express, { Router, type Request } from 'express';
import {
  clearSessionCookies,
  readCookie,
  SESSION_COOKIE,
  sessionCookies,
} from '../../security/access.js';
import {
  InvalidCredentialsError,
  LoginThrottledError,
  NoMembershipError,
  normalizeEmail,
} from '../../security/identity.js';
import { passwordProblem } from '../../security/passwords.js';
import { signupAllowed } from '../../security/runtimeGuard.js';
import { loginHtml, signupHtml, forgotPasswordHtml } from '../../dashboard/authPages.js';
import type { RouteContext } from '../context.js';

const LOGIN_ERRORS = new Set(['throttled', 'invalid', 'disabled']);
const LOGIN_MESSAGES = new Set(['registered', 'password_changed']);

function knownCode(value: unknown, allowed: Set<string>): string | undefined {
  return typeof value === 'string' && allowed.has(value) ? value : undefined;
}

/** Browser sign-in, registration, password recovery, and sessions (R11). */
export function authRoutes(ctx: RouteContext): Router {
  const router = Router();
  const { sessions, secureCookies, apiOrigins, withTenantApp, rootApp, createTenant } = ctx;
  const sameOrigin = (req: Request): boolean => {
    const origin = req.headers.origin;
    return !origin || apiOrigins.has(origin);
  };
  // Self-service sign-up creates a new workspace per sign-up, so it only exists in
  // multi-tenant mode and is off in production unless SIGNUP_ENABLED=true.
  const signupOpen = signupAllowed(ctx.runtime);

  router.get('/auth/login', (req, res) => {
    res.type('html').send(
      // Only known codes: arbitrary query text would let anyone put their own wording
      // (e.g. phishing instructions) on the real sign-in page.
      loginHtml({
        error: knownCode(req.query.error, LOGIN_ERRORS),
        message: knownCode(req.query.message, LOGIN_MESSAGES),
        signupEnabled: signupOpen,
      }),
    );
  });

  router.post('/auth/login', express.urlencoded({ extended: false, limit: '10kb' }), async (req, res) => {
    // Login CSRF: only this site's own form may sign a browser in.
    if (!sameOrigin(req)) return res.status(403).type('text').send('origin not allowed');
    try {
      const issued = await sessions.login({
        email: String(req.body?.email ?? ''),
        password: String(req.body?.password ?? ''),
        ip: req.ip ?? 'unknown',
        userAgent: req.headers['user-agent'],
      });
      res.setHeader('set-cookie', sessionCookies(issued, { secure: secureCookies, maxAgeSeconds: 12 * 60 * 60 }));
      await withTenantApp(issued.auth.tenantId, (target) =>
        target.operations?.recordAudit({
          actorId: `user:${issued.auth.userId}`,
          action: 'auth.signed_in',
          resourceType: 'session',
          detail: { ip: req.ip },
        }),
      ).catch(() => undefined);
      res.redirect(303, '/ops');
    } catch (err) {
      if (err instanceof LoginThrottledError) {
        res.setHeader('retry-after', String(err.retryAfterSeconds));
        return res.status(429).type('html').send(loginHtml({ error: 'throttled', signupEnabled: signupOpen }));
      }
      if (err instanceof InvalidCredentialsError || err instanceof NoMembershipError) {
        return res.status(401).type('html').send(loginHtml({ error: 'invalid', signupEnabled: signupOpen }));
      }
      throw err;
    }
  });

  router.use('/auth/signup', (_req, res, next) => {
    if (signupOpen) return next();
    res.status(404).type('text').send('not found');
  });

  router.get('/auth/signup', (req, res) => {
    res.type('html').send(
      signupHtml({
        error: typeof req.query.error === 'string' ? req.query.error : undefined,
      }),
    );
  });

  router.post('/auth/signup', express.urlencoded({ extended: false, limit: '10kb' }), async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).type('text').send('origin not allowed');

    const email = normalizeEmail(String(req.body?.email ?? ''));
    const password = String(req.body?.password ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');
    const workspaceName = String(req.body?.workspaceName ?? '').trim();

    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) {
      return res.status(400).type('html').send(
        signupHtml({ error: 'Please enter a valid work email address.', email, workspaceName }),
      );
    }

    if (password !== confirmPassword) {
      return res.status(400).type('html').send(
        signupHtml({ error: 'Passwords do not match.', email, workspaceName }),
      );
    }

    const problem = passwordProblem(password);
    if (problem) {
      return res.status(400).type('html').send(
        signupHtml({ error: problem, email, workspaceName }),
      );
    }

    // Refuse every existing user, including invited members without a password yet:
    // otherwise the first person to sign up with an invited address takes that account
    // over, along with the workspace membership it was invited into.
    const existingUser = await sessions.store.userByEmail(email);
    if (existingUser) {
      return res.status(409).type('html').send(
        signupHtml({ error: 'An account with this email already exists. Please sign in.', email, workspaceName }),
      );
    }

    try {
      // A sign-up always gets its own new workspace; it must never be made owner of the
      // existing (root) workspace.
      let tenantId: string = crypto.randomUUID();
      if (createTenant) {
        const orgName = workspaceName || `${email.split('@')[0]} Workspace`;
        const baseSlug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
        const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
        const newTenant = await createTenant(slug, orgName);
        tenantId = newTenant.id;
      }

      const issued = await sessions.register({
        email,
        password,
        tenantId,
        role: 'owner',
        ip: req.ip ?? 'unknown',
        userAgent: req.headers['user-agent'],
      });

      res.setHeader('set-cookie', sessionCookies(issued, { secure: secureCookies, maxAgeSeconds: 12 * 60 * 60 }));
      await withTenantApp(issued.auth.tenantId, (target) =>
        target.operations?.recordAudit({
          actorId: `user:${issued.auth.userId}`,
          action: 'auth.signed_up',
          resourceType: 'user',
          resourceId: issued.auth.userId,
          detail: { email: issued.auth.email, ip: req.ip },
        }),
      ).catch(() => undefined);

      if (req.accepts('json') && !req.accepts('html')) {
        return res.status(201).json({ ok: true, tenantId: issued.auth.tenantId, userId: issued.auth.userId });
      }

      res.redirect(303, '/');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      res.status(400).type('html').send(signupHtml({ error: msg, email, workspaceName }));
    }
  });

  router.get('/auth/forgot-password', (req, res) => {
    res.type('html').send(
      forgotPasswordHtml({
        sent: req.query.sent === '1',
        error: typeof req.query.error === 'string' ? req.query.error : undefined,
      }),
    );
  });

  router.post('/auth/forgot-password', express.urlencoded({ extended: false, limit: '10kb' }), async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).type('text').send('origin not allowed');

    const email = normalizeEmail(String(req.body?.email ?? ''));
    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) {
      return res.status(400).type('html').send(
        forgotPasswordHtml({ error: 'Please enter a valid work email address.' }),
      );
    }

    const user = await sessions.store.userByEmail(email);
    if (user) {
      await rootApp.operations?.recordAudit({
        actorId: `user:${user.id}`,
        action: 'auth.forgot_password_requested',
        resourceType: 'user',
        resourceId: user.id,
        detail: { email, ip: req.ip },
      }).catch(() => undefined);
    }

    if (req.accepts('json') && !req.accepts('html')) {
      return res.json({
        ok: true,
        message:
          'Your request has been recorded. Password reset emails are not sent yet: please ask your workspace owner or server administrator to reset your password.',
      });
    }

    res.redirect(303, '/auth/forgot-password?sent=1');
  });

  router.post('/auth/logout', async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).type('text').send('origin not allowed');
    await sessions.logout(readCookie(req.headers.cookie, SESSION_COOKIE) ?? '');
    res.setHeader('set-cookie', clearSessionCookies(secureCookies));
    res.redirect(303, '/auth/login');
  });

  return router;
}
