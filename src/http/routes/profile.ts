import { Router } from 'express';
import type { RouteContext } from '../context.js';
import { requireRole, type AuthContext } from '../../security/access.js';
import { InvalidCredentialsError } from '../../security/identity.js';
import { passwordProblem } from '../../security/passwords.js';

/** User profile details, password updates, and session management. */
export function profileRoutes(ctx: RouteContext): Router {
  const router = Router();
  const { app, sessions } = ctx;

  router.get('/api/profile', async (_req, res) => {
    const auth = res.locals.auth as AuthContext;
    let userRecord = auth.userId ? await sessions.store.userById(auth.userId) : undefined;
    if (!userRecord && auth.via === 'local') {
      userRecord = { id: 'local-owner', email: auth.email ?? 'local@localhost' };
    }
    res.json({
      user: userRecord ? { id: userRecord.id, email: userRecord.email } : null,
      role: auth.role,
      tenantId: auth.tenantId,
      via: auth.via,
      actorId: auth.actorId,
    });
  });

  router.post('/api/profile/change-password', requireRole('viewer'), async (req, res) => {
    const auth = res.locals.auth as AuthContext;
    if (auth.via !== 'session' || !auth.userId) {
      return res.status(400).json({ error: 'browser_session_required' });
    }
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'current_and_new_password_required' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'passwords_do_not_match' });
    }
    const problem = passwordProblem(newPassword);
    if (problem) {
      return res.status(400).json({ error: 'weak_password', detail: problem });
    }

    try {
      await sessions.changePassword({
        userId: auth.userId,
        currentPassword,
        newPassword,
        currentSessionHash: auth.sessionHash,
      });

      await app.operations?.recordAudit({
        actorId: auth.actorId,
        action: 'user.password_changed',
        resourceType: 'user',
        resourceId: auth.userId,
        detail: { email: auth.email },
      });

      res.json({ ok: true, message: 'Password updated successfully' });
    } catch (err) {
      if (err instanceof InvalidCredentialsError) {
        return res.status(400).json({ error: 'current_password_incorrect' });
      }
      throw err;
    }
  });

  router.post('/api/profile/revoke-other-sessions', requireRole('viewer'), async (_req, res) => {
    const auth = res.locals.auth as AuthContext;
    if (auth.via !== 'session' || !auth.userId || !auth.sessionHash) {
      return res.status(400).json({ error: 'browser_session_required' });
    }

    const count = await sessions.revokeOtherSessions(auth.userId, auth.sessionHash);

    await app.operations?.recordAudit({
      actorId: auth.actorId,
      action: 'user.other_sessions_revoked',
      resourceType: 'session',
      resourceId: auth.userId,
      detail: { revokedCount: count },
    });

    res.json({ ok: true, revokedCount: count });
  });

  return router;
}
