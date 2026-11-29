/*
 * Lyra account + one-time-code service.
 *
 * Lives on its own URL, never linked from the site. The page calls it only when a
 * visitor asks for a code (sign-up confirmation, password reset) or signs in.
 *
 * Passwords never reach this server. The browser derives a salted PBKDF2 hash and
 * sends only that, so the free plan's 10ms CPU budget is never spent on key stretching.
 *
 * Secrets (set with `npx wrangler secret put ...`):
 *   BREVO_API_KEY   free plan: 300 emails/day  (https://www.brevo.com)
 *   RESEND_API_KEY  alternative, free plan: 3,000/month (https://resend.com)
 *   TOKEN_PEPPER    any random string; salts session tokens and fake salts
 */

import { connect } from "cloudflare:sockets";

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CODES_PER_IP_HOUR = 20;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === "/api/health") return json({ ok: true, service: "lyra-auth" }, 200, cors);

      if (request.method === "POST") {
        const body = await readJson(request);
        const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";

        switch (url.pathname) {
          case "/api/salt": return json(await salt(body, env), 200, cors);
          case "/api/register": return json(await register(body, env, ip), 200, cors);
          case "/api/verify": return json(await verify(body, env), 200, cors);
          case "/api/resend": return json(await resend(body, env, ip), 200, cors);
          case "/api/login": return json(await login(body, env, ip), 200, cors);
          case "/api/reset/request": return json(await resetRequest(body, env, ip), 200, cors);
          case "/api/reset/check": return json(await resetCheck(body, env), 200, cors);
          case "/api/reset/confirm": return json(await resetConfirm(body, env), 200, cors);
          case "/api/delete": return json(await deleteAccount(request, body, env), 200, cors);
          case "/api/password": return json(await changePassword(request, body, env), 200, cors);
          case "/api/logout": return json(await logout(request, env), 200, cors);
        }
      }

      if (request.method === "GET" && url.pathname === "/api/me") return json(await me(request, env), 200, cors);

      return json({ error: "Not found." }, 404, cors);
    } catch (err) {
      const status = err.status || 500;
      return json({ error: err.status ? err.message : "Something went wrong on the mail service." }, status, cors);
    }
  },
};

// ------------------------------------------------------------------ endpoints

async function salt({ email }, env) {
  const e = normEmail(email);
  if (!validEmail(e)) throw fail("Please enter a valid email address.", 400);
  const row = await env.DB.prepare("SELECT salt FROM accounts WHERE email = ?1").bind(e).first();
  // Unknown addresses get a stable fake salt so the reply looks the same either way.
  return { salt: row ? row.salt : await fakeSalt(e, env) };
}

async function register({ name, email, salt, hash }, env, ip) {
  const e = normEmail(email);
  const n = String(name || "").trim().slice(0, 60);
  if (!n) throw fail("Please tell Lyra your name.", 400);
  if (!validEmail(e)) throw fail("Please enter a valid email address.", 400);
  if (!isHex(salt, 32) || !isHex(hash, 64)) throw fail("Malformed sign-up request.", 400);

  const existing = await env.DB.prepare("SELECT id, pending FROM accounts WHERE email = ?1").bind(e).first();
  if (existing && !existing.pending) throw fail("There's already a Lyra account with that email. Sign in instead.", 409);

  // An unconfirmed sign-up only gets a fresh code; the password already chosen
  // stays, so nobody can replace it just by knowing the address.
  if (existing && existing.pending) {
    const code = await issueCode(e, "verify", env, ip);
    await sendCode(env, { to: e, name: n, code, purpose: "verify" });
    return { pending: true, email: e, sent: true };
  }

  const id = `u_${rand(12)}`;
  await env.DB.prepare(
    "INSERT INTO accounts (id, name, email, salt, hash, pending, created_at) VALUES (?1,?2,?3,?4,?5,1,?6)"
  ).bind(id, n, e, salt, hash, Date.now()).run();

  const code = await issueCode(e, "verify", env, ip);
  await sendCode(env, { to: e, name: n, code, purpose: "verify" });
  return { pending: true, email: e, sent: true };
}

