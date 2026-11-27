// =============================================================================
// Auto Retry Login — content script
//
// Timing is NOT handled here: the background alarm (background.js) drives it,
// because Chrome doesn't throttle alarms for background/minimized tabs.
// This script:
//   1. runs an attempt when the background asks (dismiss dialog + click Login)
//   2. detects a successful login: turns the extension off and notifies
//   3. renders the countdown badge on the page
//   4. fallback: attempts on its own if the alarm is late
// =============================================================================

(() => {
  'use strict';

  const CONFIG = self.AUTO_LOGIN_CONFIG;

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------
  const LOGIN_CLICK_DELAY_MS = 1000;  // wait between dismiss and Login
  const LOGGED_IN_AFTER_MS = 5000;    // form missing this long = logged in
  const FALLBACK_GRACE_MS = 30000;    // grace period before attempting without the alarm
  const UI_REFRESH_MS = 1000;

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const state = {
    enabled: false,
    intervalMin: CONFIG.defaultIntervalMin,
    nextAt: 0,            // next attempt time (set by the background)
    sawLoginForm: false,  // the login form was seen since enabling
    attempts: 0,
    lastAttemptAt: 0,
    formGoneSince: 0,
    uiTimer: null,
    badge: null,
    finished: false
  };

  const log = (...a) => console.log('[AutoLogin]', ...a);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function extensionAlive() {
    try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
  }

  function safeSend(msg) {
    try { return chrome.runtime.sendMessage(msg).catch(() => null); } catch (e) { return Promise.resolve(null); }
  }

  function safeSet(values) {
    try { return chrome.storage.local.set(values).catch(() => {}); } catch (e) { return Promise.resolve(); }
  }

  function isOnLoginRoute() {
    return location.href.toLowerCase().includes(CONFIG.loginRouteText);
  }

  function passwordInput() {
    return document.querySelector('input[type="password"]');
  }

  // Chrome shows a saved password but doesn't expose it to the page until
  // the user clicks or presses a key on it. Until then the field is empty.
  function passwordEmpty() {
    const input = passwordInput();
    return !!input && input.value === '';
  }

  function pageText() {
    return document.body ? document.body.innerText : '';
  }

  function findButton(label) {
    const wanted = label.toLowerCase();
    for (const el of document.querySelectorAll('button, input[type="button"], input[type="submit"]')) {
      const text = (el.innerText || el.value || '').trim().toLowerCase();
      if (text === wanted && !el.disabled && el.getClientRects().length > 0) return el;
    }
    return null;
  }

  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // ---------------------------------------------------------------------------
  // Login attempt
  // ---------------------------------------------------------------------------
  function clickLogin() {
    if (!state.enabled || !isOnLoginRoute()) return;
    if (passwordEmpty()) {
      log('Password empty: click once on the page so Chrome fills it in.');
      return;
    }
    const login = findButton(CONFIG.loginButtonLabel);
    if (login) {
      log('Clicking Login');
      login.click();
    } else {
      log('Login button not found');
    }
  }

  function attempt(source) {
    if (!state.enabled || !state.sawLoginForm || !isOnLoginRoute()) {
      return { ok: false, reason: 'not on the login screen' };
    }
    state.attempts++;
    state.lastAttemptAt = Date.now();
    log(`Attempt ${state.attempts} (${source})`);

    const dismiss = findButton(CONFIG.dismissButtonLabel);
    if (dismiss && pageText().includes(CONFIG.blockedDialogText)) {
      log('Dismissing dialog');
      dismiss.click();
      setTimeout(clickLogin, LOGIN_CLICK_DELAY_MS);
    } else {
      clickLogin();
    }
    render();
    return { ok: true, attempts: state.attempts, passwordEmpty: passwordEmpty() };
  }

  // ---------------------------------------------------------------------------
  // Logged-in detection
  // ---------------------------------------------------------------------------
  function noteLoginForm() {
    if (state.sawLoginForm || !state.enabled) return;
    if (isOnLoginRoute() && passwordInput()) {
      state.sawLoginForm = true;
      safeSet({ sawLoginForm: true });  // survives a page reload
      log('Login form detected');
    }
  }

  function isLoggedIn() {
    if (!state.sawLoginForm) return false;
    // Still signing in
    if (CONFIG.loggingInPattern.test(pageText())) {
      state.formGoneSince = 0;
      return false;
    }
    if (!isOnLoginRoute()) return true;
    if (passwordInput()) {
      state.formGoneSince = 0;
      return false;
    }
    if (!state.formGoneSince) state.formGoneSince = Date.now();
    return Date.now() - state.formGoneSince >= LOGGED_IN_AFTER_MS;
  }

  function finish() {
    if (state.finished) return;
    state.finished = true;
    state.enabled = false;
    stopUi();
    log(`Logged in after ${state.attempts} attempts. Turning off.`);

    safeSet({ enabled: false, sawLoginForm: false });
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    safeSend({
      type: 'notify',
      title: 'Logged in ✅',
      text: `Logged in at ${time} (after ${state.attempts} attempts).`
    });
  }

  // ---------------------------------------------------------------------------
  // On-page countdown badge
  // ---------------------------------------------------------------------------
  function getBadge() {
    if (state.badge && document.body.contains(state.badge)) return state.badge;
    const b = document.createElement('div');
    b.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483647',
      'color:#fff', 'font:600 14px/1.3 system-ui,sans-serif',
      'padding:10px 14px', 'border-radius:8px', 'box-shadow:0 4px 12px rgba(0,0,0,.3)',
      'pointer-events:none', 'text-align:center'
    ].join(';');
    document.body.appendChild(b);
    state.badge = b;
    return b;
  }

  function hideBadge() {
    if (state.badge) state.badge.style.display = 'none';
  }

  function render() {
    if (!state.enabled || !state.sawLoginForm) return hideBadge();
    const b = getBadge();
    b.style.display = 'block';
    b.style.background = '#1f3b57';
    const left = state.nextAt ? fmt(state.nextAt - Date.now()) : '--:--';
    const warn = passwordEmpty()
      ? '<div style="margin-top:6px;padding:4px 6px;background:#c0392b;border-radius:4px;font-size:12px">' +
        '⚠️ Click once on the page<br>so Chrome fills in the password</div>'
      : '';
    b.innerHTML =
      `Next attempt in <span style="font-size:20px">${left}</span>` +
      `<div style="font-weight:400;font-size:12px;opacity:.8">Attempts: ${state.attempts}</div>` + warn;
  }

  function renderOrphan() {
    const b = getBadge();
    b.style.display = 'block';
    b.style.background = '#c0392b';
    b.innerHTML = '⚠️ The extension was updated.<br>Reload this page (F5).';
  }

  // ---------------------------------------------------------------------------
  // UI loop (visual + fallback only; Chrome throttles it in the background)
  // ---------------------------------------------------------------------------
  function uiTick() {
    if (!extensionAlive()) {
      stopUi();
      renderOrphan();
      return;
    }
    if (!state.enabled) return hideBadge();

    noteLoginForm();
    if (isLoggedIn()) return finish();

    // Fallback in case the alarm didn't arrive
    if (state.sawLoginForm) {
      const now = Date.now();
      if (!state.nextAt) {
        safeSend({ type: 'schedule' });
      } else if (now - state.nextAt > FALLBACK_GRACE_MS &&
                 now - state.lastAttemptAt > FALLBACK_GRACE_MS) {
        attempt('fallback');
        safeSend({ type: 'schedule' });
      }
    }
    render();
  }

  function startUi() {
    stopUi();
    state.uiTimer = setInterval(uiTick, UI_REFRESH_MS);
    uiTick();
  }

  function stopUi() {
    clearInterval(state.uiTimer);
    state.uiTimer = null;
    hideBadge();
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'attempt') {
      if (state.enabled) {
        noteLoginForm();
        if (isLoggedIn()) {
          finish();
          sendResponse({ ok: false, reason: 'already logged in' });
          return;
        }
      }
      sendResponse(attempt('alarm'));
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.nextAt) state.nextAt = changes.nextAt.newValue || 0;
    if (changes.intervalMin) state.intervalMin = Math.max(1, changes.intervalMin.newValue || CONFIG.defaultIntervalMin);
    if (changes.sawLoginForm && !changes.sawLoginForm.newValue) state.sawLoginForm = false;
    if (changes.enabled) {
      state.enabled = !!changes.enabled.newValue;
      if (state.enabled) {
        state.finished = false;
        state.attempts = 0;
        state.lastAttemptAt = 0;
        state.formGoneSince = 0;
        startUi();
      } else {
        stopUi();
      }
    }
    render();
  });

  // Refresh right away when coming back to the tab
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.enabled) uiTick();
  });

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------
  chrome.storage.local.get(
    { enabled: false, intervalMin: CONFIG.defaultIntervalMin, nextAt: 0, sawLoginForm: false },
    (cfg) => {
      state.enabled = !!cfg.enabled;
      state.intervalMin = Math.max(1, cfg.intervalMin || CONFIG.defaultIntervalMin);
      state.nextAt = cfg.nextAt || 0;
      state.sawLoginForm = !!cfg.sawLoginForm;
      if (state.enabled) {
        log(`Enabled: every ${state.intervalMin} min`);
        startUi();
      }
    }
  );
})();
