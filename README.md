# Auto Retry Login

A Chrome extension (Manifest V3) that keeps retrying a web login on a fixed
schedule until it succeeds, then turns itself off and optionally emails you.

Useful for sites that reject logins for a while (queues, maintenance windows,
rate limits) and expect you to keep trying.

## Features

- **Retries every N minutes** (default 2): dismisses the rejection dialog and clicks **Login** again.
- **Works in the background**: keeps running while the tab is hidden, the window is minimized or you're using other apps.
- **Stops by itself** once the login succeeds.
- **On-page countdown** showing the time to the next attempt and the number of attempts.
- **Optional email notification** sent from your own Gmail through a tiny Google Apps Script.
- **No credentials stored**: it only clicks buttons; your browser's own autofill provides the username and password.

## How it works

| File | Role |
|---|---|
| `background.js` | Service worker. Owns the schedule with `chrome.alarms`, tells the tab when to attempt, keeps the tab from being discarded, sends the email. |
| `content.js` | Runs on the login page. Performs the attempt, detects a successful login, renders the countdown badge, and has a fallback if an alarm is late. |
| `config.js` | Site-specific settings (URL pattern, button labels, dialog text), shared by both scripts. |
| `popup.html` / `popup.js` | Toolbar popup: on/off, interval, Gmail script URL, test button. |
| `gmail-script.gs` | Google Apps Script web app that emails the account that deploys it. |

### Problems this design solves

- **Background throttling.** Chrome heavily throttles timers in hidden tabs (down to once per minute after a few minutes), so a `setInterval` in the page drifts badly. Timing lives in `chrome.alarms`, which isn't throttled, and the page only reacts to messages.
- **Tab discarding.** Memory Saver can unload idle tabs; the extension sets `autoDiscardable: false` on the target tab.
- **Autofilled passwords.** Chrome doesn't expose an autofilled password to the page until the user interacts with it. The extension detects the empty field, skips clicking, and shows a warning instead of submitting an empty form.
- **Orphaned content scripts.** After the extension is reloaded, old content scripts lose their connection; the badge tells you to reload the page.
- **Reliable success detection.** A login counts as successful when the URL leaves the login route, or the password field is gone for 5 seconds, ignoring the "Logging in..." state. This is measured in real time, so throttling doesn't delay it.

## Setup

1. Edit `config.js` for your site (URL pattern, button labels, dialog text).
2. Update `matches` and `host_permissions` in `manifest.json` with the same URL pattern.
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select this folder.
4. Open the login page, let Chrome autofill your credentials, click once on the page, then switch **Enabled** on in the popup.

### Optional: Gmail notification

1. Go to [script.google.com](https://script.google.com) and create a **New project**.
2. Paste `gmail-script.gs` and save.
3. Run the `test` function once and accept the permissions. You should get a test email.
4. **Deploy → New deployment → Web app**, with *Execute as: Me* and *Who has access: Anyone*.
5. Copy the **Web app URL** (ending in `/exec`), paste it in the popup and click **Send test**.

## Limitations

- The tab and Chrome must stay open, and the computer must not sleep (a locked screen is fine).
- Chrome's Energy Saver on battery may still freeze background tabs.

## Tech

JavaScript · Chrome Extensions Manifest V3 · `chrome.alarms` · `chrome.storage` · `chrome.tabs` · Google Apps Script
