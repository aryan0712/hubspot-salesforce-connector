function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c] ?? c));
}

export const authPagesCss = `
  :root {
    --bg: #08101d;
    --card: #101b2d;
    --border: #263752;
    --border-focus: #ee5c34;
    --text: #edf4ff;
    --text-muted: #8ba2c4;
    --orange: #ee5c34;
    --orange-hover: #ff7a56;
    --orange-active: #d44922;
    --teal: #00a38d;
    --error-bg: #3a1620;
    --error-border: #7a2b3b;
    --error-text: #ffb3be;
    --success-bg: #112a22;
    --success-border: #1e6b4b;
    --success-text: #7ee7be;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    min-height: 100vh;
    background: var(--bg);
    color: var(--text);
    font: 400 14px/1.5 "Lexend Deca", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
    min-height: 100vh;
    overflow-x: hidden;
  }
  .auth-card {
    width: 100%;
    max-width: 440px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 32px 28px;
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.45);
  }
  @media (max-width: 480px) {
    .auth-card {
      padding: 24px 20px;
      border-radius: 12px;
    }
  }
  .auth-header {
    text-align: center;
    margin-bottom: 24px;
  }
  .brand-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-bottom: 8px;
    text-decoration: none;
    color: #fff;
  }
  .brand-mark {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: var(--orange);
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  .brand-mark::after {
    content: "";
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #fff;
  }
  .brand-title {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #fff;
  }
  .auth-header h1 {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #fff;
  }
  .auth-header p {
    font-size: 13px;
    color: var(--text-muted);
    margin-top: 4px;
  }
  .auth-title {
    font-size: 17px;
    font-weight: 600;
    margin-bottom: 18px;
    color: #fff;
  }
  .banner {
    padding: 11px 14px;
    border-radius: 8px;
    font-size: 13px;
    line-height: 1.4;
    margin-bottom: 18px;
  }
  .error-banner {
    background: var(--error-bg);
    border: 1px solid var(--error-border);
    color: var(--error-text);
  }
  .success-banner {
    background: var(--success-bg);
    border: 1px solid var(--success-border);
    color: var(--success-text);
  }
  .field {
    margin-bottom: 16px;
  }
  .field-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  label {
    display: block;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text);
    margin-bottom: 6px;
  }
  .field-label-row label {
    margin-bottom: 0;
  }
  input[type="text"],
  input[type="email"],
  input[type="password"] {
    width: 100%;
    background: var(--bg);
    color: #fff;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 11px 13px;
    font-size: 14px;
    font-family: inherit;
    transition: border-color 0.12s, box-shadow 0.12s;
  }
  input[type="text"]:focus,
  input[type="email"]:focus,
  input[type="password"]:focus {
    outline: none;
    border-color: var(--border-focus);
    box-shadow: 0 0 0 2px rgba(238, 92, 52, 0.2);
  }
  input::placeholder {
    color: #4b6282;
  }
  .hint {
    display: block;
    font-size: 11.5px;
    color: var(--text-muted);
    margin-top: 5px;
    line-height: 1.35;
  }
  .submit-btn {
    width: 100%;
    background: var(--orange);
    color: #fff;
    border: 1px solid var(--orange);
    border-radius: 8px;
    padding: 12px 16px;
    font-size: 14px;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    margin-top: 8px;
    transition: background 0.12s, border-color 0.12s;
  }
  .submit-btn:hover {
    background: var(--orange-hover);
    border-color: var(--orange-hover);
  }
  .submit-btn:active {
    background: var(--orange-active);
  }
  .auth-footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin-top: 22px;
    padding-top: 18px;
    border-top: 1px solid var(--border);
    font-size: 13px;
    color: var(--text-muted);
    text-align: center;
    flex-wrap: wrap;
  }
  a {
    color: var(--orange);
    text-decoration: none;
    font-weight: 500;
  }
  a:hover {
    color: var(--orange-hover);
    text-decoration: underline;
  }
  .forgot-link {
    font-size: 12px;
    font-weight: 400;
    color: var(--text-muted);
  }
  .forgot-link:hover {
    color: var(--orange);
  }
  .secondary-btn {
    display: inline-block;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--text);
    padding: 10px 16px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 500;
    text-decoration: none;
    transition: background 0.12s, border-color 0.12s;
  }
  .secondary-btn:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: var(--text-muted);
    text-decoration: none;
    color: #fff;
  }
`;

export interface AuthPageOptions {
  error?: string;
  message?: string;
  email?: string;
  workspaceName?: string;
  sent?: boolean;
  /** Hide the "Create an account" link when self-service sign-up is not served. */
  signupEnabled?: boolean;
}