async function verify({ email, code }, env) {
  const e = normEmail(email);
  const acct = await env.DB.prepare("SELECT * FROM accounts WHERE email = ?1").bind(e).first();
  if (!acct) throw fail("That code isn't right. Ask for a new one.", 400);
  await consumeCode(e, "verify", code, env);
  await env.DB.prepare("UPDATE accounts SET pending = 0, verified_at = ?1 WHERE id = ?2").bind(Date.now(), acct.id).run();
  const token = await createSession(acct.id, env);
  return { token, user: publicUser({ ...acct, pending: 0 }) };
}

async function resend({ email }, env, ip) {
  const e = normEmail(email);
  const acct = await env.DB.prepare("SELECT id, name, pending FROM accounts WHERE email = ?1").bind(e).first();
  if (!acct) throw fail("That account doesn't exist yet. Sign up first.", 404);
  if (!acct.pending) throw fail("That account is already confirmed. Sign in instead.", 400);
  const code = await issueCode(e, "verify", env, ip);
  await sendCode(env, { to: e, name: acct.name, code, purpose: "verify" });
  return { sent: true, email: e };
}

async function login({ email, hash }, env, ip) {
  const e = normEmail(email);
  const acct = await env.DB.prepare("SELECT * FROM accounts WHERE email = ?1").bind(e).first();
  if (!acct || !timingSafeEqual(String(hash || ""), acct.hash)) {
    throw fail("That email and password don't match. Try again or reset your password.", 401);
  }
  if (acct.pending) {
    const code = await issueCode(e, "verify", env, ip);
    await sendCode(env, { to: e, name: acct.name, code, purpose: "verify" });
    throw fail("Confirm your email first. Enter the 6-digit code we just sent you.", 428);
  }
  const token = await createSession(acct.id, env);
  return { token, user: publicUser(acct) };
}

async function resetRequest({ email }, env, ip) {
  const e = normEmail(email);
  if (!validEmail(e)) throw fail("Please enter a valid email address.", 400);
  const acct = await env.DB.prepare("SELECT id, name FROM accounts WHERE email = ?1").bind(e).first();
  // Same reply either way: it never reveals which addresses have accounts.
  if (acct) {
    const code = await issueCode(e, "reset", env, ip);
    await sendCode(env, { to: e, name: acct.name, code, purpose: "reset" });
  }
  return { sent: true, email: e };
}

// Step 1 of the reset: check the code and hand back a short-lived permit,
// so the visitor only types their new password once the code is known good.
async function resetCheck({ email, code }, env) {
  const e = normEmail(email);
  const acct = await env.DB.prepare("SELECT * FROM accounts WHERE email = ?1").bind(e).first();
  if (!acct) throw fail("That code isn't right. Ask for a new one.", 400);
  await consumeCode(e, "reset", code, env);
  const grant = rand(24);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?1,?2,?3,?4)")
    .bind(`g:${await sha256(grant)}`, acct.id, now, now + CODE_TTL_MS)
    .run();
  return { grant, user: publicUser({ ...acct, pending: 0 }) };
}

