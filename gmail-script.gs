// Google Apps Script that emails you from your own Gmail account.
// Paste it into https://script.google.com (New project) and deploy it as a
// "Web app" (Execute as: Me, Who has access: Anyone). See README.md.
// The email goes to the account that deploys the script.

function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: data.title || 'Auto Retry Login',
    body: data.text || ''
  });
  return ContentService.createTextOutput('ok');
}

// Run this once from the editor to grant permissions and test.
function test() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Auto Retry Login: test', 'It works ✅');
}
