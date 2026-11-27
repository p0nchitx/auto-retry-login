// =============================================================================
// Auto Retry Login — popup
// =============================================================================

const $ = (id) => document.getElementById(id);
const el = {
  enabled: $('enabled'),
  interval: $('interval'),
  status: $('status'),
  next: $('next'),
  gmailUrl: $('gmailUrl'),
  test: $('test'),
  testStatus: $('testStatus')
};

const DEFAULTS = { enabled: false, intervalMin: 2, gmailUrl: '', nextAt: 0 };
const SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/.+\/exec$/;

let nextAt = 0;

function readInterval() {
  return Math.max(1, parseInt(el.interval.value, 10) || DEFAULTS.intervalMin);
}

function renderStatus(enabled, intervalMin) {
  el.status.textContent = enabled ? `Retrying every ${intervalMin} min` : 'Stopped';
}

function renderNext() {
  el.next.textContent = el.enabled.checked && nextAt
    ? `Next attempt: ${new Date(nextAt).toLocaleTimeString()}`
    : '';
}

// ---------------------------------------------------------------------------
// Load settings
// ---------------------------------------------------------------------------
chrome.storage.local.get(DEFAULTS, (cfg) => {
  el.enabled.checked = cfg.enabled;
  el.interval.value = cfg.intervalMin;
  el.gmailUrl.value = cfg.gmailUrl;
  nextAt = cfg.nextAt;
  renderStatus(cfg.enabled, cfg.intervalMin);
  renderNext();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.nextAt) { nextAt = changes.nextAt.newValue || 0; renderNext(); }
  if (changes.enabled) {
    el.enabled.checked = !!changes.enabled.newValue;
    renderStatus(el.enabled.checked, readInterval());
    renderNext();
  }
});

// ---------------------------------------------------------------------------
// Save changes
// ---------------------------------------------------------------------------
el.enabled.addEventListener('change', () => {
  const values = { enabled: el.enabled.checked, intervalMin: readInterval() };
  // When enabling, start fresh: it must see the login form again
  if (values.enabled) values.sawLoginForm = false;
  chrome.storage.local.set(values);
  renderStatus(values.enabled, values.intervalMin);
});

el.interval.addEventListener('change', () => {
  const intervalMin = readInterval();
  el.interval.value = intervalMin;
  chrome.storage.local.set({ intervalMin });
  renderStatus(el.enabled.checked, intervalMin);
});

el.gmailUrl.addEventListener('change', () => {
  chrome.storage.local.set({ gmailUrl: el.gmailUrl.value.trim() });
});

// ---------------------------------------------------------------------------
// Test the email
// ---------------------------------------------------------------------------
el.test.addEventListener('click', async () => {
  const url = el.gmailUrl.value.trim();
  if (!SCRIPT_URL_RE.test(url)) {
    el.testStatus.textContent = 'Paste the script URL (https://script.google.com/.../exec), not your email.';
    return;
  }
  await chrome.storage.local.set({ gmailUrl: url });
  el.testStatus.textContent = 'Sending...';
  const r = await chrome.runtime.sendMessage({ type: 'notify', title: 'Auto Retry Login', text: 'Test email ✅' })
    .catch((e) => ({ ok: false, error: String(e.message || e) }));
  el.testStatus.textContent = r && r.ok ? 'Sent ✔' : `Error: ${r ? r.error : 'no response'}`;
});
