import { dashboardHeader, dashboardShellCss } from './shell.js';
import { csrfFetchScript } from './csrf.js';

export function profileHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>crm-sync — User Profile</title>
  <style>
    ${dashboardShellCss}
    .profile-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
    }
    .profile-grid > .card {
      min-width: 0;
    }
    @media (max-width: 860px) {
      .profile-grid {
        grid-template-columns: 1fr;
      }
    }
    .profile-info-row {
      margin-bottom: 14px;
    }
    .profile-info-row:last-child {
      margin-bottom: 0;
    }
    .profile-label {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      margin-bottom: 4px;
    }
    .profile-value {
      font-size: 14px;
      color: var(--text);
      font-weight: 500;
      word-break: break-all;
      overflow-wrap: anywhere;
    }
    .mono {
      font-family: ui-monospace, Menlo, monospace;
      font-size: 12.5px;
      overflow-wrap: anywhere;
    }
    .profile-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: #e8f1fb;
      color: var(--blue);
    }
    .profile-badge.owner { background: #fdf1ee; color: var(--red); }
    .profile-badge.admin { background: #f0edfb; color: var(--purple); }
    .profile-badge.operator { background: #eaf6f4; color: var(--teal-dark); }
    .profile-badge.viewer { background: #f0f3f7; color: var(--text-2); }
    .form-group {
      margin-bottom: 14px;
    }
    .form-group:last-child {
      margin-bottom: 0;
    }
    .form-hint {
      display: block;
      margin-top: 4px;
      font-size: 11.5px;
      color: var(--muted);
    }
    .action-notice {
      padding: 10px 14px;
      border-radius: 6px;
      font-size: 13px;
      margin-bottom: 14px;
      line-height: 1.4;
    }
    .action-notice.error {
      background: #fdede8;
      border: 1px solid #f3d5cc;
      color: var(--red);
    }
    .action-notice.success {
      background: #eaf6f4;
      border: 1px solid #c2ece6;
      color: var(--teal-dark);
    }
    .table-actions {
      display: flex;
      justify-content: flex-end;
    }
  </style>
</head>
<body>
  ${dashboardHeader('profile')}

  <main class="page">
    <div class="page-heading">
      <div>
        <div class="eyebrow">Account &amp; Security</div>
        <h1>User Profile</h1>
        <p class="subcopy">Manage your personal credentials, workspace memberships, and active sessions.</p>
      </div>
      <div class="status-pill">
        <span class="status-dot" id="profile-dot"></span>
        <span id="profile-role-pill" class="profile-badge viewer">Checking session…</span>
      </div>
    </div>

    <div class="profile-grid">
      <!-- Card 1: Personal Identity -->
      <div class="card">
        <div class="card-head">
          <h2>Personal Identity</h2>
        </div>
        <div class="card-body">
          <div class="profile-info-row">
            <div class="profile-label">Email Address</div>
            <div class="profile-value" id="profile-email">—</div>
          </div>
          <div class="profile-info-row">
            <div class="profile-label">User ID</div>
            <div class="profile-value mono" id="profile-user-id">—</div>
          </div>
          <div class="profile-info-row">
            <div class="profile-label">Workspace Role</div>
            <div class="profile-value" id="profile-role-desc">—</div>
          </div>
          <div class="profile-info-row">
            <div class="profile-label">Authentication Method</div>
            <div class="profile-value" id="profile-auth-via">—</div>
          </div>
        </div>
      </div>

      <!-- Card 2: Workspace Memberships -->
      <div class="card">
        <div class="card-head">
          <h2>Workspace Memberships</h2>
        </div>
        <div class="card-body">
          <p class="subcopy" style="margin-top:0;margin-bottom:12px">All workspaces you have access to. Switch active workspace without re-authenticating.</p>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Workspace ID</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th style="text-align:right">Action</th>
                </tr>
              </thead>
              <tbody id="workspaces-table">
                <tr><td colspan="4" class="empty">Loading workspaces…</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Card 3: Security & Change Password -->
      <div class="card">
        <div class="card-head">
          <h2>Change Password</h2>
        </div>
        <div class="card-body">
          <div id="password-feedback" class="action-notice" hidden></div>
          <form id="change-password-form">
            <div class="form-group">
              <label for="current-password">Current Password</label>
              <input type="password" id="current-password" name="currentPassword" required autocomplete="current-password" />
            </div>
            <div class="form-group">
              <label for="new-password">New Password</label>
              <input type="password" id="new-password" name="newPassword" required minlength="12" autocomplete="new-password" />
              <small class="form-hint">At least 12 characters. Use a secure passphrase or password manager.</small>
            </div>
            <div class="form-group">
              <label for="confirm-password">Confirm New Password</label>
              <input type="password" id="confirm-password" name="confirmPassword" required minlength="12" autocomplete="new-password" />
            </div>
            <button type="submit" id="change-password-btn" style="margin-top:14px">Update Password</button>
          </form>
        </div>
      </div>

      <!-- Card 4: Session & Access Management -->
      <div class="card">
        <div class="card-head">
          <h2>Session &amp; Access</h2>
        </div>
        <div class="card-body">
          <p class="subcopy" style="margin-top:0">Manage your active browser session and signed-in devices.</p>
          <div id="session-feedback" class="action-notice" hidden style="margin-top:12px"></div>
          <div style="margin:16px 0">
            <div class="profile-info-row">
              <div class="profile-label">Current Device</div>
              <div class="profile-value" id="profile-user-agent">Browser Session</div>
            </div>
            <div class="profile-info-row">
              <div class="profile-label">Current Workspace Scope</div>
              <div class="profile-value mono" id="profile-tenant-id">—</div>
            </div>
          </div>
          <div class="toolbar" style="margin-top:20px">
            <button type="button" class="secondary" id="revoke-others-btn">Sign out of other devices</button>
            <form method="post" action="/auth/logout" style="margin:0">
              <button type="submit" class="danger">Sign out</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  </main>

  <script>${csrfFetchScript}
    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    // Mobile nav toggle
    const toggle = $('nav-menu-toggle');
    const header = document.querySelector('.app-header');
    if (toggle && header) {
      toggle.addEventListener('click', () => {
        const isOpen = header.classList.toggle('nav-open');
        toggle.setAttribute('aria-expanded', String(isOpen));
      });
    }

    async function loadProfile() {
      try {
        const [profileRes, sessionRes] = await Promise.all([
          fetch('/api/profile'),
          fetch('/api/session'),
        ]);

        if (profileRes.status === 401 || sessionRes.status === 401) {
          window.location.href = '/auth/login';
          return;
        }

        const profile = await profileRes.json();
        const session = await sessionRes.json();

        // Populate identity
        $('profile-email').textContent = profile.user?.email || session.email || 'local-owner';
        $('profile-user-id').textContent = profile.user?.id || session.actorId || 'local-owner';

        const role = profile.role || session.role || 'viewer';
        const rolePill = $('profile-role-pill');
        rolePill.textContent = role.toUpperCase();
        rolePill.className = 'profile-badge ' + role;

        const roleDescriptions = {
          owner: 'Owner — Full administrative, configuration, credential, and member access.',
          admin: 'Admin — Full configuration, mapping, sync, and execution access.',
          operator: 'Operator — Trigger and monitor migrations, replay sync jobs, and review conflicts.',
          viewer: 'Viewer — Read-only access to mappings, sync health, and operations.',
        };
        $('profile-role-desc').textContent = roleDescriptions[role] || role;
        $('profile-auth-via').textContent = session.via === 'local' ? 'Local development (AUTH_REQUIRED=false)' : 'Secure Browser Session';

        $('profile-tenant-id').textContent = session.tenantId || profile.tenant?.id || 'default';
        if (navigator && navigator.userAgent) {
          $('profile-user-agent').textContent = navigator.userAgent;
        }

        // Workspaces table
        const workspaces = session.workspaces || [];
        const currentTenant = session.tenantId;
        const tbody = $('workspaces-table');

        if (workspaces.length === 0) {
          tbody.innerHTML = '<tr><td class="mono">' + esc(currentTenant || 'local') + '</td><td><span class="profile-badge ' + esc(role) + '">' + esc(role) + '</span></td><td><span class="pill completed">Active</span></td><td style="text-align:right">-</td></tr>';
        } else {
          tbody.innerHTML = workspaces.map((ws) => {
            const isCurrent = ws.tenantId === currentTenant;
            return '<tr>' +
              '<td class="mono">' + esc(ws.tenantId) + '</td>' +
              '<td><span class="profile-badge ' + esc(ws.role) + '">' + esc(ws.role) + '</span></td>' +
              '<td>' + (isCurrent ? '<span class="pill completed">Active</span>' : '<span class="pill">Available</span>') + '</td>' +
              '<td style="text-align:right">' +
                (isCurrent
                  ? '<span class="muted" style="font-size:12px">Current</span>'
                  : '<button type="button" class="secondary" style="padding:4px 10px;font-size:12px" data-switch="' + esc(ws.tenantId) + '">Switch</button>') +
              '</td>' +
            '</tr>';
          }).join('');

          tbody.querySelectorAll('[data-switch]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const targetTenantId = btn.getAttribute('data-switch');
              btn.disabled = true;
              btn.textContent = 'Switching…';
              try {
                const res = await fetch('/api/session/workspace', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ tenantId: targetTenantId }),
                });
                if (res.ok) {
                  window.location.reload();
                } else {
                  const data = await res.json().catch(() => ({}));
                  alert('Failed to switch workspace: ' + (data.error || res.statusText));
                  btn.disabled = false;
                  btn.textContent = 'Switch';
                }
              } catch (err) {
                alert('Network error switching workspace.');
                btn.disabled = false;
                btn.textContent = 'Switch';
              }
            });
          });
        }
      } catch (_err) {
        // network or server error loading profile
      }
    }

    // Change password form
    const pwdForm = $('change-password-form');
    if (pwdForm) {
      pwdForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cur = $('current-password').value;
        const nxt = $('new-password').value;
        const cnf = $('confirm-password').value;
        const fb = $('password-feedback');
        const btn = $('change-password-btn');

        fb.hidden = true;

        if (nxt !== cnf) {
          fb.textContent = 'New passwords do not match.';
          fb.className = 'action-notice error';
          fb.hidden = false;
          return;
        }

        if (nxt.length < 12) {
          fb.textContent = 'New password must be at least 12 characters.';
          fb.className = 'action-notice error';
          fb.hidden = false;
          return;
        }

        btn.disabled = true;
        btn.textContent = 'Updating…';

        try {
          const res = await fetch('/api/profile/change-password', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ currentPassword: cur, newPassword: nxt, confirmPassword: cnf }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            fb.textContent = 'Password updated successfully!';
            fb.className = 'action-notice success';
            fb.hidden = false;
            pwdForm.reset();
          } else {
            fb.textContent = data.message || data.detail || data.error || 'Failed to update password.';
            fb.className = 'action-notice error';
            fb.hidden = false;
          }
        } catch (err) {
          fb.textContent = 'Network error updating password.';
          fb.className = 'action-notice error';
          fb.hidden = false;
        } finally {
          btn.disabled = false;
          btn.textContent = 'Update Password';
        }
      });
    }

    // Revoke other sessions
    const revokeBtn = $('revoke-others-btn');
    if (revokeBtn) {
      revokeBtn.addEventListener('click', async () => {
        const fb = $('session-feedback');
        fb.hidden = true;
        revokeBtn.disabled = true;
        revokeBtn.textContent = 'Revoking…';

        try {
          const res = await fetch('/api/profile/revoke-other-sessions', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            fb.textContent = 'Successfully revoked ' + (data.revokedCount ?? 0) + ' other session(s).';
            fb.className = 'action-notice success';
            fb.hidden = false;
          } else {
            fb.textContent = data.error || 'Failed to revoke other sessions.';
            fb.className = 'action-notice error';
            fb.hidden = false;
          }
        } catch (err) {
          fb.textContent = 'Network error revoking other sessions.';
          fb.className = 'action-notice error';
          fb.hidden = false;
        } finally {
          revokeBtn.disabled = false;
          revokeBtn.textContent = 'Sign out of other devices';
        }
      });
    }

    loadProfile();
  </script>
</body>
</html>`;
}