async function resetConfirm({ grant, salt, hash }, env) {
  if (!isHex(salt, 32) || !isHex(hash, 64)) throw fail("Malformed reset request.", 400);
  if (!grant) throw fail("Verify your code first.", 400);
  const row = await env.DB.prepare("SELECT * FROM sessions WHERE token_hash = ?1").bind(`g:${await sha256(String(grant))}`).first();
  if (!row || row.expires_at < Date.now()) throw fail("That code has expired. Ask for a new one.", 400);
  const acct = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(row.account_id).first();
  if (!acct) throw fail("Ask for a new code.", 400);
  await env.DB.prepare("UPDATE accounts SET salt = ?1, hash = ?2, pending = 0 WHERE id = ?3").bind(salt, hash, acct.id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(row.token_hash).run();
  const token = await createSession(acct.id, env);
  return { token, user: publicUser({ ...acct, pending: 0 }) };
}

async function deleteAccount(request, { currentHash }, env) {
  const acct = await requireAccount(request, env);
  if (!timingSafeEqual(String(currentHash || ""), acct.hash)) throw fail("That password isn't right.", 401);
  await env.DB.prepare("DELETE FROM sessions WHERE account_id = ?1").bind(acct.id).run();
  await env.DB.prepare("DELETE FROM codes WHERE email = ?1").bind(acct.email).run();
  await env.DB.prepare("DELETE FROM accounts WHERE id = ?1").bind(acct.id).run();
  return { ok: true };
}

async function changePassword(request, { currentHash, salt, hash }, env) {
  const acct = await requireAccount(request, env);
  if (!timingSafeEqual(String(currentHash || ""), acct.hash)) throw fail("Your current password isn't right.", 401);
  if (!isHex(salt, 32) || !isHex(hash, 64)) throw fail("Malformed request.", 400);
  await env.DB.prepare("UPDATE accounts SET salt = ?1, hash = ?2 WHERE id = ?3").bind(salt, hash, acct.id).run();
  return { ok: true };
}

async function logout(request, env) {
  const token = bearer(request);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(await sha256(token)).run();
  return { ok: true };
}

async function me(request, env) {
  const acct = await requireAccount(request, env);
  return { user: publicUser(acct) };
}

// ---------------------------------------------------------------------- codes

async function issueCode(email, purpose, env, ip) {
  await guardRate(email, purpose, ip, env);
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const now = Date.now();
  const id = `c_${rand(10)}`;
  await env.DB.prepare(
    "INSERT INTO codes (id, email, purpose, hash, attempts, created_at, expires_at) VALUES (?1,?2,?3,?4,0,?5,?6)"
  )
    .bind(id, email, purpose, await sha256(code), now, now + CODE_TTL_MS)
    .run();
  // Older codes for the same purpose stop working the moment a new one is issued.
  await env.DB.prepare("UPDATE codes SET used_at = ?1 WHERE email = ?2 AND purpose = ?3 AND used_at IS NULL AND id != ?4")
    .bind(now, email, purpose, id)
    .run();
  return code;
}

async function consumeCode(email, purpose, code, env) {
  const clean = String(code || "").replace(/\D/g, "");
  if (clean.length !== 6) throw fail("Enter all 6 digits.", 400);
  const row = await env.DB.prepare(
    "SELECT * FROM codes WHERE email = ?1 AND purpose = ?2 AND used_at IS NULL ORDER BY created_at DESC LIMIT 1"
  )
    .bind(email, purpose)
    .first();
  if (!row) throw fail("Ask for a new code first.", 400);
  if (Date.now() > row.expires_at) throw fail("That code has expired. Ask for a new one.", 400);
  if (row.attempts >= MAX_ATTEMPTS) throw fail("Too many wrong tries. Ask for a new code.", 429);

  if (!timingSafeEqual(await sha256(clean), row.hash)) {
    const left = MAX_ATTEMPTS - row.attempts - 1;
    await env.DB.prepare("UPDATE codes SET attempts = attempts + 1 WHERE id = ?1").bind(row.id).run();
    throw fail(left > 0 ? `That code isn't right. ${left} tries left.` : "Too many wrong tries. Ask for a new code.", 400);
  }
  await env.DB.prepare("UPDATE codes SET used_at = ?1 WHERE id = ?2").bind(Date.now(), row.id).run();
  return true;
}

async function guardRate(email, purpose, ip, env) {
  const last = await env.DB.prepare(
    "SELECT created_at FROM codes WHERE email = ?1 AND purpose = ?2 ORDER BY created_at DESC LIMIT 1"
  )
    .bind(email, purpose)
    .first();
  if (last && Date.now() - last.created_at < RESEND_COOLDOWN_MS) {
    throw fail("A code was just sent. Wait a few seconds before asking for a new one.", 429);
  }
  const bucket = `ip:${ip}:${Math.floor(Date.now() / 3600000)}`;
  await env.DB.prepare(
    "INSERT INTO throttle (key, hits) VALUES (?1, 1) ON CONFLICT(key) DO UPDATE SET hits = hits + 1"
  ).bind(bucket).run();
  const row = await env.DB.prepare("SELECT hits FROM throttle WHERE key = ?1").bind(bucket).first();
  if (row && row.hits > MAX_CODES_PER_IP_HOUR) throw fail("Too many codes requested from this connection. Try again later.", 429);
}

// ------------------------------------------------------------------ email out

async function sendCode(env, { to, name, code, purpose }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "there";
  const reset = purpose === "reset";
  const subject = reset ? `Your Lyra code: ${code}` : `Confirm your Lyra email: ${code}`;
  const heading = reset ? "Reset your password" : "Confirm your email";
  const line = reset
    ? "We got a request to reset the password for your Lyra account."
    : "One last step to finish creating your Lyra account.";
  const html = `<!doctype html><html><body style="margin:0;background:#0b0b10;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#e9e9ef">
<div style="max-width:520px;margin:0 auto;background:#14141c;border:1px solid #262633;border-radius:20px;padding:28px 26px">
<div style="font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:#8b8ba7">Lyra</div>
<h1 style="margin:10px 0 8px;font-size:22px;font-weight:650">${heading}, ${escapeHtml(first)}</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#b9b9cc">${line} Enter this code to continue:</p>
<div style="font-size:34px;font-weight:700;letter-spacing:.34em;text-align:center;padding:16px 0;border-radius:14px;background:#1d1d2a;color:#fff">${code}</div>
<p style="margin:18px 0 0;font-size:13px;line-height:1.55;color:#8b8ba7">It expires in 15 minutes and works once. If you didn't ask for this, ignore this email — nothing changes.</p>
</div>
<p style="max-width:520px;margin:16px auto 0;text-align:center;font-size:12px;color:#5f5f75">Lyra · this mailbox only sends sign-in codes</p>
</body></html>`;
  const text = `${heading}, ${first}\n\n${line}\n\nYour code: ${code}\n\nIt expires in 15 minutes and works once. If you didn't ask for this, ignore this email.`;

  if (env.DEV_MODE === "1") {
    console.log(`[lyra-auth] dev mode ${purpose} code for ${to}: ${code}`);
    return { delivered: false, dev: true };
  }

  const from = env.MAIL_FROM_EMAIL || env.SMTP_USER;
  const fromName = env.MAIL_FROM_NAME || "Lyra";
  if (!from) throw fail("The mail service isn't configured yet.", 500);

  // Your own mailbox over SMTP: no email provider account needed.
  if (env.SMTP_USER && env.SMTP_PASS) {
    try {
      await smtpSend(env, { from, fromName, to, subject, html, text });
      return { delivered: true, via: "smtp" };
    } catch (err) {
      console.error("smtp failed:", err && err.message);
      throw fail("The code couldn't be emailed right now. Try again in a minute.", 502);
    }
  }

  if (env.BREVO_API_KEY) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: from, name: fromName },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
        headers: { "X-Entity-Ref-ID": `lyra-${Date.now()}` },
      }),
    });
    if (!r.ok) {
      console.error("brevo failed", r.status, await r.text());
      throw fail("The code couldn't be emailed right now. Try again in a minute.", 502);
    }
    return { delivered: true };
  }

  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: `${fromName} <${from}>`, to: [to], subject, html, text }),
    });
    if (!r.ok) {
      console.error("resend failed", r.status, await r.text());
      throw fail("The code couldn't be emailed right now. Try again in a minute.", 502);
    }
    return { delivered: true };
  }

  throw fail("No mail provider key is set on the service.", 500);
}

