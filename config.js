// =============================================================================
// Auto Retry Login — site configuration
//
// Shared by the background service worker (importScripts) and the content
// script (loaded before content.js). Adapt these values to your login page.
// Remember to also update "matches" and "host_permissions" in manifest.json.
// =============================================================================

self.AUTO_LOGIN_CONFIG = {
  // Tabs where the extension works (Chrome match pattern)
  siteMatch: 'https://your-app.example.com/*',

  // Text in the URL that identifies the login screen
  loginRouteText: 'login',

  // Text of the dialog shown when login is rejected, and its dismiss button
  blockedDialogText: 'Please try again later',
  dismissButtonLabel: 'OK',

  // Text of the login button
  loginButtonLabel: 'Login',

  // Text shown while the site is signing you in
  loggingInPattern: /logging in/i,

  // Default retry interval in minutes
  defaultIntervalMin: 2
};