export function loginHtml(opts: AuthPageOptions = {}): string {
  const errorMessage =
    opts.error === 'throttled'
      ? 'Too many failed sign-in attempts. Please wait a few minutes and try again.'
      : opts.error === 'invalid'
        ? 'Email or password is incorrect, or this account has no workspace.'
        : opts.error === 'disabled'
          ? 'This account has been deactivated. Contact your workspace administrator.'
          : opts.error || '';

  const successMessage =
    opts.message === 'registered'
      ? 'Your account has been created. Please sign in.'
      : opts.message === 'password_changed'
        ? 'Password updated successfully. Please sign in with your new password.'
        : opts.message || '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>crm-sync — Sign in</title>
  <style>${authPagesCss}</style>
</head>
<body>
  <div class="auth-card">
    <div class="auth-header">
      <div class="brand-badge">
        <span class="brand-mark"></span>
        <span class="brand-title">crm-sync</span>
      </div>
      <p>Salesforce ⇄ HubSpot Migration &amp; Real-Time Sync</p>
    </div>

    <h2 class="auth-title">Sign in</h2>

    <div id="auth-error-banner" class="banner error-banner" role="alert"${errorMessage ? '' : ' hidden'}>${esc(errorMessage)}</div>
    <div id="auth-success-banner" class="banner success-banner" role="status"${successMessage ? '' : ' hidden'}>${esc(successMessage)}</div>

    <form method="post" action="/auth/login" id="login-form">
      <div class="field">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" autocomplete="username" required placeholder="name@company.com" value="${esc(opts.email ?? '')}" />
      </div>

      <div class="field">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••••••" />
      </div>

      <button type="submit" class="submit-btn" id="submit-btn">Sign in</button>
    </form>

    <div class="auth-footer" style="flex-direction:column;gap:10px">
      <div><a href="/auth/forgot-password" class="forgot-link">Forgot password?</a></div>
      ${opts.signupEnabled === false ? '' : `<div><span>Don't have an account?</span> <a href="/auth/signup">Create an account</a></div>`}
    </div>
  </div>
</body>
</html>`;
}

export function signupHtml(opts: AuthPageOptions = {}): string {
  const errorMessage =
    opts.error === 'user_already_exists'
      ? 'An account with this email already exists. Please sign in.'
      : opts.error === 'password_mismatch'
        ? 'Passwords do not match.'
        : opts.error || '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>crm-sync — Create an account</title>
  <style>${authPagesCss}</style>
</head>
<body>
  <div class="auth-card">
    <div class="auth-header">
      <div class="brand-badge">
        <span class="brand-mark"></span>
        <span class="brand-title">crm-sync</span>
      </div>
      <p>Salesforce ⇄ HubSpot Migration &amp; Real-Time Sync</p>
    </div>

    <h2 class="auth-title">Create your account</h2>

    <div id="signup-error-banner" class="banner error-banner" role="alert"${errorMessage ? '' : ' hidden'}>${esc(errorMessage)}</div>

    <form method="post" action="/auth/signup" id="signup-form">
      <div class="field">
        <label for="email">Work Email</label>
        <input id="email" name="email" type="email" autocomplete="email" required autofocus placeholder="name@company.com" value="${esc(opts.email ?? '')}" />
      </div>

      <div class="field">
        <label for="workspaceName">Workspace / Organization Name</label>
        <input id="workspaceName" name="workspaceName" type="text" autocomplete="organization" placeholder="e.g. Acme Corp" value="${esc(opts.workspaceName ?? '')}" />
        <small class="hint">The name for your team's CRM sync workspace.</small>
      </div>

      <div class="field">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="new-password" required minlength="12" placeholder="At least 12 characters" />
        <small class="hint">Minimum 12 characters. Use a secure passphrase or password manager.</small>
      </div>

      <div class="field">
        <label for="confirmPassword">Confirm Password</label>
        <input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" required minlength="12" placeholder="Re-enter your password" />
      </div>

      <button type="submit" class="submit-btn" id="submit-btn">Create Account</button>
    </form>

    <div class="auth-footer">
      <span>Already have an account?</span>
      <a href="/auth/login">Sign in</a>
    </div>
  </div>
</body>
</html>`;
}

export function forgotPasswordHtml(opts: AuthPageOptions = {}): string {
  const errorMessage = opts.error || '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>crm-sync — Reset Password</title>
  <style>${authPagesCss}</style>
</head>
<body>
  <div class="auth-card">
    <div class="auth-header">
      <div class="brand-badge">
        <span class="brand-mark"></span>
        <span class="brand-title">crm-sync</span>
      </div>
      <p>Salesforce ⇄ HubSpot Migration &amp; Real-Time Sync</p>
    </div>

    <h2 class="auth-title">Reset your password</h2>

    ${opts.sent ? `
      <div class="banner success-banner" role="status">
        Your request has been recorded. Password reset emails are not sent yet: please ask your workspace owner or server administrator to reset your password.
      </div>
      <div style="text-align:center;margin-top:20px">
        <a href="/auth/login" class="secondary-btn">Return to Sign In</a>
      </div>
    ` : `
      <p style="color:var(--text-muted);font-size:13px;margin-bottom:18px;line-height:1.4">
        Enter your work email address below to request password reset instructions.
      </p>

      <div id="forgot-error-banner" class="banner error-banner" role="alert"${errorMessage ? '' : ' hidden'}>${esc(errorMessage)}</div>

      <form method="post" action="/auth/forgot-password" id="forgot-form">
        <div class="field">
          <label for="email">Work Email</label>
          <input id="email" name="email" type="email" autocomplete="email" required autofocus placeholder="name@company.com" value="${esc(opts.email ?? '')}" />
        </div>

        <button type="submit" class="submit-btn" id="submit-btn">Send Reset Instructions</button>
      </form>

      <div class="auth-footer">
        <a href="/auth/login">← Back to Sign In</a>
      </div>
    `}
  </div>
</body>
</html>`;
}
