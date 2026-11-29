/*
 * Lyra · private account + code service adapter
 *
 * When LYRA_CONFIG.api.baseUrl is set, sign-up, sign-in and password resets go
 * through that service instead of this browser. It mails the 6-digit code and
 * remembers the account, so the same login works on any device.
 *
 * Passwords still never leave the browser: only a salted PBKDF2 hash is sent.
 * If baseUrl is empty this file does nothing at all and the site stays local.
 */
(() => {
  "use strict";
  const cfg = (window.LYRA_CONFIG && window.LYRA_CONFIG.api) || {};
  // A URL saved on this device wins, so the code service can be switched on
  // without editing files.
  let saved = "";
  try {
    saved = localStorage.getItem("lyra.codesUrl") || "";
  } catch {}
  const BASE = String(cfg.baseUrl || saved || "").trim().replace(/\/+$/, "");
  if (!BASE) return;

  const TOKEN_KEY = "lyra.authToken";
  const getToken = () => {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  };
  const setToken = (t) => {
    try {
      t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);
    } catch {}
  };

  // Same derivation as the local store, so a mirrored account can still sign in offline.
  const enc = new TextEncoder();
  const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const newSalt = () => toHex(crypto.getRandomValues(new Uint8Array(16)));
  const unhex = (h) => new Uint8Array((String(h).match(/../g) || []).map((x) => parseInt(x, 16)));
  async function hashPw(password, saltHex) {
    const key = await crypto.subtle.importKey("raw", enc.encode(String(password || "")), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: 150000 }, key, 256);
    return toHex(bits);
  }

  class ApiError extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
  }

  // Apps Script web apps send no CORS headers, so that transport speaks JSONP
  // (a <script> tag) instead of fetch. Same actions, same answers.
  const JSONP = cfg.transport === "jsonp" || /script\.google\.com/.test(BASE);
  const ACTIONS = {
    "/api/salt": "salt",
    "/api/register": "register",
    "/api/verify": "verify",
    "/api/resend": "resend",
    "/api/login": "login",
    "/api/reset/request": "reset",
    "/api/reset/check": "resetCheck",
    "/api/reset/confirm": "resetConfirm",
    "/api/password": "password",
    "/api/delete": "delete",
  };

  function jsonp(action, body) {
    return new Promise((resolve, reject) => {
      if (!action) return reject(new ApiError("That step isn't available on this service.", 501));
      const name = `lyraCb${Math.random().toString(36).slice(2, 10)}`;
      const url = new URL(BASE);
      url.searchParams.set("action", action);
      url.searchParams.set("callback", name);
      Object.entries(body || {}).forEach(([k, v]) => v != null && url.searchParams.set(k, String(v)));
      const tag = document.createElement("script");
      const done = (fn) => () => {
        clearTimeout(timer);
        delete window[name];
        tag.remove();
        fn();
      };
      const timer = setTimeout(() => done(() => reject(new ApiError("Lyra's code service took too long to answer. Try again.", 0)))(), 25000);
      window[name] = (data) => done(() => (data && data.error ? reject(new ApiError(data.error, data.code || 400)) : resolve(data || {})))();
      tag.src = url.toString();
      tag.onerror = done(() => reject(new ApiError("Lyra's code service can't be reached right now.", 0)));
      document.head.appendChild(tag);
    });
  }

  async function api(path, body, { auth = false, method = "POST" } = {}) {
    if (JSONP) return jsonp(ACTIONS[path], body);
    let res;
    try {
      res = await fetch(BASE + path, {
        method,
        headers: { "content-type": "application/json", ...(auth && getToken() ? { authorization: `Bearer ${getToken()}` } : {}) },
        body: method === "GET" ? undefined : JSON.stringify(body || {}),
      });
    } catch {
      throw new ApiError("Lyra's sign-in service can't be reached right now. Check your connection and try again.", 0);
    }
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (!res.ok) throw new ApiError(data.error || `The sign-in service said no (${res.status}).`, res.status);
    return data;
  }

  const saltFor = async (email) => (await api("/api/salt", { email })).salt;
  const lower = (e) => String(e || "").trim().toLowerCase();
  const localStore = () => window.__LYRA_LOCAL__;

  // Reset codes are checked first, then finished with a short-lived permit.
  let grant = null;

  // ------------------------------------------------- patch the accounts layer
  let patched = false;
  function install() {
    const store = localStore();
    const acc = store && store.accounts;
    if (!acc || patched) return !!acc;
    patched = true;

    acc.requestReset = async (email) => {
      const res = await api("/api/reset/request", { email: lower(email) });
      return { email: lower(email), name: "", first_name: "", sent: !!res.sent };
    };

    acc.checkReset = async (email, code) => {
      const res = await api("/api/reset/check", { email: lower(email), code });
      grant = res.grant;
      return true;
    };

    acc.resetPassword = async (email, code, password) => {
      if (String(password || "").length < 8) throw new ApiError("Your new password needs at least 8 characters.", 400);
      if (!grant) {
        const res = await api("/api/reset/check", { email: lower(email), code });
        grant = res.grant;
      }
      const salt = newSalt();
      const res = await api("/api/reset/confirm", { grant, salt, hash: await hashPw(password, salt) });
      grant = null;
      setToken(res.token);
      return store.accounts.adopt({ ...res.user, salt, hash: await hashPw(password, salt) });
    };

    acc.resendVerify = async (email) => {
      await api("/api/resend", { email: lower(email) });
      return { sent: true, email: lower(email) };
    };

    acc.verifyEmail = async (email, code) => {
      const res = await api("/api/verify", { email: lower(email), code });
      setToken(res.token);
      const user = await store.accounts.adopt(res.user);
      dispatchEvent(new CustomEvent("lyra:registered", { detail: user }));
      return user;
    };

    acc.changePassword = async (oldPw, newPw) => {
      const me = store.accounts.current();
      if (!me) throw new ApiError("Sign in first.", 401);
      if (String(newPw || "").length < 8) throw new ApiError("Your new password needs at least 8 characters.", 400);
      const currentSalt = await saltFor(me.email);
      const salt = newSalt();
      const hash = await hashPw(newPw, salt);
      await api("/api/password", { email: me.email, currentHash: await hashPw(oldPw, currentSalt), salt, hash }, { auth: true });
      await store.accounts.adopt({ ...me, salt, hash });
      return true;
    };

    const localDelete = acc.deleteAccount;
    acc.deleteAccount = async (pw) => {
      const me = store.accounts.current();
      if (!me) throw new ApiError("Sign in first.", 401);
      const currentSalt = await saltFor(me.email);
      await api("/api/delete", { email: me.email, currentHash: await hashPw(pw, currentSalt) }, { auth: true });
      setToken("");
      return localDelete.call(acc, pw);
    };

    return true;
  }

  if (!install()) {
    // lyra-local.js may still be parsing; retry briefly.
    let tries = 0;
    const t = setInterval(() => {
      if (install() || ++tries > 60) clearInterval(t);
    }, 50);
  }

  // --------------------------------------- sign-up and sign-in go through the API
  const innerFetch = window.fetch;
  const jsonResponse = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

  const authAction = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
    if (!url || /^[a-z]+:/i.test(url)) return "";
    const i = url.indexOf("/api/auth/");
    if (i < 0) return "";
    const tail = url.slice(i + "/api/auth/".length).split("?")[0].replace(/\/+$/, "");
    return tail === "register" || tail === "login" ? tail : "";
  };

  const bodyOf = async (init) => {
    try {
      const raw = init && init.body;
      if (typeof raw === "string") return JSON.parse(raw);
      if (raw && typeof raw.text === "function") return JSON.parse(await raw.text());
    } catch {}
    return {};
  };

  window.fetch = async function lyraRemoteFetch(input, init) {
    const action = authAction(input);
    if (!action) return innerFetch(input, init);

    const body = await bodyOf(init);
    const email = lower(body.email);
    try {
      const salt = await saltFor(email);
      const hash = await hashPw(body.password, salt);

      if (action === "register") {
        const name = String(body.name || "").trim();
        await api("/api/register", { name, email, salt, hash });
        // The site's own code screen takes over from here, as it does for local accounts.
        setTimeout(() => {
          const first = name.split(/\s+/)[0] || "";
          dispatchEvent(new CustomEvent("lyra:verify", { detail: { name, first_name: first, email, sent: true } }));
        }, 60);
        return jsonResponse({ detail: `Almost done. Enter the 6-digit code we sent to ${email} to confirm it's you.`, pending: true }, 428);
      }

      const res = await api("/api/login", { email, hash });
      setToken(res.token);
      const user = await localStore().accounts.adopt({ ...res.user, salt, hash });
      dispatchEvent(new CustomEvent("lyra:account", { detail: user }));
      return jsonResponse({ user });
    } catch (err) {
      const status = err.status || 500;
      if (action === "login" && status === 428) {
        setTimeout(() => dispatchEvent(new CustomEvent("lyra:verify", { detail: { name: "", first_name: "", email, sent: true } })), 60);
      }
      return jsonResponse({ detail: err.message, error: err.message }, status || 400);
    }
  };

  // Keep the signed-in account in step when the tab regains focus (another device
  // may have changed it). Failures are ignored: offline use still works.
  addEventListener("focus", async () => {
    if (JSONP || !getToken()) return;
    try {
      const { user } = await api("/api/me", null, { auth: true, method: "GET" });
      const me = localStore()?.accounts?.current();
      if (me && user && (me.name !== user.name || me.email !== user.email)) {
        await localStore().accounts.adopt({ ...me, ...user });
      }
    } catch {}
  });

  window.LYRA_REMOTE = { base: BASE, transport: JSONP ? "jsonp" : "rest", token: getToken, signOut: async () => {
    if (!JSONP) {
      try {
        await api("/api/logout", {}, { auth: true });
      } catch {}
    }
    setToken("");
  } };
})();
