// =============================================================================
// Auto Retry Login — background service worker
//
// This is the extension's clock. It uses chrome.alarms because Chrome does NOT
// throttle alarms when the tab is in the background or the window is
// minimized (page timers, on the other hand, get heavily throttled).
//
// Every time the alarm fires it:
//   1. stores the time of the next attempt (for the on-page countdown)
//   2. marks the tab as non-discardable so Chrome's Memory Saver keeps it alive
//   3. asks the content script in the login tab to run an attempt
//
// It also sends the optional Gmail notification (see gmail-script.gs).
// =============================================================================

importScripts('config.js');

const CONFIG = self.AUTO_LOGIN_CONFIG;
const ALARM_NAME = 'auto-login-attempt';
const DEFAULTS = { enabled: false, intervalMin: CONFIG.defaultIntervalMin, gmailUrl: '' };

const log = (...a) => console.log('[AutoLogin]', ...a);

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
async function getConfig() {
  const cfg = await chrome.storage.local.get(DEFAULTS);
  cfg.intervalMin = Math.max(1, Number(cfg.intervalMin) || DEFAULTS.intervalMin);
  return cfg;
}

// ---------------------------------------------------------------------------
// Target tabs
// ---------------------------------------------------------------------------
async function getSiteTabs() {
  try {
    return await chrome.tabs.query({ url: CONFIG.siteMatch });
  } catch (e) {
    log('Could not query tabs:', e);
    return [];
  }
}

// Prevent Chrome from discarding the tab to save memory.
async function keepTabsAlive(tabs) {
  for (const tab of tabs) {
    if (tab.autoDiscardable !== false) {
      await chrome.tabs.update(tab.id, { autoDiscardable: false }).catch(() => {});
    }
  }
}

// ---------------------------------------------------------------------------
// Alarm
// ---------------------------------------------------------------------------
async function schedule() {
  const { enabled, intervalMin } = await getConfig();
  await chrome.alarms.clear(ALARM_NAME);

  if (!enabled) {
    await chrome.storage.local.set({ nextAt: 0 });
    log('Disabled');
    return;
  }

  const nextAt = Date.now() + intervalMin * 60 * 1000;
  await chrome.alarms.create(ALARM_NAME, { when: nextAt, periodInMinutes: intervalMin });
  await chrome.storage.local.set({ nextAt });
  await keepTabsAlive(await getSiteTabs());
  log(`Alarm scheduled every ${intervalMin} min`);
}

async function onAlarm(alarm) {
  if (alarm.name !== ALARM_NAME) return;

  const { enabled, intervalMin } = await getConfig();
  if (!enabled) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }

  // Store the next attempt time first so the countdown never gets stuck at 0:00
  await chrome.storage.local.set({ nextAt: Date.now() + intervalMin * 60 * 1000 });

  const tabs = await getSiteTabs();
  if (tabs.length === 0) {
    log('No target tab is open');
    return;
  }
  await keepTabsAlive(tabs);

  for (const tab of tabs) {
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'attempt' });
      log(`Tab ${tab.id}:`, res);
    } catch (e) {
      // The tab has no content script (opened before the extension was installed/reloaded)
      log(`Tab ${tab.id} did not respond. Reload it (F5).`);
    }
  }
}

// ---------------------------------------------------------------------------
// Gmail notification
// ---------------------------------------------------------------------------
async function sendGmail(title, text) {
  const { gmailUrl } = await getConfig();
  if (!gmailUrl) return { ok: false, error: 'Missing Apps Script URL' };

  try {
    const res = await fetch(gmailUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ title, text })
    });
    const body = await res.text();
    if (!res.ok || !body.includes('ok')) {
      return { ok: false, error: `${res.status} ${body.slice(0, 80)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
chrome.runtime.onInstalled.addListener(() => schedule());
chrome.runtime.onStartup.addListener(() => schedule());
chrome.alarms.onAlarm.addListener(onAlarm);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.enabled || changes.intervalMin)) schedule();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg && msg.type) {
    case 'schedule':
      schedule().then(() => sendResponse({ ok: true }));
      return true;
    case 'notify':
      sendGmail(msg.title || 'Auto Retry Login', msg.text || '').then(sendResponse);
      return true;
  }
});