// ------------------------------------------------------------------- sessions

async function createSession(accountId, env) {
  const token = rand(32);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?1,?2,?3,?4)")
    .bind(await sha256(token), accountId, now, now + SESSION_TTL_MS)
    .run();
  return token;
}

async function requireAccount(request, env) {
  const token = bearer(request);
  if (!token) throw fail("Sign in first.", 401);
  const row = await env.DB.prepare("SELECT * FROM sessions WHERE token_hash = ?1").bind(await sha256(token)).first();
  if (!row || row.expires_at < Date.now()) throw fail("Your session expired. Sign in again.", 401);
  const acct = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(row.account_id).first();
  if (!acct) throw fail("Sign in first.", 401);
  return acct;
}

const bearer = (request) => {
  const h = request.headers.get("Authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
};

// --------------------------------------------------------------- SMTP client
// Talks to your own mailbox directly (Gmail, Outlook, Fastmail, a VPS...) so no
// third-party email service is involved. Port 465 is TLS from the start,
// 587 upgrades with STARTTLS, 25 sends in the clear (only for local testing).

const SMTP_TIMEOUT_MS = 15000;

async function smtpSend(env, { from, fromName, to, subject, html, text }) {
  const host = env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(env.SMTP_PORT || 465);
  const implicitTLS = port === 465;
  const socket = connect({ hostname: host, port }, { secureTransport: implicitTLS ? "on" : "off" });
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buffer = "";

  const withTimeout = (promise, what) =>
    Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error(`${what} timed out`)), SMTP_TIMEOUT_MS)),
    ]);

  async function readReply() {
    let lines = "";
    for (;;) {
      const cut = buffer.indexOf("\r\n");
      if (cut >= 0) {
        const line = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        lines += line + "\n";
        if (/^\d{3} /.test(line)) {
          const code = Number(line.slice(0, 3));
          if (code < 400 && /^-/.test(line.slice(3, 4))) continue;
          return { code, text: lines };
        }
        continue;
      }
      const { value, done } = await withTimeout(reader.read(), "smtp read");
      if (done) throw new Error("smtp connection closed");
      buffer += dec.decode(value, { stream: true });
    }
  }

  const send = async (line) => {
    await writer.write(enc.encode(line + "\r\n"));
  };
  const cmd = async (line, allow) => {
    await send(line);
    const r = await readReply();
    if (!allow.includes(r.code)) throw new Error(`smtp ${r.code} after ${line.split(" ")[0]}: ${r.text.trim()}`);
    return r;
  };

  const helo = () => cmd(`EHLO lyra.local`, [250]);
  const close = async () => {
    try {
      await writer.write(enc.encode("QUIT\r\n"));
    } catch {}
    try {
      await writer.close();
    } catch {}
    try {
      reader.cancel();
    } catch {}
  };

  try {
    const greet = await readReply();
    if (greet.code !== 220) throw new Error(`smtp ${greet.code} greeting`);

    let caps = await helo();
    if (!implicitTLS && env.SMTP_TLS !== "off") {
      if (!/STARTTLS/i.test(caps.text)) throw new Error("server doesn't offer STARTTLS");
      await cmd("STARTTLS", [220]);
      await socket.startTls();
      caps = await helo();
    }

    if (env.SMTP_PASS) {
      const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
      const mech = /AUTH[^\n]*PLAIN/i.test(caps.text) && !/AUTH[^\n]*LOGIN/i.test(caps.text) ? "PLAIN" : "LOGIN";
      if (mech === "PLAIN") {
        await cmd(`AUTH PLAIN ${b64(`\u0000${env.SMTP_USER}\u0000${env.SMTP_PASS}`)}`, [235]);
      } else {
        await cmd("AUTH LOGIN", [334]);
        await cmd(b64(env.SMTP_USER), [334]);
        await cmd(b64(env.SMTP_PASS), [235]);
      }
    }

    await cmd(`MAIL FROM:<${from}>`, [250]);
    await cmd(`RCPT TO:<${to}>`, [250, 251]);
    await cmd("DATA", [354]);
    const message = buildMessage({ from, fromName, to, subject, html, text });
    // Dot-stuffing keeps lines that start with a period intact.
    await send(message.replace(/\r\n\./g, "\r\n..") + "\r\n.");
    const done = await readReply();
    if (done.code !== 250) throw new Error(`smtp ${done.code} after DATA`);
    return true;
  } finally {
    await close();
  }
}

function buildMessage({ from, fromName, to, subject, html, text }) {
  const boundary = `lyra-${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
  const wrap = (s) => (s.match(/.{1,76}/g) || []).join("\r\n");
  const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
  const domain = (from.split("@")[1] || "localhost").trim();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}@${domain}`;
  return [
    `From: ${encodeHeader(fromName)} <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${id}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(text)),
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(html)),
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

// --------------------------------------------------------------------- helpers

const publicUser = (a) => ({ id: a.id, name: a.name, email: a.email, avatar_url: null, created_at: a.created_at });
const normEmail = (e) => String(e || "").trim().toLowerCase();
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const isHex = (s, len) => typeof s === "string" && s.length === len && /^[0-9a-f]+$/i.test(s);
const rand = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function fakeSalt(email, env) {
  return sha256(`salt:${email}:${env.TOKEN_PEPPER || "lyra"}`).then((h) => h.slice(0, 32));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function fail(message, status) {
  const e = new Error(message);
  e.status = status || 400;
  return e;
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

function corsHeaders(origin, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || allowed.includes("*");
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
  });
}
