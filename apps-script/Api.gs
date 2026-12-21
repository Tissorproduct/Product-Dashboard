/**
 * API — lets the GitHub Pages site (tissorproduct.github.io/Product-Dashboard)
 * read and update dashboard data.
 *
 * Every request must carry a Google sign-in token. The token is checked with
 * Google, and the email must be the owner or be listed (Active = TRUE) in
 * Database › Users. Without that, nothing is returned.
 *
 * >>> Paste your Google OAuth Client ID between the quotes below. <<<
 */
var GOOGLE_CLIENT_ID = '449505339688-qr036r2tmpl82j5eav5agd5e37h5msuk.apps.googleusercontent.com';

// Only these server functions can be called from the website.
var API_ACTIONS = ['whoami', 'getHomeData', 'getSourceStatus', 'getTasks', 'saveTask', 'setTaskStatus', 'deleteTask'];

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (API_ACTIONS.indexOf(req.action) < 0) throw new Error('Unknown action');
    API_USER_ = verifyIdToken_(req.idToken);
    var args = Array.isArray(req.args) ? req.args : [];
    var result = req.action === 'whoami' ? API_USER_ : globalThis[req.action].apply(null, args);
    out = { ok: true, result: result };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Checks a Google ID token and returns the dashboard user, or throws LOGIN_REQUIRED / NOT_REGISTERED. */
function verifyIdToken_(token) {
  if (!token) throw new Error('LOGIN_REQUIRED');
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.indexOf('PASTE') === 0) throw new Error('SETUP: GOOGLE_CLIENT_ID belum diisi di Api.gs');
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('LOGIN_REQUIRED');
  var p = JSON.parse(res.getContentText());
  var now = Math.floor(Date.now() / 1000);
  if (p.aud !== GOOGLE_CLIENT_ID) throw new Error('LOGIN_REQUIRED');
  if (String(p.email_verified) !== 'true') throw new Error('LOGIN_REQUIRED');
  if (!(Number(p.exp) > now)) throw new Error('LOGIN_REQUIRED');

  var u = userByEmail_(p.email);
  if (!u.allowed) throw new Error('NOT_REGISTERED:' + p.email);
  u.name = u.name || p.name || '';
  cache.put(key, JSON.stringify(u), Math.max(60, Math.min(600, Number(p.exp) - now - 30)));
  return u;
}
