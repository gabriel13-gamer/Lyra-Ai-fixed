/**
 * Lyra · codes and accounts, running inside your own Gmail account.
 *
 * No other service, no API keys, no hosting bill: Google runs this for you and
 * MailApp sends the codes as you. Paste it at script.google.com, deploy it as a
 * web app ("Anyone" access), and paste the /exec URL into lyra-config.js.
 *
 * It makes the 6-digit code, mails it, and checks it — so the site never sees a
 * password, only a salted PBKDF2 hash made in the browser.
 */

var CODE_TTL_MS = 15 * 60 * 1000;
var RESEND_COOLDOWN_MS = 30 * 1000;
var MAX_ATTEMPTS = 5;
var MAX_CODES_PER_EMAIL_HOUR = 6;
var MAX_CODES_PER_HOUR = 40;
var SENDER_NAME = 'Lyra';

// ------------------------------------------------------------------- entry points

function doGet(e) {
  return reply(e, readParams(e));
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {}
  return reply(e, body);
}

function reply(e, p) {
  var out;
  try {
    out = handle(p);
  } catch (err) {
    out = { error: (err && err.message) || 'Something went wrong.', code: (err && err.code) || 400 };
  }
  var cb = p && p.callback;
  if (cb && /^[A-Za-z_$][\w$]*$/.test(cb)) {
    return ContentService.createTextOutput(cb + '(' + JSON.stringify(out) + ')').setMimeType(
      ContentService.MimeType.JAVASCRIPT
    );
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle(p) {
  var action = String(p.action || '');
  var now = Date.now();
  switch (action) {
    case 'ping':
      return { ok: true, service: 'lyra-codes' };
    case 'salt':
      return { salt: account(p.email) ? account(p.email).salt : fakeSalt(p.email) };
    case 'register':
      return register(p, now);
    case 'verify':
      return verify(p, now);
    case 'resend':
      return resend(p, now);
    case 'login':
      return login(p, now);
    case 'reset':
      return resetRequest(p, now);
    case 'resetCheck':
      return resetCheck(p, now);
    case 'resetConfirm':
      return resetConfirm(p, now);
    case 'password':
      return changePassword(p);
    case 'delete':
      return deleteAccount(p);
    case 'mail.inbox':
      return mailInbox(p);
    case 'mail.read':
      return mailRead(p);
    case 'mail.send':
      return mailSend(p);
  }
  throw new Error('Unknown action.');
}

// --------------------------------------------------------------- mailbox (Gmail)
// Lyra can only read and send mail when it presents the shared MAIL_KEY that you
// put in Project Settings → Script Properties. Without that property the mail
// actions stay switched off, so nobody who finds the URL can touch your inbox.

function mailKey() {
  var key = PropertiesService.getScriptProperties().getProperty('MAIL_KEY');
  if (!key) throw new Error('Mail is off. Add MAIL_KEY in Project Settings → Script Properties, then try again.');
  return key;
}

function checkMailKey(p) {
  var key = mailKey();
  if (String(p.key || '') !== String(key)) throw new Error('That shared key is not right.');
}

function mailInbox(p) {
  checkMailKey(p);
  var q = String(p.query || 'in:inbox').slice(0, 200);
  var limit = Math.min(20, Math.max(1, Number(p.limit) || 10));
  var threads = GmailApp.search(q, 0, limit);
  var out = [];
  for (var i = 0; i < threads.length; i++) {
    var t = threads[i];
    var msgs = t.getMessages();
    var last = msgs[msgs.length - 1];
    out.push({
      id: t.getId(),
      from: last.getFrom(),
      subject: t.getFirstMessageSubject(),
      date: Utilities.formatDate(last.getDate(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'),
      snippet: String(last.getPlainBody() || '').replace(/\s+/g, ' ').slice(0, 160),
      unread: t.isUnread(),
    });
  }
  return { ok: true, messages: out };
}

function mailRead(p) {
  checkMailKey(p);
  var thread = GmailApp.getThreadById(String(p.id || ''));
  if (!thread) throw new Error('That message is no longer in your mailbox.');
  var msgs = thread.getMessages();
  var last = msgs[msgs.length - 1];
  return {
    ok: true,
    from: last.getFrom(),
    subject: thread.getFirstMessageSubject(),
    date: Utilities.formatDate(last.getDate(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'),
    body: String(last.getPlainBody() || '').slice(0, 12000),
    messages: msgs.length,
  };
}

function mailSend(p) {
  checkMailKey(p);
  var to = String(p.to || '').trim();
  if (!isEmail(to)) throw new Error('That email address does not look right.');
  var subject = String(p.subject || '').slice(0, 200);
  if (!subject) throw new Error('An email needs a subject.');
  var body = String(p.body || '').slice(0, 40000);
  GmailApp.sendEmail(to, subject, body, { name: SENDER_NAME });
  return { ok: true, sent: true, to: to };
}

// ------------------------------------------------------------------- accounts

function register(p, now) {
  var email = clean(p.email);
  var name = String(p.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Please tell Lyra your name.');
  if (!isEmail(email)) throw new Error('Please enter a valid email address.');
  if (!isHex(p.salt, 32) || !isHex(p.hash, 64)) throw new Error('Malformed sign-up.');

  var existing = account(email);
  if (existing && !existing.pending) throw new Error('There is already a Lyra account with that email. Sign in instead.');

  // A sign-up that's still unconfirmed only gets a fresh code: the password
  // already chosen stays, so nobody can replace it just by knowing the address.
  if (existing && existing.pending) {
    mailCode(email, existing.name, 'verify', issueCode(email, 'verify', now, p.ip));
    return { pending: true, email: email, sent: true };
  }

  var rec = {
    id: existing ? existing.id : 'u_' + rand(12),
    name: name,
    email: email,
    salt: String(p.salt),
    hash: String(p.hash),
    pending: true,
    created_at: existing ? existing.created_at : now,
  };
  saveAccount(rec);
  mailCode(email, name, 'verify', issueCode(email, 'verify', now, p.ip));
  return { pending: true, email: email, sent: true };
}

function verify(p, now) {
  var email = clean(p.email);
  var rec = account(email);
  if (!rec) throw new Error("That code isn't right. Ask for a new one.");
  consumeCode(email, 'verify', p.code, now);
  rec.pending = false;
  saveAccount(rec);
  return { user: publicUser(rec) };
}

function resend(p, now) {
  var rec = account(clean(p.email));
  if (!rec) throw new Error("That account doesn't exist yet. Sign up first.");
  if (!rec.pending) throw new Error('That account is already confirmed. Sign in instead.');
  mailCode(rec.email, rec.name, 'verify', issueCode(rec.email, 'verify', now, p.ip));
  return { sent: true, email: rec.email };
}

function login(p, now) {
  var rec = account(clean(p.email));
  var hash = String(p.hash || '');
  if (!rec || !same(hash, rec.hash)) throw new Error("That email and password don't match. Try again or reset your password.");
  if (rec.pending) {
    mailCode(rec.email, rec.name, 'verify', issueCode(rec.email, 'verify', now, p.ip));
    var err = new Error('Confirm your email first. Enter the 6-digit code we just sent you.');
    err.code = 428;
    throw err;
  }
  return { user: publicUser(rec) };
}

function resetRequest(p, now) {
  var email = clean(p.email);
  if (!isEmail(email)) throw new Error('Please enter a valid email address.');
  var rec = account(email);
  // Same answer either way, so nobody can use this to find out who has an account.
  if (rec) mailCode(email, rec.name, 'reset', issueCode(email, 'reset', now, p.ip));
  return { sent: true, email: email };
}

function resetCheck(p, now) {
  var email = clean(p.email);
  var rec = account(email);
  if (!rec) throw new Error("That code isn't right. Ask for a new one.");
  consumeCode(email, 'reset', p.code, now);
  var grant = rand(24);
  props().setProperty('g:' + grant, JSON.stringify({ email: email, exp: now + CODE_TTL_MS }));
  return { grant: grant, user: publicUser(rec) };
}

function resetConfirm(p, now) {
  if (!isHex(p.salt, 32) || !isHex(p.hash, 64)) throw new Error('Malformed reset.');
  var key = 'g:' + String(p.grant || '');
  var raw = props().getProperty(key);
  if (!raw) throw new Error('Verify your code first.');
  var g = JSON.parse(raw);
  props().deleteProperty(key);
  if (g.exp < now) throw new Error('That code has expired. Ask for a new one.');
  var rec = account(g.email);
  if (!rec) throw new Error('Ask for a new code.');
  rec.salt = String(p.salt);
  rec.hash = String(p.hash);
  rec.pending = false;
  saveAccount(rec);
  return { user: publicUser(rec) };
}

function changePassword(p) {
  var rec = account(clean(p.email));
  if (!rec || !same(String(p.currentHash || ''), rec.hash)) throw new Error("Your current password isn't right.");
  if (!isHex(p.salt, 32) || !isHex(p.hash, 64)) throw new Error('Malformed request.');
  rec.salt = String(p.salt);
  rec.hash = String(p.hash);
  saveAccount(rec);
  return { ok: true };
}

function deleteAccount(p) {
  var email = clean(p.email);
  var rec = account(email);
  if (!rec || !same(String(p.currentHash || ''), rec.hash)) throw new Error("That password isn't right.");
  props().deleteProperty('a:' + email);
  props().deleteProperty('c:' + email + ':verify');
  props().deleteProperty('c:' + email + ':reset');
  var all = props().getProperties();
  for (var k in all) if (k.indexOf('t:' + email + ':') === 0) props().deleteProperty(k);
  return { ok: true };
}

function account(email) {
  var raw = props().getProperty('a:' + clean(email));
  return raw ? JSON.parse(raw) : null;
}

function saveAccount(rec) {
  props().setProperty('a:' + rec.email, JSON.stringify(rec));
}

function publicUser(rec) {
  return { id: rec.id, name: rec.name, email: rec.email, avatar_url: null, created_at: rec.created_at };
}

// ---------------------------------------------------------------------- codes

function issueCode(email, purpose, now, ip) {
  var lastRaw = props().getProperty('c:' + email + ':' + purpose);
  if (lastRaw) {
    var last = JSON.parse(lastRaw);
    if (now - last.at < RESEND_COOLDOWN_MS) throw new Error('A code was just sent. Wait a few seconds before asking for a new one.');
  }
  // A web app never sees the visitor's IP, so limits are per address (and a
  // loose global ceiling as a last resort) instead of per connection.
  var hour = Math.floor(now / 3600000);
  var mine = 't:' + email + ':' + hour;
  var mineHits = Number(props().getProperty(mine) || 0) + 1;
  props().setProperty(mine, String(mineHits));
  if (mineHits > MAX_CODES_PER_EMAIL_HOUR) throw new Error('Too many codes for this email. Try again in an hour.');

  var all = 'T:' + hour;
  var allHits = Number(props().getProperty(all) || 0) + 1;
  props().setProperty(all, String(allHits));
  if (allHits > MAX_CODES_PER_HOUR) throw new Error('Lyra is sending a lot of codes right now. Try again in a few minutes.');
  pruneCounters(hour);

  var code = pad6(Math.floor(Math.random() * 1000000));
  props().setProperty(
    'c:' + email + ':' + purpose,
    JSON.stringify({ hash: sha256(code), exp: now + CODE_TTL_MS, tries: 0, at: now })
  );
  return code;
}

// Old hourly counters would pile up in script storage forever; sweep them now
// and then, cheaply.
function pruneCounters(hour) {
  if (Math.random() > 0.08) return;
  var all = props().getProperties();
  for (var k in all) {
    if (k.charAt(0) !== 't' && k.charAt(0) !== 'T') continue;
    var h = Number(k.slice(k.lastIndexOf(':') + 1));
    if (h && h < hour - 1) props().deleteProperty(k);
  }
}

function consumeCode(email, purpose, code, now) {
  var key = 'c:' + email + ':' + purpose;
  var raw = props().getProperty(key);
  if (!raw) throw new Error('Ask for a new code first.');
  var rec = JSON.parse(raw);
  if (now > rec.exp) throw new Error('That code has expired. Ask for a new one.');
  if (rec.tries >= MAX_ATTEMPTS) throw new Error('Too many wrong tries. Ask for a new code.');
  if (!same(sha256(String(code || '').replace(/\D/g, '')), rec.hash)) {
    rec.tries += 1;
    props().setProperty(key, JSON.stringify(rec));
    var left = MAX_ATTEMPTS - rec.tries;
    throw new Error(left > 0 ? "That code isn't right. " + left + ' tries left.' : 'Too many wrong tries. Ask for a new code.');
  }
  props().deleteProperty(key);
  return true;
}

// ---------------------------------------------------------------------- email

function mailCode(email, name, purpose, code) {
  var first = String(name || '').trim().split(/\s+/)[0] || 'there';
  var reset = purpose === 'reset';
  var subject = (reset ? 'Your Lyra code: ' : 'Confirm your Lyra email: ') + code;
  var heading = reset ? 'Reset your password' : 'Confirm your email';
  var line = reset
    ? 'We got a request to reset the password for your Lyra account.'
    : 'One last step to finish creating your Lyra account.';

  var html =
    '<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;background:#14141c;border:1px solid #262633;border-radius:20px;padding:28px 26px;color:#e9e9ef">' +
    '<div style="font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:#8b8ba7">Lyra</div>' +
    '<h1 style="margin:10px 0 8px;font-size:22px;font-weight:650">' + esc(heading) + ', ' + esc(first) + '</h1>' +
    '<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#b9b9cc">' + esc(line) + ' Enter this code to continue:</p>' +
    '<div style="font-size:34px;font-weight:700;letter-spacing:.34em;text-align:center;padding:16px 0;border-radius:14px;background:#1d1d2a;color:#fff">' + code + '</div>' +
    '<p style="margin:18px 0 0;font-size:13px;line-height:1.55;color:#8b8ba7">It expires in 15 minutes and works once. If you did not ask for this, ignore this email and nothing changes.</p>' +
    '</div>';

  var text = heading + ', ' + first + '\n\n' + line + '\n\nYour code: ' + code + '\n\nIt expires in 15 minutes and works once.';

  MailApp.sendEmail({
    to: email,
    subject: subject,
    body: text,
    htmlBody: html,
    name: SENDER_NAME,
  });
}

// -------------------------------------------------------------------- helpers

function props() {
  return PropertiesService.getScriptProperties();
}

function readParams(e) {
  var out = {};
  var p = (e && e.parameter) || {};
  for (var k in p) out[k] = p[k];
  return out;
}

function clean(v) {
  return String(v || '').trim().toLowerCase();
}

function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}

function isHex(v, len) {
  return typeof v === 'string' && v.length === len && /^[0-9a-f]+$/i.test(v);
}

function pad6(n) {
  var s = String(n);
  while (s.length < 6) s = '0' + s;
  return s;
}

function rand(bytes) {
  var chars = 'abcdef0123456789';
  var s = '';
  for (var i = 0; i < bytes * 2; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

function sha256(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < raw.length; i++) {
    var b = (raw[i] + 256) % 256;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function fakeSalt(email) {
  return sha256('salt:' + clean(email)).slice(0, 32);
}

function same(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
