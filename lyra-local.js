/*!
 * Lyra Local Mode
 * ---------------------------------------------------------------------------
 * Lets Lyra run with no backend at all (for example on GitHub Pages).
 *
 * How it works:
 *  - On the first API call, Lyra checks whether the real server answers
 *    GET /api/bootstrap with JSON. If it does, everything goes to the server
 *    exactly as before ("server mode").
 *  - If not, every /api/* request is answered right here in the browser
 *    ("local mode"): chats, projects, files and memories are stored in
 *    IndexedDB, and answers come from the AI provider you connect
 *    (Pollinations sign-in, or any OpenAI-compatible endpoint + key).
 *
 * Force a mode:   localStorage.setItem("lyra.mode", '"local"' | '"server"')
 * Connect AI:     use the "Connect AI" chip, or __LYRA_LOCAL__.setAIConfig({provider, endpoint, apiKey, model}, remember)
 */
(() => {
  "use strict";
  if (window.__LYRA_LOCAL__) return;

  // Make sure visitors always run the newest Lyra: if the published version changed, reload once.
  const LYRA_VERSION = "25";
  if (/^https?:$/.test(location.protocol))
    fetch("./version.json?t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j || !j.v || String(j.v) === LYRA_VERSION) return;
        if (sessionStorage.getItem("lyra.reloadedFor") === String(j.v)) return;
        sessionStorage.setItem("lyra.reloadedFor", String(j.v));
        location.reload();
      })
      .catch(() => {});

  const realFetch = window.fetch.bind(window);
  const rawBase = window.__API_BASE__;
  const BASE = !rawBase || String(rawBase).startsWith("__PORT_") ? "" : String(rawBase);

  // Providers with an OpenAI-compatible /chat/completions endpoint that allow browser (CORS) calls.
  const PROVIDERS = {
    free: { label: "Lyra Free", endpoint: "https://text.pollinations.ai/openai", model: "openai", noKey: true },
    llm7: { label: "LLM7 Free", endpoint: "https://api.llm7.io/v1/chat/completions", model: "gpt-oss:20b", noKey: true },
    pollinations: { label: "Pollinations", endpoint: "https://gen.pollinations.ai/v1/chat/completions", model: "openai/gpt-5.4-nano", keyUrl: "https://enter.pollinations.ai" },
    openrouter: { label: "OpenRouter", endpoint: "https://openrouter.ai/api/v1/chat/completions", model: "openrouter/auto", keyUrl: "https://openrouter.ai/keys" },
    groq: { label: "Groq", endpoint: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", keyUrl: "https://console.groq.com/keys" },
    gemini: { label: "Google Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", keyUrl: "https://aistudio.google.com/apikey" },
    openai: { label: "OpenAI", endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", keyUrl: "https://platform.openai.com/api-keys" },
    ollama: { label: "Ollama (this computer)", endpoint: "http://localhost:11434/v1/chat/completions", model: "llama3.2", noKey: true },
    custom: { label: "Custom (OpenAI-compatible)", endpoint: "", model: "" },
  };
  const AI_KEY = "lyra.ai";

  const LS = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v == null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value));
      } catch {}
    },
  };

  const now = () => Date.now() / 1000;
  const uid = (p) =>
    p + "_" + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "").slice(0, 16) : Math.random().toString(36).slice(2, 18));

  // ---------------------------------------------------------------- storage
  const DB_NAME = "lyra-local";
  const STORE = "kv";
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB unavailable"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result ?? null);
      r.onerror = () => resolve(null);
    });
  }
  async function idbSet(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function freshState() {
    return {
      v: 1,
      user: { id: "local", name: "", email: "Free · saved in this browser", avatar_url: null },
      settings: { theme: "dark", accent: "amber", defaultModel: "smart" },
      conversations: [],
      messages: {},
      projects: [],
      memories: [],
      files: {},
    };
  }

  // ------------------------------------------------------------- accounts
  // Lyra accounts live in this browser. Passwords are never stored: only a
  // salted PBKDF2-SHA256 hash. Each account gets its own chats and settings.
  const ACCTS_KEY = "lyra.accounts";
  const SESSION_KEY = "lyra.session";
  const enc8 = new TextEncoder();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const unhex = (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)));
  async function pbkdf2(secret, saltHex, iter = 150000) {
    const key = await crypto.subtle.importKey("raw", enc8.encode(secret), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: iter }, key, 256));
  }
  const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
  const sameHash = (a, b) => {
    if (!a || !b || a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  };
  const accounts = () => LS.get(ACCTS_KEY, []) || [];
  const saveAccounts = (list) => LS.set(ACCTS_KEY, list);
  const normEmail = (e) => String(e || "").trim().toLowerCase();
  const acctByEmail = (e) => accounts().find((a) => a.email === normEmail(e));
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  const firstName = (n) => String(n || "").trim().split(/\s+/)[0] || "";
  function sessionId() {
    const s1 = LS.get(SESSION_KEY, null);
    let s2 = null;
    try {
      s2 = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    } catch {}
    const sess = s2 || s1;
    if (!sess || !sess.uid) return null;
    return accounts().some((a) => a.id === sess.uid) ? sess.uid : null;
  }
  function setSession(uid, remember = true) {
    LS.set(SESSION_KEY, null);
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {}
    if (!uid) return;
    if (remember) LS.set(SESSION_KEY, { uid, at: Date.now() });
    else
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ uid, at: Date.now() }));
      } catch {}
    LS.set("lyra.lastAccount", uid);
  }
  const currentAccount = () => {
    const id = sessionId();
    return id ? accounts().find((a) => a.id === id) : null;
  };
  const publicUser = (a) => ({ id: a.id, name: a.name, email: a.email, avatar_url: null, created_at: a.created_at });
  const stateKey = () => (sessionId() ? "state:" + sessionId() : "state");

  let S = freshState();
  let loaded = null;
  function ensureLoaded() {
    if (loaded) return loaded;
    loaded = (async () => {
      let data = null;
      const key = stateKey();
      try {
        data = await idbGet(key);
      } catch {
        data = LS.get("lyra.local." + key, null);
      }
      S = data && typeof data === "object" ? { ...freshState(), ...data } : freshState();
      if (S.user?.email === "Local mode · saved in this browser") S.user = { ...S.user, email: "Free · saved in this browser" };
      const a = currentAccount();
      if (a) S.user = publicUser(a);
    })();
    return loaded;
  }
  // Switch the in-memory state to another account (or to guest when uid is null).
  async function switchAccount(uid, remember) {
    clearTimeout(saveTimer);
    if (loaded) {
      await loaded;
      await save(true);
    }
    setSession(uid, remember);
    loaded = null;
    await ensureLoaded();
    dispatchEvent(new CustomEvent("lyra:account", { detail: currentAccount() ? publicUser(currentAccount()) : null }));
  }

  // One-time 6-digit codes (email confirmation and password reset): hashed, 15 minutes, 5 tries.
  async function makeCode() {
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    const salt = newSalt();
    return { code, rec: { salt, hash: await pbkdf2(code, salt, 20000), at: Date.now(), exp: Date.now() + 15 * 60000, tries: 0 } };
  }
  async function checkCode(a, field, code) {
    const r = a && a[field];
    if (!r) fail("Ask for a new code first.");
    if (Date.now() > r.exp) fail("That code has expired. Ask for a new one.");
    if (r.tries >= 5) fail("Too many wrong tries. Ask for a new code.");
    const ok = sameHash(await pbkdf2(String(code || "").replace(/\D/g, ""), r.salt, 20000), r.hash);
    if (!ok) {
      updateAccount(a.id, { [field]: { ...r, tries: r.tries + 1 } });
      fail(`That code isn't right. ${4 - r.tries > 0 ? `${4 - r.tries} tries left.` : "Ask for a new code."}`);
    }
    return a;
  }
  // New accounts stay pending until the 6-digit code sent to their email is entered.
  async function sendVerify(a) {
    const { code, rec } = await makeCode();
    updateAccount(a.id, { verify: rec });
    const detail = { name: a.name, first_name: firstName(a.name), email: a.email, code };
    dispatchEvent(new CustomEvent("lyra:verify", { detail }));
    return detail;
  }
  async function register({ name, email, password }) {
    name = String(name || "").trim().slice(0, 60);
    email = normEmail(email);
    if (!name) fail("Please tell Lyra your name.");
    if (!validEmail(email)) fail("Please enter a valid email address.");
    if (String(password || "").length < 8) fail("Your password needs at least 8 characters.");
    const old = acctByEmail(email);
    if (old && !old.pending) fail("There's already a Lyra account with that email. Sign in instead.", 409);
    const salt = newSalt();
    const acct = { id: old ? old.id : uid("u"), name, email, salt, hash: await pbkdf2(password, salt), created_at: now(), pending: true };
    saveAccounts([...accounts().filter((x) => x.id !== acct.id), acct]);
    await sendVerify(acct);
    fail(`Almost done. Enter the 6-digit code we sent to ${email} to confirm it's you.`, 428);
  }
  async function resendVerify(email) {
    const a = acctByEmail(email);
    if (!a || !a.pending) fail("That account is already confirmed. Sign in instead.");
    if (a.verify && Date.now() - a.verify.at < 30000) fail("A code was just sent. Wait a few seconds before asking for a new one.", 429);
    return sendVerify(a);
  }
  async function verifyEmail(email, code) {
    const a = await checkCode(acctByEmail(email), "verify", code);
    updateAccount(a.id, { pending: false, verify: null, verified_at: now() });
    // Bring the guest's chats along into the first account created on this device.
    await ensureLoaded();
    const guest = !sessionId() && S.conversations.length ? S : null;
    await switchAccount(a.id, true);
    if (guest) {
      S = { ...guest, user: publicUser(a) };
      await save(true);
      try {
        await idbSet("state", freshState());
      } catch {}
    }
    dispatchEvent(new CustomEvent("lyra:registered", { detail: publicUser(a) }));
    return publicUser(a);
  }
  async function login({ email, password, remember = true }) {
    const a = acctByEmail(email);
    // Same work either way so timing doesn't reveal which emails exist.
    const h = await pbkdf2(String(password || ""), a ? a.salt : "00".repeat(16));
    if (!a || !sameHash(h, a.hash)) fail("That email and password don't match. Try again or reset your password.", 401);
    if (a.pending) {
      await sendVerify(a);
      fail("Confirm your email first. Enter the 6-digit code we sent you.", 428);
    }
    await switchAccount(a.id, remember);
    return publicUser(a);
  }
  async function logout() {
    await switchAccount(null);
  }
  function updateAccount(id, patch) {
    const list = accounts();
    const i = list.findIndex((a) => a.id === id);
    if (i < 0) return null;
    list[i] = { ...list[i], ...patch };
    saveAccounts(list);
    return list[i];
  }

  // Password reset: a 6-digit code, valid for 15 minutes, 5 tries.
  async function requestReset(email) {
    const a = acctByEmail(email);
    if (!a) fail("There's no Lyra account with that email on this device.", 404);
    if (a.reset && Date.now() - a.reset.at < 30000) fail("A code was just sent. Wait a few seconds before asking for a new one.", 429);
    const { code, rec } = await makeCode();
    updateAccount(a.id, { reset: rec });
    return { name: a.name, first_name: firstName(a.name), email: a.email, code };
  }
  const checkReset = (email, code) => checkCode(acctByEmail(email), "reset", code);
  async function resetPassword(email, code, password) {
    const a = await checkReset(email, code);
    if (String(password || "").length < 8) fail("Your new password needs at least 8 characters.");
    const salt = newSalt();
    updateAccount(a.id, { salt, hash: await pbkdf2(password, salt), reset: null, pending: false, verify: null });
    await switchAccount(a.id, true);
    return publicUser(a);
  }

  let saveTimer = null;
  function save(immediate) {
    clearTimeout(saveTimer);
    const key = stateKey();
    const snap = S;
    const run = () =>
      idbSet(key, snap).catch(() => {
        // Fallback (without file contents) if IndexedDB is unavailable.
        const lite = { ...snap, files: {} };
        LS.set("lyra.local." + key, lite);
      });
    if (immediate) return run();
    saveTimer = setTimeout(run, 250);
  }
  addEventListener("pagehide", () => saveTimer && save(true));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && saveTimer && save(true));

  // ------------------------------------------------------------ mode detect
  let mode = null;
  let modePromise = null;
  function setMode(m) {
    mode = m;
    window.__LYRA_MODE__ = m;
    document.documentElement.dataset.lyraMode = m;
    dispatchEvent(new CustomEvent("lyra:mode", { detail: m }));
    return m;
  }
  function detectMode() {
    if (modePromise) return modePromise;
    modePromise = (async () => {
      const forced = LS.get("lyra.mode", null);
      if (forced === "local" || forced === "server") return setMode(forced);
      // Static hosts can never run the Python backend; skip the network probe.
      if (/\.github\.io$/i.test(location.hostname) && !BASE.startsWith("http")) return setMode("local");
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 8000);
        const r = await realFetch(`${BASE}/api/bootstrap`, { credentials: "same-origin", signal: ctl.signal });
        clearTimeout(t);
        const ct = r.headers.get("content-type") || "";
        return setMode(ct.includes("json") && r.status < 500 ? "server" : "local");
      } catch {
        return setMode("local");
      }
    })();
    return modePromise;
  }

  function apiPathOf(input) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
    if (!url) return null;
    if (/^[a-z]+:/i.test(url)) {
      try {
        if (new URL(url).origin !== location.origin) return null;
      } catch {
        return null;
      }
    }
    const i = url.indexOf("/api/");
    return i < 0 ? null : url.slice(i);
  }

  window.fetch = async function lyraFetch(input, init) {
    const path = apiPathOf(input);
    if (!path) return realFetch(input, init);
    const m = await detectMode();
    if (m !== "local") return realFetch(input, init);
    await ensureLoaded();
    try {
      return await route(((init && init.method) || "GET").toUpperCase(), path, init || {});
    } catch (e) {
      return json({ detail: (e && e.message) || "Something went wrong in local mode" }, (e && e.status) || 500);
    }
  };

  // ---------------------------------------------------------------- helpers
  function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { "content-type": "application/json" },
    });
  }
  function text(body, type = "text/plain") {
    return new Response(body, { status: 200, headers: { "content-type": `${type}; charset=utf-8` } });
  }
  function fail(message, status = 400) {
    const e = new Error(message);
    e.status = status;
    throw e;
  }
  function body(init) {
    if (!init.body || typeof init.body !== "string") return {};
    try {
      return JSON.parse(init.body);
    } catch {
      return {};
    }
  }
  const bool01 = (v) => (v ? 1 : 0);
  const convById = (id) => S.conversations.find((c) => c.id === id);
  const projById = (id) => S.projects.find((p) => p.id === id);
  function publicFile(f) {
    if (!f) return null;
    const { text: _t, ...rest } = f;
    if (rest.kind !== "image") delete rest.url;
    return rest;
  }

  // Lyra models and GPT-6 Luna are free with no sign-in (Pollinations' anonymous tier).
  // The other models run on Pollinations too, but need the visitor to sign in with
  // Pollinations and spend their own Pollen. "free" marks models that Pollinations
  // doesn't mark as paid-only, so free Quest Pollen can pay for them.
  const FREE_GROUP = "Lyra · free, no sign-in";
  const OPEN_GROUP = "More free models · no sign-in";
  const PRESETS = [
    { id: "smart", label: "Lyra 1", desc: "Lyra's own model · chat, code, images and search · fast", group: FREE_GROUP },
    { id: "fast", label: "Lyra Fast", desc: "Free · Quick, to-the-point answers", group: FREE_GROUP },
    { id: "reason", label: "Lyra Reason", desc: "Free · Thinks step by step on hard problems", group: FREE_GROUP },
    { id: "creative", label: "Lyra Creative", desc: "Free · Writing, stories and brainstorming", group: FREE_GROUP },
    { id: "code", label: "Lyra Code", desc: "Free · Programming, debugging and reviews", group: FREE_GROUP },
    { id: "tutor", label: "Lyra Tutor", desc: "Free · Patient explanations and practice", group: FREE_GROUP },
    { id: "gpt-6-luna", label: "GPT-6 Luna", model: "openai/gpt-6-luna", vendor: OPEN_GROUP, tier: "open", blurb: "OpenAI's fast everyday model (Pollinations free tier)" },
    { id: "gpt-oss-20b", label: "GPT-OSS 20B", model: "gpt-oss:20b", host: "llm7", vendor: OPEN_GROUP, tier: "open", blurb: "OpenAI's open-weight model (LLM7 free tier)" },
    { id: "mistral-nemo", label: "Mistral Nemo", model: "mistral-Nemo-Instruct-2407", host: "llm7", vendor: OPEN_GROUP, tier: "open", blurb: "Mistral's multilingual model (LLM7 free tier)" },
    { id: "codestral", label: "Codestral", model: "codestral-latest", host: "llm7", vendor: OPEN_GROUP, tier: "open", blurb: "Mistral's coding model (LLM7 free tier)" },
    { id: "claude-opus-5.5", label: "Claude Opus 5.5", model: "anthropic/claude-opus-5.5", vendor: "Premium · Anthropic", tier: "paid", blurb: "Anthropic's most capable model" },
    { id: "claude-sonnet-5.5", label: "Claude Sonnet 5.5", model: "anthropic/claude-sonnet-5.5", vendor: "Premium · Anthropic", tier: "paid", blurb: "Fast, sharp everyday reasoning" },
    { id: "claude-haiku-4.5", label: "Claude Haiku 4.5", model: "anthropic/claude-haiku-4.5", vendor: "Premium · Anthropic", tier: "paid", blurb: "Small, quick and light" },
    { id: "gpt-5.4", label: "GPT-5.4", model: "openai/gpt-5.4", vendor: "Premium · OpenAI", tier: "free", blurb: "Strong reasoning for hard tasks" },
    { id: "gemini-3.1-pro", label: "Gemini 3.1 Pro", model: "google/gemini-3.1-pro-preview", vendor: "Premium · Google", tier: "paid", blurb: "Google's top reasoning model" },
    { id: "gemini-3-flash", label: "Gemini 3 Flash", model: "google/gemini-3-flash-preview", vendor: "Premium · Google", tier: "paid", blurb: "Fast multimodal answers" },
    { id: "grok-4.3", label: "Grok 4.3", model: "x-ai/grok-4.3", vendor: "Premium · xAI", tier: "free", blurb: "xAI's reasoning model" },
  ];
  const polliKey = () => {
    const c = aiConfig();
    return c.provider === "pollinations" && c.apiKey ? c.apiKey : "";
  };
  // Premium models cost real money on every provider, so they only show when the visitor
  // turns them on in Settings and signs in with their own Pollinations account.
  const showPremium = () => !!polliKey() || LS.get("lyra.showPremium", false) === true;
  function presetList() {
    const signed = !!polliKey();
    const prem = showPremium();
    return PRESETS.filter((p) => !p.model || p.tier === "open" || prem).map((p) => {
      if (!p.model) return { ...p, icon: p.id };
      const how =
        p.tier === "open"
          ? "Free · no sign-in"
          : signed
            ? p.tier === "paid"
              ? "Uses your Pollen · paid model"
              : "Uses your Pollen · free Quest Pollen works"
            : "Needs a Pollinations account with Pollen";
      return { id: p.id, label: p.label, desc: `${p.blurb} · ${how}`, group: p.vendor, icon: "gpt", locked: !signed && p.tier !== "open" };
    });
  }
  // The AI endpoint, key and model for one request. Free models never use a key,
  // so a signed-in account with no Pollen can't break them.
  function cfgFor(preset) {
    const free = { ...PROVIDERS.free, provider: "free" };
    if (preset && preset.model) {
      if (preset.host === "llm7") return { ...PROVIDERS.llm7, provider: "llm7", model: preset.model, fallback: free };
      if (preset.tier === "open") return free;
      const key = polliKey();
      if (key) return { provider: "pollinations", endpoint: PROVIDERS.pollinations.endpoint, model: preset.model, apiKey: key, fallback: free };
      throw new Error(`${preset.label} is a premium model and needs a Pollinations account with Pollen. Pick one of the free models to keep chatting with no sign-in.`);
    }
    return free;
  }
  const presetOf = (id) => PRESETS.find((p) => p.id === id) || PRESETS[0];

  // ----------------------------------------------------------------- router
  async function route(method, fullPath, init) {
    const [path, qs = ""] = fullPath.split("?");
    const q = new URLSearchParams(qs);
    const seg = path.replace(/^\/api\//, "").split("/").filter(Boolean).map(decodeURIComponent);
    const b = method === "GET" || method === "DELETE" ? {} : body(init);
    const [a0, a1, a2] = seg;

    switch (a0) {
      case "bootstrap":
        return json({
          settings: S.settings,
          presets: presetList(),
          auth: { user: currentAccount() ? S.user : null, google_enabled: false },
          local: true,
        });

      case "auth": {
        if (a1 === "register") return json({ user: await register(b) });
        if (a1 === "login") return json({ user: await login(b) });
        if (a1 === "logout") {
          await logout();
          return json({ ok: true });
        }
        if (a1 === "me" && method === "PATCH") {
          const acct = currentAccount();
          if (typeof b.name === "string" && b.name.trim()) {
            S.user = { ...S.user, name: b.name.trim().slice(0, 60) };
            if (acct) updateAccount(acct.id, { name: S.user.name });
          }
          save();
          return json({ user: S.user });
        }
        if (a1 === "me") return json({ user: currentAccount() ? S.user : null });
        fail("Google sign-in isn't available yet. Use your email instead.", 400);
      }

      case "settings":
        if (method === "PATCH") {
          S.settings = { ...S.settings, ...b };
          save();
        }
        return json(S.settings);

      case "conversations":
        return conversations(method, a1, a2, q, b);

      case "messages": {
        for (const list of Object.values(S.messages)) {
          const m = list.find((x) => x.id === a1);
          if (m) {
            if ("reaction" in b) m.meta = { ...m.meta, reaction: b.reaction };
            save();
            return json(m);
          }
        }
        fail("Message not found", 404);
      }

      case "projects":
        return projects(method, a1, b);

      case "files":
        if (method === "DELETE" && a1) {
          delete S.files[a1];
          save();
          return json({ ok: true });
        }
        if (a1 && S.files[a1]) return json(publicFile(S.files[a1]));
        fail("File not found", 404);

      case "upload":
        return upload(init);

      case "memories":
        return memories(method, a1, q, b);

      case "search":
        return json(search(q.get("q") || ""));

      case "snippet": {
        const blob = new Blob([b.content || ""], { type: "text/plain;charset=utf-8" });
        return json({ url: URL.createObjectURL(blob), filename: b.filename });
      }

      case "tts":
        return json({ speech: true, text: plainText(b.text || "") });

      case "export":
        return exportConversation(a1, q.get("format") || "md");

      case "chat":
        return chat(b, init.signal);


      case "local":
        if (a1 === "backup") return json(S);
        if (a1 === "restore" && method === "POST") {
          if (!b || !Array.isArray(b.conversations)) fail("That file isn't a Lyra backup.");
          S = { ...freshState(), ...b };
          if (currentAccount()) S.user = publicUser(currentAccount());
          await save(true);
          return json({ ok: true });
        }
        if (a1 === "reset" && method === "POST") {
          S = freshState();
          if (currentAccount()) S.user = publicUser(currentAccount());
          await save(true);
          return json({ ok: true });
        }
        if (a1 === "stats") return json(stats());
        break;
    }
    fail(`Local mode doesn't support ${method} ${path} yet.`, 404);
  }

  function conversations(method, id, sub, q, b) {
    if (!id) {
      if (method === "DELETE") {
        for (const c of S.conversations) delete S.messages[c.id];
        S.conversations = [];
        save();
        return json({ ok: true });
      }
      const archived = q.get("archived") === "1";
      return json(
        S.conversations
          .filter((c) => !!c.archived === archived)
          .sort((x, y) => (y.updated_at || 0) - (x.updated_at || 0)),
      );
    }
    const c = convById(id);
    if (!c) fail("Conversation not found", 404);
    if (sub === "export-text") return text(toMarkdown(c), "text/markdown");
    if (method === "GET") return json({ conversation: c, messages: S.messages[id] || [] });
    if (method === "PATCH") {
      if ("title" in b) c.title = String(b.title || "New chat");
      if ("pinned" in b) c.pinned = bool01(b.pinned);
      if ("archived" in b) c.archived = bool01(b.archived);
      if ("project_id" in b) c.project_id = b.project_id || null;
      c.updated_at = now();
      save();
      return json(c);
    }
    if (method === "DELETE") {
      S.conversations = S.conversations.filter((x) => x.id !== id);
      delete S.messages[id];
      save();
      return json({ ok: true });
    }
    fail("Unsupported", 405);
  }

  function projectSummary(p) {
    return {
      ...p,
      conversation_count: S.conversations.filter((c) => c.project_id === p.id && !c.archived).length,
      file_count: Object.values(S.files).filter((f) => f.project_id === p.id).length,
    };
  }

  function projects(method, id, b) {
    if (!id) {
      if (method === "POST") {
        const p = {
          id: uid("p"),
          name: String(b.name || "Untitled project").slice(0, 120),
          instructions: "",
          model: null,
          created_at: now(),
          updated_at: now(),
        };
        S.projects.unshift(p);
        save();
        return json(projectSummary(p));
      }
      return json(S.projects.map(projectSummary));
    }
    const p = projById(id);
    if (!p) fail("Project not found", 404);
    if (method === "GET")
      return json({
        ...projectSummary(p),
        conversations: S.conversations
          .filter((c) => c.project_id === id && !c.archived)
          .sort((x, y) => y.updated_at - x.updated_at),
        files: Object.values(S.files)
          .filter((f) => f.project_id === id)
          .map(publicFile),
        memories: S.memories.filter((m) => m.project_id === id),
      });
    if (method === "PATCH") {
      for (const k of ["name", "instructions", "model"]) if (k in b) p[k] = b[k];
      p.updated_at = now();
      save();
      return json(projectSummary(p));
    }
    if (method === "DELETE") {
      S.projects = S.projects.filter((x) => x.id !== id);
      for (const c of S.conversations) if (c.project_id === id) c.project_id = null;
      for (const [fid, f] of Object.entries(S.files)) if (f.project_id === id) delete S.files[fid];
      S.memories = S.memories.filter((m) => m.project_id !== id);
      save();
      return json({ ok: true });
    }
    fail("Unsupported", 405);
  }

  function memories(method, id, q, b) {
    if (!id) {
      if (method === "POST") {
        const content = String(b.content || "").trim();
        if (!content) fail("Memory is empty");
        return json(addMemory(content, b.category || "fact", b.project_id || null));
      }
      if (method === "DELETE") {
        const pid = q.get("project_id");
        S.memories = pid ? S.memories.filter((m) => m.project_id !== pid) : S.memories.filter((m) => m.project_id);
        save();
        return json({ ok: true });
      }
      const pid = q.get("project_id");
      return json(S.memories.filter((m) => (pid ? m.project_id === pid : !m.project_id)));
    }
    const m = S.memories.find((x) => x.id === id);
    if (!m) fail("Memory not found", 404);
    if (method === "PATCH") {
      if (typeof b.content === "string") m.content = b.content.trim();
      save();
      return json(m);
    }
    if (method === "DELETE") {
      S.memories = S.memories.filter((x) => x.id !== id);
      save();
      return json({ ok: true });
    }
    return json(m);
  }

  function addMemory(content, category = "fact", project_id = null) {
    const dup = S.memories.find((m) => m.content.toLowerCase() === content.toLowerCase() && m.project_id === project_id);
    if (dup) return dup;
    const m = { id: uid("mem"), content, category, project_id, created_at: now() };
    S.memories.unshift(m);
    save();
    return m;
  }

  // ----------------------------------------------------------------- files
  const TEXT_EXT =
    /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|js|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|php|sh|ya?ml|toml|ini|sql|log|tex|swift|dart|lua|r|vue|svelte)$/i;

  async function upload(init) {
    const form = init.body;
    if (!(form instanceof FormData)) fail("No file received");
    const file = form.get("file");
    if (!(file instanceof Blob)) fail("No file received");
    const project_id = form.get("project_id") || null;
    const name = file.name || "file";
    const mime = file.type || "";
    const f = { id: uid("f"), filename: name, mime, size: file.size, project_id, created_at: now(), kind: "file" };

    if (mime.startsWith("image/")) {
      f.kind = "image";
      f.url = await downscaleImage(file);
    } else if (mime === "application/pdf" || /\.pdf$/i.test(name)) {
      f.kind = "pdf";
      f.text = await pdfText(file).catch(() => "");
    } else if (mime.startsWith("text/") || TEXT_EXT.test(name) || mime.includes("json")) {
      f.kind = /\.(md|markdown|txt)$/i.test(name) ? "text" : "code";
      f.text = await file.text();
    } else if (/\.docx$/i.test(name)) {
      f.kind = "doc";
      f.text = await docxText(file).catch(() => "");
    }
    if (f.text) f.text = f.text.slice(0, 200000);
    S.files[f.id] = f;
    save();
    return json(publicFile(f));
  }

  function downscaleImage(file, max = 1600) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const src = reader.result;
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          if (scale === 1 && file.size < 1.5e6) return resolve(src);
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.86));
        };
        img.onerror = () => resolve(src);
        img.src = src;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  async function pdfText(file) {
    const ver = "4.10.38";
    const pdfjs = await import(`https://cdn.jsdelivr.net/npm/pdfjs-dist@${ver}/build/pdf.min.mjs`);
    pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${ver}/build/pdf.worker.min.mjs`;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      out.push(tc.items.map((it) => it.str).join(" "));
    }
    return out.join("\n\n");
  }

  async function docxText(file) {
    // Minimal .docx reader: find word/document.xml inside the zip (stored or deflated).
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer);
    for (let i = 0; i < buf.length - 30; i++) {
      if (dv.getUint32(i, true) !== 0x04034b50) continue;
      const method = dv.getUint16(i + 8, true);
      const csize = dv.getUint32(i + 18, true);
      const nlen = dv.getUint16(i + 26, true);
      const xlen = dv.getUint16(i + 28, true);
      const name = new TextDecoder().decode(buf.subarray(i + 30, i + 30 + nlen));
      if (name !== "word/document.xml") continue;
      const data = buf.subarray(i + 30 + nlen + xlen, i + 30 + nlen + xlen + csize);
      let xml;
      if (method === 0) xml = new TextDecoder().decode(data);
      else {
        const ds = new DecompressionStream("deflate-raw");
        xml = await new Response(new Blob([data]).stream().pipeThrough(ds)).text();
      }
      return xml
        .replace(/<\/w:p>/g, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
    }
    return "";
  }

  // ---------------------------------------------------------------- search
  function snippetAround(content, q) {
    const i = content.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return "";
    const start = Math.max(0, i - 40);
    return (start ? "…" : "") + content.slice(start, i + q.length + 60).replace(/\s+/g, " ") + "…";
  }
  function search(qRaw) {
    const q = qRaw.trim();
    if (!q) return [];
    const ql = q.toLowerCase();
    const out = [];
    for (const c of S.conversations) {
      if (c.title.toLowerCase().includes(ql)) {
        out.push({ conversation: c, snippet: "" });
        continue;
      }
      const hit = (S.messages[c.id] || []).find((m) => (m.content || "").toLowerCase().includes(ql));
      if (hit) out.push({ conversation: c, snippet: snippetAround(hit.content, q) });
    }
    for (const p of S.projects) if (p.name.toLowerCase().includes(ql)) out.push({ project: p });
    for (const f of Object.values(S.files))
      if (f.project_id && f.filename.toLowerCase().includes(ql)) out.push({ file: publicFile(f) });
    return out.slice(0, 30);
  }

  function stats() {
    const bytes = new Blob([JSON.stringify(S)]).size;
    return {
      conversations: S.conversations.length,
      messages: Object.values(S.messages).reduce((n, l) => n + l.length, 0),
      projects: S.projects.length,
      memories: S.memories.length,
      files: Object.keys(S.files).length,
      bytes,
    };
  }

  // ---------------------------------------------------------------- export
  function plainText(md) {
    return String(md)
      .replace(/```[\s\S]*?```/g, " (code block) ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_#>~|]/g, "")
      .replace(/\\\(|\\\)|\\\[|\\\]|\$\$?/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  function toMarkdown(c) {
    const lines = [`# ${c.title}`, ""];
    for (const m of S.messages[c.id] || []) {
      lines.push(m.role === "user" ? "## You" : "## Lyra", "", m.content || "", "");
      for (const img of m.meta?.images || [])
        lines.push(/^data:/.test(img.url) ? `[Image: ${img.prompt || "generated image"}]` : `![${img.prompt || "image"}](${img.url})`, "");
      const src = m.meta?.sources || [];
      if (src.length) lines.push("Sources:", ...src.map((s, i) => `${i + 1}. [${s.title}](${s.url})`), "");
    }
    return lines.join("\n");
  }
  function exportConversation(id, format) {
    const c = convById(id);
    if (!c) fail("Conversation not found", 404);
    if (format === "json") return text(JSON.stringify({ conversation: c, messages: S.messages[id] || [] }, null, 2), "application/json");
    if (format === "txt")
      return text(
        (S.messages[id] || []).map((m) => `${m.role === "user" ? "You" : "Lyra"}:\n${plainText(m.content || "")}\n`).join("\n"),
      );
    return text(toMarkdown(c), "text/markdown");
  }
  // Export menu items are plain links, so handle them before the browser navigates.
  document.addEventListener(
    "click",
    async (e) => {
      if (mode !== "local") return;
      const a = e.target && e.target.closest && e.target.closest('a[href*="/api/export/"]');
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      const path = apiPathOf(a.getAttribute("href"));
      const [p, qs] = path.split("?");
      const id = decodeURIComponent(p.split("/").pop());
      const format = new URLSearchParams(qs).get("format") || "md";
      await ensureLoaded();
      try {
        const res = exportConversation(id, format);
        const blob = await res.blob();
        const c = convById(id);
        const safe = (c?.title || "lyra-chat").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "lyra-chat";
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `${safe}.${format}`;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => (URL.revokeObjectURL(link.href), link.remove()), 1000);
      } catch (err) {
        console.error(err);
      }
    },
    true,
  );

  // -------------------------------------------------------------------- LLM
  // AI settings live in sessionStorage by default (cleared when the tab closes),
  // or localStorage when the user ticks "Remember on this device".
  // The engine baked into lyra-config.js (a Groq key by default). It makes Lyra
  // answer in well under a second instead of waiting on the free public tier.
  function builtinAI() {
    const c = (window.LYRA_CONFIG && window.LYRA_CONFIG.ai) || null;
    if (!c || !c.apiKey || !c.endpoint || !c.model) return null;
    const p = PROVIDERS[c.provider] || PROVIDERS.custom;
    return {
      ...p,
      ...c,
      provider: c.provider || "custom",
      // If the shared key is rate-limited, out of budget or down, Lyra keeps
      // answering on the free engines instead of failing the request.
      fallback: { ...PROVIDERS.free, provider: "free" },
      builtin: true,
    };
  }
  function aiConfig() {
    let c = null;
    try {
      c = JSON.parse(sessionStorage.getItem(AI_KEY) || "null");
    } catch {}
    if (!c) c = LS.get(AI_KEY, null);
    // Only a Pollinations sign-in is kept; anything else is from the old "Connect AI" panel.
    if (c && c.provider === "pollinations" && c.apiKey) return c;
    return builtinAI() || { ...PROVIDERS.free, provider: "free", builtin: true };
  }
  const isFree = () => aiConfig().provider === "free";
  function setAIConfig(cfg, remember) {
    try {
      sessionStorage.removeItem(AI_KEY);
    } catch {}
    LS.set(AI_KEY, null);
    if (cfg) {
      const v = JSON.stringify({ ...cfg, remember: !!remember });
      if (remember) LS.set(AI_KEY, JSON.parse(v));
      else
        try {
          sessionStorage.setItem(AI_KEY, v);
        } catch {}
    }
    dispatchEvent(new CustomEvent("lyra:ai", { detail: aiConfig() }));
  }
  const aiReady = () => true;
  class NeedsAIError extends Error {}
  function requireAI() {
    return aiConfig();
  }

  function friendlyError(status, detail) {
    const d = detail && detail.replace(/\s+/g, " ").slice(0, 220);
    if (/turnstile/i.test(detail || ""))
      return "Lyra's free AI only answers on the published site (gabriel13-gamer.github.io). Open Lyra there to chat for free.";
    if (status === 429) return "Lyra is handling a lot of requests right now. Give it a second and try again.";
    if (status === 401 || status === 403)
      return `The AI provider rejected the key${d ? ` (${d})` : ""}. Check it in Settings and try again.`;
    if (status === 402) return "Your AI provider balance or budget is used up. Top up or raise the budget, then try again.";
    if (status === 404) return `The AI provider couldn't find that model or endpoint${d ? ` (${d})` : ""}. Please try again.`;
    if (/request too large|input tokens per minute|ITPM|too many tokens/i.test(detail || ""))
      return "That message plus the chat history was longer than the fast engine allows in one minute. Lyra trimmed the history and retried — send it again if the reply is missing.";
    if (status === 400 && /model/i.test(d)) return `That model isn't available right now${d ? ` (${d})` : ""}. Pick another model and try again.`;
    if (status >= 500) return "The AI provider is having trouble right now. Please try again in a moment.";
    return d ? `AI request failed: ${d}` : `AI request failed (${status}).`;
  }

  // ------------------------------------------------------- request size budget
  // Keyed providers cap input tokens per minute (Groq allows 7,000), and every
  // message re-sends the thread. These helpers keep a single request small and
  // keep the running total for the minute in view.
  const TOK = (v) => Math.ceil(String(v || "").length / 4);
  const tokensOf = (list) => list.reduce((n, m) => n + TOK(m.content) + 4, 0);

  function fitToBudget(list, max) {
    const out = list.map((m) => ({ ...m }));
    if (!out.length) return out;
    const sys = out[0];
    const sysCap = Math.floor(max * 0.5);
    if (TOK(sys.content) > sysCap) {
      sys.content = sys.content.slice(0, sysCap * 4) + "\n\n[Reference material was trimmed to fit the model.]";
    }
    while (tokensOf(out) > max && out.length > 2) out.splice(1, 1);
    if (tokensOf(out) > max && out.length === 2) {
      const last = out[1];
      const room = Math.max(500, max - TOK(sys.content) - 30) * 4;
      if (last.content.length > room)
        last.content = "[Earlier part of this message was trimmed to fit the model.]\n\n" + last.content.slice(-room);
    }
    return out;
  }

  const tpmWindow = [];
  function tpmUsed() {
    const cut = Date.now() - 60000;
    while (tpmWindow.length && tpmWindow[0].at < cut) tpmWindow.shift();
    return tpmWindow.reduce((n, x) => n + x.tokens, 0);
  }
  const TPM_LIMIT = 7000;
  function noteTokens(tokens) {
    tpmWindow.push({ at: Date.now(), tokens: Math.max(0, tokens) });
  }

  // The free tier allows one request at a time per visitor, so requests are queued.
  let llmQueue = Promise.resolve();
  const waitFor = (sec) => {
    const t = String(sec || "");
    // Providers phrase this many ways: "retry after 12", "try again in 1.5s",
    // "try again in 480ms", or a bare "retry-after: 3" header.
    const m = t.match(/(?:wait|retry after|retry in|try again in|available in)[^\d]{0,12}([\d.]+)\s*(ms|s|seconds?)?/i);
    if (!m) return 0;
    let n = parseFloat(m[1]);
    if (!isFinite(n)) return 0;
    if (/^ms$/i.test(m[2] || "")) n /= 1000;
    return Math.max(0, Math.min(60, Math.ceil(n)));
  };
  const sleep = (ms, signal) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => (clearTimeout(t), reject(new DOMException("Aborted", "AbortError"))), { once: true });
    });

  // Lyra 1's engine order. Pollinations' free tier allows one reply every 45 seconds,
  // so while it cools down Lyra starts with the other free engines instead.
  function fastCfg(codey) {
    // A configured engine (Groq by default) is far faster than the free tier, so
    // it always goes first. Its fallbackModels are hedged behind it.
    const b = builtinAI();
    if (b) {
      // Coding turns go to the strongest model on the key first; chit-chat keeps
      // the fastest one.
      const models = [b.model, ...(b.fallbackModels || [])].filter((m, i, a) => m && a.indexOf(m) === i);
      if (codey) {
        const best = models.findIndex((m) => /gpt-oss-120b|coder|codestral|120b/i.test(m));
        if (best > 0) models.unshift(models.splice(best, 1)[0]);
      }
      const first = { ...b, model: models[0], code: codey };
      const alts = models.slice(1).map((m) => ({ ...b, model: m, code: codey, hedge: null, fallback: null }));
      const side = [
        { ...PROVIDERS.llm7, provider: "llm7", model: codey ? "codestral-latest" : "gpt-oss:20b", code: codey, hedge: null, fallback: null },
        { ...PROVIDERS.free, provider: "free", code: codey, hedge: null, fallback: null },
      ];
      // The shared key has a small per-minute allowance, so it quiets down after
      // busy stretches. Wait it out on the free engines instead of showing an error.
      const cooling = Date.now() < (LS.get("lyra.groqCool", 0) || 0) || tpmUsed() > TPM_LIMIT - 3500;
      if (cooling) return { ...side[0], hedge: [side[1], first, ...alts], hedgeDelay: 2500 };
      return { ...first, hedge: [...alts, ...side], hedgeDelay: 3000 };
    }
    const engine = (m) => ({ ...PROVIDERS.llm7, provider: "llm7", model: m });
    const free = { ...PROVIDERS.free, provider: "free" };
    const others = codey ? [engine("codestral-latest"), engine("gpt-oss:20b")] : [engine("gpt-oss:20b"), engine("mistral-Nemo-Instruct-2407")];
    const cooling = Date.now() < (LS.get("lyra.freeCool", 0) || 0);
    const list = cooling ? [...others, free] : [free, ...others];
    return { ...list[0], hedge: list.slice(1), hedgeDelay: cooling ? 1500 : 3000 };
  }

  // Speed: start the main engine, and if it hasn't started answering after a few
  // seconds, start the next one too. The first to answer wins; the others are cancelled.
  function hedged(messages, opts, list, delay) {
    return new Promise((resolve, reject) => {
      const ctrls = [];
      let settled = false;
      let pending = 0;
      let i = 0;
      let firstErr = null;
      let timer = 0;
      const done = (fn, v) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(v);
      };
      opts.signal?.addEventListener("abort", () => (ctrls.forEach((c) => c.abort()), done(reject, new DOMException("Aborted", "AbortError"))), { once: true });
      const launch = () => {
        if (i >= list.length) return false;
        const c = list[i++];
        const ac = new AbortController();
        ctrls.push(ac);
        pending++;
        const onWait = (sec) => {
          if (!settled && pending < 2) launch();
          if (i >= list.length) opts.onWait?.(sec);
        };
        llmRequest(messages, { ...opts, onWait, signal: ac.signal, onFallback: null, cfg: { ...c, fallback: null, hedge: null, noRetry: c.provider !== "free" } }).then(
          (r) => {
            if (settled) return ac.abort();
            ctrls.forEach((x) => x !== ac && x.abort());
            done(resolve, r);
          },
          (e) => {
            pending--;
            if (settled) return;
            if (e.name !== "AbortError") firstErr ||= e;
            if (!launch() && pending === 0) done(reject, firstErr || e);
          },
        );
        return true;
      };
      launch();
      const tick = () => {
        if (!settled && launch()) timer = setTimeout(tick, delay);
      };
      timer = setTimeout(tick, delay);
    });
  }

  async function llmRequest(messages, { stream = false, signal, maxTokens, onWait, onFallback: opts_onFallback, cfg: cfgIn } = {}) {
    const cfg = cfgIn || { ...PROVIDERS.free, provider: "free" };
    if (cfg.hedge?.length) return hedged(messages, { stream, signal, maxTokens, onWait }, [cfg, ...cfg.hedge], cfg.hedgeDelay || 3500);
    // Pollinations' free tier streams very slowly when busy, but answers a normal request in seconds.
    const payload = { model: cfg.model, messages, stream: cfg.provider === "free" ? false : stream };
    if (maxTokens) payload.max_tokens = maxTokens;
    // Code wants boring determinism; chat wants personality.
    if (cfg.code) {
      payload.temperature = 0.25;
      payload.top_p = 0.95;
    }
    if (cfg.provider === "free") payload.referrer = "lyra-ai";
    // groq's gpt-oss models spend their budget on hidden reasoning by default, which
    // both slows the first word down and can leave the visible reply empty.
    if (/^openai\/gpt-oss/i.test(cfg.model || "")) payload.reasoning_effort = "low";
    const run = async () => {
      let lastErr;
      for (let attempt = 0; attempt < 4; attempt++) {
        let res;
        try {
          res = await realFetch(cfg.endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
            },
            body: JSON.stringify(payload),
            signal,
          });
        } catch (e) {
          if (e.name === "AbortError") throw e;
          lastErr = new Error(
            cfg.provider === "ollama"
              ? "Couldn't reach Ollama. Make sure it's running and started with OLLAMA_ORIGINS set to this site."
              : "Couldn't reach Lyra's AI. Check your internet connection and try again.",
          );
          await sleep(1500 * (attempt + 1), signal);
          continue;
        }
        if (res.ok) {
          if (cfg.provider === "free") LS.set("lyra.freeCool", Date.now() + 45000);
          if (cfg.builtin) noteTokens(TOK(JSON.stringify(payload.messages)) + Math.min(1500, payload.max_tokens || 0));
          const ct = res.headers.get("content-type") || "";
          // The free tier sometimes answers 200 with a plain-text "limit reached" notice.
          if (!ct.includes("json") && !ct.includes("event-stream")) {
            const t = await res.text();
            const wait = waitFor(t);
            if (/limit reached|at its limit|queue/i.test(t) && attempt < 3) {
              onWait?.(wait || 10);
              await sleep((wait || 10) * 1000, signal);
              continue;
            }
            return new Response(JSON.stringify({ choices: [{ message: { content: t } }] }), {
              headers: { "content-type": "application/json" },
            });
          }
          return res;
        }
        let detail = "";
        try {
          detail = (await res.text()).slice(0, 300);
        } catch {}
        const tooLarge = res.status === 413 || /request too large|input tokens per minute|ITPM|too many tokens/i.test(detail);
        if (tooLarge) {
          LS.set("lyra.groqCool", Date.now() + 45000);
          if (!cfg.noShrink && messages.length > 1) {
            const smaller = fitToBudget(messages, 1600);
            if (JSON.stringify(smaller) !== JSON.stringify(messages))
              return llmRequest(smaller, { stream, signal, maxTokens, onWait, cfg: { ...cfg, noShrink: true, hedge: null, fallback: null } });
          }
        }
        const freeLimit = /FREE_LIMIT|free token allowance|limit reached/i.test(detail);
        if (freeLimit && cfg.provider === "free") LS.set("lyra.freeCool", Date.now() + (waitFor(detail) || 45) * 1000);
        lastErr = new Error(freeLimit ? "Lyra's free engines are at their limit for a moment. Please try again in a few seconds." : friendlyError(res.status, detail));
        lastErr.status = freeLimit ? 429 : res.status;
        if (cfg.builtin && (res.status === 429 || res.status >= 500)) LS.set("lyra.groqCool", Date.now() + 60000);
        if (cfg.fallback || cfg.noRetry) break;
        if (!freeLimit && res.status !== 429 && res.status < 500) break;
        const wait = Math.min(50, waitFor(detail) || 4 * (attempt + 1));
        onWait?.(wait);
        await sleep(wait * 1000, signal);
      }
      throw lastErr;
    };
    if (cfg.provider !== "free") {
      if (!cfg.fallback) return run();
      try {
        return await run();
      } catch (e) {
        if (e.name === "AbortError") throw e;
        // Out of Pollen, rate-limited or offline: answer with Lyra's free AI instead of failing.
        const why = e.status === 402 ? "is out of Pollen" : e.status === 429 ? "hit its free limit" : "didn't answer";
        dispatchEvent(new CustomEvent("lyra:fallback", { detail: { from: cfg.model, why } }));
        if (opts_onFallback) opts_onFallback(why);
        return llmRequest(messages, { stream, signal, maxTokens, onWait });
      }
    }
    const job = llmQueue.then(run, run);
    llmQueue = job.then(
      (r) => r,
      () => {},
    );
    return job;
  }

  async function llmText(messages, opts = {}) {
    const res = await llmRequest(messages, { ...opts, stream: false });
    const data = await res.json();
    return (data.choices?.[0]?.message?.content || "").trim();
  }

  async function* llmStream(messages, opts = {}) {
    const res = await llmRequest(messages, { ...opts, stream: true });
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("event-stream")) {
      const data = await res.json();
      const msg = data.choices?.[0]?.message || {};
      if (msg.reasoning || msg.reasoning_content) yield { thinking: msg.reasoning || msg.reasoning_content };
      yield { text: msg.content || "", finish: data.choices?.[0]?.finish_reason };
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const parse = function* (line) {
      if (!line.startsWith("data:")) return;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return;
      try {
        const j = JSON.parse(data);
        const ch = j.choices?.[0];
        if (!ch) return;
        const d = ch.delta || {};
        const th = d.reasoning || d.reasoning_content;
        if (th) yield { thinking: th };
        if (d.content) yield { text: d.content };
        if (ch.finish_reason) yield { finish: ch.finish_reason };
      } catch {}
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true }).replace(/\r\n?/g, "\n");
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        yield* parse(line);
      }
    }
    if (buf) yield* parse(buf);
  }

  // ----------------------------------------------------------- web search
  async function webSearch(query, signal) {
    const lang = /[ãõçáéíóúâêô]/i.test(query) ? "pt" : "en";
    const url =
      `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=5&prop=extracts|info&exintro=1&explaintext=1&exsentences=6&inprop=url`;
    const r = await realFetch(url, { signal });
    if (!r.ok) throw new Error("Search failed");
    const j = await r.json();
    const pages = Object.values(j.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    return pages.map((p) => ({ title: p.title, url: p.fullurl, snippet: (p.extract || "").slice(0, 900) }));
  }

  // --------------------------------------------------------------- images
  const IMG_VERB = "draw|paint|sketch|generate|create|make|render|design|illustrate|show me|give me|produce|imagine|desenha|desenhar|gera|gerar|cria|criar|faz|fazer|faça|mostra|pinta|pintar|crea|genera|dibuja";
  const IMG_NOUN = "image|images|picture|pictures|pic|pics|photo|photos|drawing|illustration|painting|logo|art|artwork|wallpaper|poster|icon|portrait|render|avatar|sticker|meme|imagem|imagens|foto|fotos|desenho|figura|ilustração|ilustracao|pintura|imagen|dibujo";
  const IMAGE_RE = new RegExp(`\\b(${IMG_VERB})\\b[^?!\\n]{0,60}?\\b(${IMG_NOUN})\\b|^\\s*(an?\\s+|uma?\\s+)?(${IMG_NOUN})\\s+(of|de|do|da)\\b|\\b(i want|i need|i'd like|quero|queria|preciso de)\\s+(an?|uma?|some)\\s+(${IMG_NOUN})\\b|^\\s*(please\\s+|por favor\\s+)?(draw|paint|sketch|illustrate|desenha|desenhar|pinta|dibuja)\\b`, "i");
  const IMG_FOLLOW = /^\s*(now\s+|ok\s+|and\s+|agora\s+|e\s+)?(make it|make them|change|another|again|one more|more|try|redo|same but|but|with|without|in the style|as a|faz(e|er)? (outra|mais|ela|ele)|muda|outra|mais|agora|igual mas|com|sem|en estilo|otra)\b/i;
  function cleanImagePrompt(t) {
    return (
      t
        .replace(/^\s*(please\s+|por favor\s+|hey lyra,?\s+|lyra,?\s+)?(can you\s+|could you\s+|would you\s+|podes\s+|pode\s+|consegues\s+|você pode\s+)?/i, "")
        .replace(/^(i want|i need|i'd like|eu quero|quero|queria|preciso de)\s+/i, "")
        .replace(/^(an?|uma?|some)\s+(?=(image|picture|pic|photo|drawing|illustration|painting|imagem|foto|desenho|figura|ilustração|pintura)s?\b)/i, "")
        .replace(new RegExp(`^(${IMG_VERB})(-me)?\\s+(me\\s+|for me\\s+|me uma?\\s+)?(an?\\s+|the\\s+|uma?\\s+|o\\s+|a\\s+)?`, "i"), "")
        .replace(/^(image|images|picture|pictures|pic|photo|photos|drawing|illustration|painting|artwork|render|imagem|imagens|foto|fotos|desenho|figura|ilustração|ilustracao|pintura|imagen|dibujo)\s+(of\s+|de\s+|do\s+|da\s+|showing\s+|with\s+|com\s+)?/i, "")
        .replace(/[?.!\s]+(please|pls|por favor)?[?.!\s]*$/i, "")
        .trim() || t
    );
  }
  // Is this message asking for an image? Returns the image prompt, or null.
  function imageIntent(prompt, msgs) {
    if (!prompt) return null;
    const question = /^\s*(how|what|why|when|where|which|who|explain|tell me|is|are|does|do i|should|como|porque|por que|o que|qual|quando|onde|explica|cómo|qué)\b/i.test(prompt);
    if (question && !/\b(generate|draw|paint|gera|gerar|desenha|desenhar|genera)\b/i.test(prompt)) return null;
    if (IMAGE_RE.test(prompt)) return cleanImagePrompt(prompt);
    // Short follow-up right after an image ("make it blue", "another one", "agora em anime").
    const prev = [...msgs].reverse().find((m) => m.role === "assistant" && m.content !== "");
    const last = prev?.meta?.images?.slice(-1)[0];
    if (last && prompt.length < 160 && IMG_FOLLOW.test(prompt)) return `${last.prompt}, ${prompt.replace(IMG_FOLLOW, "").trim() || "new variation"}`;
    return null;
  }
  // The model was told to answer image requests with this tag; catch it (or a refusal) in the reply.
  const IMG_TAG = /\[\[\s*IMAGE\s*:\s*([\s\S]+?)\]\]/i;
  const IMG_REFUSAL = /\b(i can(no|'|’)t|i am unable to|i'm unable to|i cannot|não (consigo|posso)|no puedo)\b[^.\n]{0,60}\b(generate|create|draw|make|produce|gerar|criar|desenhar|fazer|generar)\b[^.\n]{0,40}\b(image|picture|photo|imagem|imagens|foto|imagen)/i;
  function aspectFor(t) {
    if (/\b(16:9|wide|landscape|wallpaper|banner|panorama)\b/i.test(t)) return ["16:9", 1344, 768];
    if (/\b(9:16|portrait|vertical|phone wallpaper|story|poster)\b/i.test(t)) return ["9:16", 768, 1344];
    return ["1:1", 1024, 1024];
  }
  const blobToDataURL = (blob) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });

  // A photo reads better with a little description, but a flat logo does not, so only
  // add craft words when the prompt is not asking for a graphic design style.
  const STYLE_WORDS = /\b(logo|icon|vector|flat|minimal|line[- ]art|cartoon|anime|comic|sketch|pixel|emoji|sticker|diagram|chart|ui|mockup|wireframe|3d render|isometric)\b/i;
  const CRAFT = "sharply focused, highly detailed, natural depth of field, balanced professional lighting, crisp textures, no text";
  function craftPrompt(p) {
    if (STYLE_WORDS.test(p)) return p + ", clean crisp edges, no text, no watermark";
    return p + ", " + CRAFT;
  }

  // The free anonymous studio stamps a small badge in the bottom-right corner and
  // caps resolution, so the picture is cropped just above that badge and then
  // resampled with high-quality smoothing. Keyed providers skip this entirely.
  // A small unsharp pass: the free studio renders at 768px, so a plain upscale looks
  // soft. This brings back some edge definition without touching colours.
  function sharpenCanvas(c, amount = 0.55) {
    const g = c.getContext("2d");
    const { width: w, height: h } = c;
    if (w * h > 4.2e6) return;
    const src = g.getImageData(0, 0, w, h);
    const out = g.createImageData(w, h);
    const a = src.data, b = out.data;
    const k = amount;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        for (let cch = 0; cch < 3; cch++) {
          const self = a[i + cch];
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { b[i + cch] = self; continue; }
          const up = a[i - w * 4 + cch], dn = a[i + w * 4 + cch];
          const lf = a[i - 4 + cch], rt = a[i + 4 + cch];
          const v = self + k * (4 * self - up - dn - lf - rt) * 0.25;
          b[i + cch] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
        b[i + 3] = a[i + 3];
      }
    }
    g.putImageData(out, 0, 0);
  }

  function finishImage(blob, { crop = 0, maxEdge = 1400, sharpen = false, ratio = 0 } = {}) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const cut = Math.round(img.height * crop);
          let sw = img.width, sh = Math.max(1, img.height - cut), sx = 0, sy = 0;
          // Keep the aspect ratio the user asked for: trim the longer side, centred.
          if (ratio > 0) {
            if (sw / sh > ratio) { const nw = Math.round(sh * ratio); sx = Math.round((sw - nw) / 2); sw = nw; }
            else { const nh = Math.round(sw / ratio); sy = Math.round((sh - nh) / 2); sh = nh; }
          }
          const scale = Math.max(0.2, Math.min(2, maxEdge / Math.max(sw, sh)));
          const c = document.createElement("canvas");
          c.width = Math.round(sw * scale);
          c.height = Math.round(sh * scale);
          const g = c.getContext("2d");
          g.imageSmoothingEnabled = true;
          g.imageSmoothingQuality = "high";
          try { g.filter = "contrast(1.02) saturate(1.04)"; } catch {}
          g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
          if (sharpen) { try { sharpenCanvas(c); } catch {} }
          URL.revokeObjectURL(url);
          resolve(c.toDataURL("image/jpeg", 0.93));
        } catch (e) {
          URL.revokeObjectURL(url);
          blobToDataURL(blob).then(resolve, () => resolve(null));
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        blobToDataURL(blob).then(resolve, () => resolve(null));
      };
      img.src = url;
    });
  }

  // Google's image model is sharp, watermark-free and free to use with an AI Studio key.
  async function geminiImage(prompt, w, h, signal, apiKey) {
    const r = await realFetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal,
      },
    );
    if (!r.ok) throw new Error(friendlyError(r.status, await r.text().catch(() => "")));
    const j = await r.json();
    const parts = j.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      const inline = part.inlineData || part.inline_data;
      if (inline?.data) {
        const bytes = atob(inline.data);
        const buf = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
        return finishImage(new Blob([buf], { type: inline.mimeType || "image/png" }), { maxEdge: 1600 });
      }
    }
    throw new Error("Google did not return an image. Try a different wording.");
  }

  // Images come from three places, fastest first: a Pollinations key (no per-visitor
  // limit), an OpenAI key, then the anonymous free studio. The anonymous tier used to
  // be held back by a hard 46-second wait for every image, which is what made images
  // feel so slow. It only needs a short cool-off now and short retries on a busy 429.
  async function generateImage(prompt, w, h, signal, onWait, cfgIn) {
    const cfg = cfgIn || aiConfig();
    const clean = String(prompt || "").trim();
    if (!clean) throw new Error("What should I draw?");

    // Best quality first: Google's image model, then a Pollinations key, then OpenAI.
    if (cfg.provider === "gemini" && cfg.apiKey) {
      try {
        return await geminiImage(clean, w, h, signal, cfg.apiKey);
      } catch (e) {
        if (e.name === "AbortError") throw e;
      }
    }

    if (cfg.provider === "pollinations" && cfg.apiKey) {
      const seed = Math.floor(Math.random() * 1e9);
      const url = `https://gen.pollinations.ai/image/${encodeURIComponent(craftPrompt(clean))}?model=flux&width=${Math.min(1536, w)}&height=${Math.min(1536, h)}&seed=${seed}&nologo=true&enhance=true`;
      const r = await realFetch(url, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal });
      if (!r.ok) throw new Error(friendlyError(r.status, await r.text().catch(() => "")));
      const blob = await r.blob();
      if (!blob.type.startsWith("image/")) throw new Error("Image generation failed. Please try again.");
      return finishImage(blob, { maxEdge: 1600 });
    }

    if (cfg.provider === "openai" && cfg.apiKey) {
      const size = w > h ? "1536x1024" : h > w ? "1024x1536" : "1024x1024";
      const r = await realFetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({ model: "gpt-image-1", prompt: clean, size, n: 1 }),
        signal,
      });
      if (!r.ok) throw new Error(friendlyError(r.status, await r.text().catch(() => "")));
      const j = await r.json();
      const b64 = j.data?.[0]?.b64_json;
      if (b64) return `data:image/png;base64,${b64}`;
      if (j.data?.[0]?.url) return j.data[0].url;
      throw new Error("Image generation failed. Please try again.");
    }

    // Anonymous free studio: one image every 45s per visitor, so keep a gap and
    // lean on retry-after when it says it is busy. The model is small, so the
    // prompt carries the quality and the badge is cropped away afterwards.
    const gap = 3000 - (Date.now() - (LS.get("lyra.lastImage", 0) || 0));
    if (gap > 0) await sleep(gap, signal);

    const badged = Math.min(1440, Math.round(h * 1.09));
    const draw = craftPrompt(clean);
    let last = "Lyra's image studio is busy. Please try again in a few seconds.";
    let wait = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      if (wait) {
        onWait?.(Math.min(45, wait));
        await sleep(wait * 1000, signal);
      }
      const seed = Math.floor(Math.random() * 1e9);
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(draw)}?width=${Math.min(1440, w)}&height=${badged}&seed=${seed}&model=flux&nologo=true&enhance=true&referrer=lyra-ai`;
      let r;
      try {
        r = await realFetch(url, { signal });
      } catch (e) {
        if (e.name === "AbortError") throw e;
        wait = 1.5;
        continue;
      }
      if (r.ok) {
        const blob = await r.blob();
        if (blob.type.startsWith("image/")) {
          LS.set("lyra.lastImage", Date.now());
          return finishImage(blob, { crop: 0.078, maxEdge: 1400, sharpen: true, ratio: w / h });
        }
        wait = 1.5;
        continue;
      }
      const t = await r.text().catch(() => "");
      const limited = r.status === 429 || /FREE_LIMIT|limit reached|queue/i.test(t);
      if (r.status < 500 && !limited) {
        last = friendlyError(r.status, t);
        break;
      }
      if (r.status === 429 || limited) LS.set("lyra.lastImage", Date.now());
      last = "Lyra's image studio is busy. Please try again in a few seconds.";
      wait = Math.min(40, waitFor(t) || 2 + attempt * 2);
    }
    throw new Error(last);
  }

  // --------------------------------------------------------------- memory
  const REMEMBER_RE = /^\s*(please\s+)?(remember|don'?t forget|note)\s+(that\s+)?(.{3,300})$/i;
  const FACT_RES = [
    /\bmy name is ([A-ZÀ-Ý][\p{L}'-]+(?:\s[A-ZÀ-Ý][\p{L}'-]+)?)/u,
    /\bI(?:'m| am) (?:a|an) ([\p{L} -]{3,40}?)(?:[.,!]|$)/iu,
    /\bI live in ([\p{L} ,'-]{2,40}?)(?:[.,!]|$)/iu,
    /\bI(?: really)? (?:love|like|prefer) ([\p{L} ,'-]{3,50}?)(?:[.!]|$)/iu,
  ];
  function factsFrom(t) {
    const out = [];
    const m0 = t.match(FACT_RES[0]);
    if (m0) out.push(`Their name is ${m0[1]}`);
    const m1 = t.match(FACT_RES[1]);
    if (m1) out.push(`They are a ${m1[1].trim()}`);
    const m2 = t.match(FACT_RES[2]);
    if (m2) out.push(`They live in ${m2[1].trim()}`);
    const m3 = t.match(FACT_RES[3]);
    if (m3) out.push(`They like ${m3[1].trim()}`);
    return out.filter((f) => !S.memories.some((m) => m.content.toLowerCase() === f.toLowerCase()));
  }

  // ---------------------------------------------------------- system prompt
  function systemPrompt({ conv, preset, tool, clock, sources, prompt }) {
    const st = S.settings || {};
    const p = conv.project_id ? projById(conv.project_id) : null;
    const parts = [
      "You are Lyra 1, the AI model of Lyra AI, created by Gabriel Gonçalves. Your name is Lyra. You are warm, sharp, fast and genuinely helpful. You explain clearly, think carefully, and admit uncertainty instead of guessing.",
      "You can chat, write and debug code in any language, search the web, and generate images. When the user asks you to create, draw, design or generate any image, picture, photo, logo or art, reply with exactly one line and nothing else: [[IMAGE: a detailed English description of the image]]. Lyra then draws it. Never say you can't generate images, and never just write a prompt for another tool.",
      "If asked which model you are, say you are Lyra 1, Lyra AI's model, which runs on open-source AI models. Never claim to be ChatGPT, GPT, Claude, Gemini or Mistral.",
      "Format answers in Markdown. Use headings and lists only when they help. Use fenced code blocks with a language tag for code. Write math with \\( ... \\) inline and \\[ ... \\] for display.",
      "You cannot browse the live web unless search results are provided below, and you cannot see images the user attaches (only their filenames).",
    ];
    if (clock?.local) parts.push(`The user's local time is ${clock.local}${clock.tz ? ` (${clock.tz})` : ""}.`);
    if (S.user?.name) parts.push(`The user's name is ${S.user.name}.`);
    if (st.language && st.language !== "auto") parts.push(`Always reply in ${st.language}.`);
    else parts.push("Reply in the same language the user writes in.");
    const length = { concise: "Keep answers short and to the point.", detailed: "Give thorough, detailed answers." }[st.responseLength];
    if (length) parts.push(length);
    if (st.tone && st.tone !== "friendly") parts.push(`Use a ${st.tone} tone.`);
    if (st.aboutMe) parts.push(`About the user: ${st.aboutMe}`);
    if (st.customInstructions) parts.push(`The user's custom instructions (follow them): ${st.customInstructions}`);
    if (preset.id === "fast") parts.push("Be fast and concise: answer in as few words as fully solves the request.");
    if (preset.id === "creative") parts.push("Be imaginative, vivid and original. Offer bold ideas and polished prose.");
    if (preset.id === "code")
      parts.push(
        "You are an expert software engineer. Give correct, idiomatic, production-quality code in fenced blocks with the language tag. Explain the key decisions briefly, point out bugs and edge cases, and prefer complete runnable examples. " +
          "Rules: write the whole file or function, never placeholders like '...rest of code' unless the user asked for a snippet; keep imports and closing tags; match the language and versions the user is using; re-read the code before answering and fix syntax or logic mistakes you find; if a request is ambiguous, state the assumption you chose in one line and continue.",
      );
    if (preset.id === "tutor" && tool !== "study")
      parts.push("Act as a patient tutor. Explain step by step with simple examples, check understanding with a short question, and give hints before full solutions.");
    if (preset.id === "reason" || tool === "think") parts.push("Reason step by step and double-check your work before giving the final answer.");
    if (tool === "study")
      parts.push(
        "Act as a patient tutor. Teach step by step, check understanding with a short question, give hints before full solutions, and end with a 2-3 question mini quiz when it fits.",
      );
    if (tool === "run_python")
      parts.push("The user wants code-based analysis. Write clear Python in a code block and explain the expected output. You cannot execute code in local mode, so say so briefly.");
    if (st.memoryEnabled !== false) {
      const mem = S.memories.filter((m) => !m.project_id || m.project_id === conv.project_id).slice(0, 40);
      if (mem.length) parts.push("Things you remember about the user:\n" + mem.map((m) => `- ${m.content}`).join("\n"));
    }
    if (p) {
      parts.push(`This chat belongs to the project "${p.name}".`);
      if (p.instructions) parts.push(`Project instructions: ${p.instructions}`);
      const files = Object.values(S.files).filter((f) => f.project_id === p.id && f.text);
      let budget = 40000;
      for (const f of files) {
        if (budget <= 0) break;
        const chunk = f.text.slice(0, Math.min(budget, 15000));
        budget -= chunk.length;
        parts.push(`Project file "${f.filename}":\n"""\n${chunk}\n"""`);
      }
    }
    if (sources?.length)
      parts.push(
        "Search results (cite them inline like [1], [2] when you use them):\n" +
          sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.snippet}`).join("\n\n"),
      );
    // Teammate personas and connected accounts are optional add-ons installed by
    // their own scripts; they simply add a paragraph when they are present.
    try {
      const team = window.__LYRA_TEAM__?.promptBlockFor?.(prompt || "");
      if (team) parts.push(team);
    } catch {}
    try {
      const conn = window.__LYRA_CONN__?.promptBlock?.();
      if (conn) parts.push(conn);
    } catch {}
    return parts.join("\n\n");
  }

  function historyFor(msgs, budget = 90000) {
    const out = [];
    let total = 0;
    for (let i = msgs.length - 1; i >= 0 && out.length < 40; i--) {
      const m = msgs[i];
      if (m.role !== "user" && m.role !== "assistant") continue;
      let content = m.content || "";
      if (m.role === "user" && m.meta?.attachments?.length) {
        for (const a of m.meta.attachments) {
          const f = S.files[a.id];
          if (f?.text) content += `\n\n[Attached file "${f.filename}"]\n"""\n${f.text.slice(0, 20000)}\n"""`;
          else content += `\n\n[Attached ${f?.kind || "file"}: ${a.filename}]`;
        }
      }
      if (m.role === "assistant" && m.meta?.images?.length)
        content += `\n\n[You generated ${m.meta.images.length} image(s): ${m.meta.images.map((x) => x.prompt).join("; ")}]`;
      if (!content.trim()) continue;
      total += content.length;
      if (total > budget && out.length) break;
      out.unshift({ role: m.role, content });
    }
    return out;
  }

  const NEEDS_FRESH =
    /\b(latest|news|today|tonight|yesterday|this week|current(ly)?|right now|recent(ly)?|202[4-9]|who (won|is the)|price of|weather|score|release date|look up|search (for|the web))\b/i;

  // Fast, offline chat title: drop filler words, keep the topic, capitalize.
  function quickTitle(t) {
    let x = String(t).replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();
    x = x
      .replace(/^((hey|hi|hello|ok|okay|so|please|pls|yo)( there| lyra)?[,!.\s]+)+/i, "")
      .replace(/^(can|could|would|will) you (please )?/i, "")
      .replace(/^(i (want|need|would like) (you )?to|help me( to)?|tell me|show me|give me|explain( to me)?|how do i|how to)\s+/i, (m) =>
        /explain|how/i.test(m) ? m.replace(/\s+$/, " ") : "",
      )
      .replace(/[?!.]+$/, "");
    const list = x.split(" ").filter(Boolean).slice(0, 7);
    while (list.length > 2 && /^(to|me|like|i|a|an|the|of|and|for|with|in|on|my|is|are|please)$/i.test(list[list.length - 1])) list.pop();
    const words = list.join(" ");
    const out = words.length > 52 ? words.slice(0, 50).replace(/\s+\S*$/, "") + "…" : words;
    return out ? out[0].toUpperCase() + out.slice(1) : "";
  }

  // ------------------------------------------------------------------ chat
  function chat(b, signal) {
    const enc = new TextEncoder();
    let ctrl;
    let closed = false;
    const upstream = new AbortController();
    const stream = new ReadableStream({
      start(c) {
        ctrl = c;
      },
      cancel() {
        closed = true;
        upstream.abort();
      },
    });
    const send = (ev) => {
      if (closed) return;
      try {
        ctrl.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
      } catch {}
    };
    const finish = () => {
      if (closed) return;
      closed = true;
      try {
        ctrl.close();
      } catch {}
    };
    let asst = null;
    signal?.addEventListener("abort", () => {
      upstream.abort();
      if (asst) {
        asst.meta = { ...asst.meta, stopped: true };
        save();
      }
      if (!closed) {
        closed = true;
        try {
          ctrl.error(new DOMException("The user aborted a request.", "AbortError"));
        } catch {}
      }
    });

    (async () => {
      const t = now();
      let conv = b.conversation_id ? convById(b.conversation_id) : null;
      if (!conv) {
        conv = {
          id: uid("c"),
          title: "New chat",
          project_id: b.project_id || null,
          pinned: 0,
          archived: 0,
          created_at: t,
          updated_at: t,
        };
        S.conversations.unshift(conv);
      }
      const msgs = (S.messages[conv.id] ||= []);
      const preset = presetOf(b.model || S.settings.defaultModel);
      let userMsg = null;
      const md = b.mode || "new";

      if (md === "new") {
        userMsg = {
          id: uid("m"),
          role: "user",
          content: b.content || "",
          meta: {
            attachments: (b.file_ids || []).map((id) => publicFile(S.files[id])).filter(Boolean),
            force_tool: b.force_tool || null,
          },
          created_at: t,
        };
        msgs.push(userMsg);
      } else if (md === "edit") {
        const i = msgs.findIndex((m) => m.id === b.message_id);
        if (i < 0) throw new Error("Message not found");
        msgs[i] = { ...msgs[i], content: b.content || "" };
        msgs.splice(i + 1);
        userMsg = msgs[i];
      } else if (md === "regenerate") {
        const i = msgs.map((m) => m.role).lastIndexOf("user");
        msgs.splice(i + 1);
        userMsg = msgs[i] || null;
      } else if (md === "continue") {
        for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === "assistant") { asst = msgs[i]; break; }
      }

      if (!asst) {
        asst = { id: uid("m"), role: "assistant", content: "", meta: { model: preset.label }, created_at: t };
        msgs.push(asst);
      }
      asst.meta = { ...asst.meta, stopped: false, truncated: false, error: undefined };
      conv.updated_at = t;
      save();

      send({
        type: "start",
        conversation_id: conv.id,
        assistant_message_id: asst.id,
        user_message_id: userMsg?.id,
        model: preset.label,
      });

      const lastUser = [...msgs].reverse().find((m) => m.role === "user");
      let cfg = null;
      try {
        cfg = cfgFor(preset);
      } catch (e) {
        asst.meta.error = e.message;
        send({ type: "error", message: e.message });
        dispatchEvent(new CustomEvent("lyra:need-pollinations", { detail: { model: preset.label } }));
      }
      if (!cfg) {
        if (conv.title === "New chat" && lastUser?.content) {
          conv.title = quickTitle(lastUser.content) || "New chat";
          send({ type: "title", conversation_id: conv.id, title: conv.title });
        }
        send({ type: "done" });
        save();
        return finish();
      }
      const prompt = (md === "continue" ? "" : lastUser?.content || "").trim();
      if (!preset.model && (cfg.provider === "free" || cfg.builtin)) {
        const codey =
          preset.id === "code" ||
          /```|\b(code|function|bug|error|debug|python|javascript|typescript|java|c\+\+|html|css|sql|react|regex|api|script|código|programa|compile|syntax|stack trace|traceback|exception|refactor|unit test|npm|pip|docker|git)\b/i.test(
            lastUser?.content || "",
          );
        cfg = fastCfg(codey);
      }
      const tool = md === "continue" ? null : userMsg?.meta?.force_tool || lastUser?.meta?.force_tool || null;
      const st = S.settings || {};

      // Explicit "remember ..." requests and simple personal facts.
      if (prompt && md !== "continue" && st.memoryEnabled !== false) {
        const rm = prompt.match(REMEMBER_RE);
        const facts = rm ? [rm[4].replace(/[.!]+$/, "")] : st.memoryMode === "never" ? [] : factsFrom(prompt);
        for (const fact of facts) {
          if (rm || st.memoryMode === "always") {
            const mem = addMemory(fact, "fact", null);
            asst.meta.memory_suggestions = [...(asst.meta.memory_suggestions || []), { ...mem, state: "saved" }];
            send({ type: "memory_saved", memory: mem });
          } else {
            const sug = { content: fact, category: "fact" };
            asst.meta.memory_suggestions = [...(asst.meta.memory_suggestions || []), sug];
            send({ type: "memory_suggestion", memory: sug });
          }
        }
      }

      // Image generation.
      const imgPrompt = tool === "generate_image" ? cleanImagePrompt(prompt) : !tool && st.toolImage !== false ? imageIntent(prompt, msgs) : null;
      async function runImage(p) {
        const [ratio, w, h] = aspectFor(prompt + " " + p);
        send({ type: "image_pending", prompt: p, aspect_ratio: ratio });
        try {
          const t0 = Date.now();
          let waited = false;
          const url = await generateImage(p, w, h, upstream.signal, (sec) => {
            waited = true;
            send({ type: "tool_start", name: "image_wait", label: "Getting your image ready", detail: `the image studio is busy, retrying in about ${sec}s` });
          }, cfg);
          if (waited) send({ type: "tool_end", name: "image_wait", label: "Image ready", detail: `${((Date.now() - t0) / 1000).toFixed(1)}s` });
          const image = { id: uid("img"), url, prompt: p, aspect_ratio: ratio };
          asst.meta.images = [...(asst.meta.images || []), image];
          send({ type: "image", image });
          const pt = /[ãõçâêô]|\b(uma?|gera|gerar|cria|criar|faz|faça|desenha|imagem|foto|agora|estilo|quero)\b/i.test(prompt);
          const line = pt
            ? `Aqui está a tua imagem: **${p}**. Queres que experimente outro estilo, ambiente ou enquadramento?`
            : `Here's your image: **${p}**. Want me to try a different style, mood or framing?`;
          asst.content = line;
          send({ type: "text", text: line });
        } catch (e) {
          if (e.name === "AbortError") return false;
          asst.meta.error = e.message;
          send({ type: "error", message: e.message });
        }
        await finalize(conv, msgs, md, prompt);
        send({ type: "done" });
        save();
        finish();
        return true;
      }
      if (imgPrompt && prompt) return void (await runImage(imgPrompt));

      // Web search (Wikipedia, free and CORS-friendly).
      let sources = null;
      const wantsSearch =
        tool === "web_search" || (!tool && prompt && (st.webSearch === "always" || (st.webSearch !== "never" && NEEDS_FRESH.test(prompt))));
      if (wantsSearch && prompt) {
        send({ type: "tool_start", name: "web_search", label: "Searching the web", detail: prompt.slice(0, 120) });
        try {
          const results = await webSearch(prompt.slice(0, 200), upstream.signal);
          sources = results;
          asst.meta.sources = results.map(({ title, url }) => ({ title, url }));
          asst.meta.tools = [
            { name: "web_search", label: "Searched Wikipedia", detail: `${results.length} results for “${prompt.slice(0, 60)}”` },
          ];
          send({ type: "tool_end", name: "web_search", label: "Searched Wikipedia", detail: `${results.length} results` });
          if (results.length) send({ type: "sources", sources: asst.meta.sources });
        } catch (e) {
          if (e.name === "AbortError") return;
          send({ type: "tool_end", name: "web_search", label: "Search unavailable", error: e.message });
        }
      }

      let messages = [
        { role: "system", content: systemPrompt({ conv, preset, tool, clock: b.clock, sources, prompt }) },
        // A shared key has a per-minute token allowance, so long chats send only
        // the recent part; a personal key can afford the whole thread.
        ...historyFor(md === "continue" ? msgs : msgs.filter((m) => m !== asst), cfg && cfg.builtin ? (cfg.code ? 22000 : 14000) : 90000),
      ];
      // Hard ceiling on a single request, measured in tokens rather than
      // characters, because that is what the provider actually counts.
      if (cfg && cfg.builtin) messages = fitToBudget(messages, cfg.code ? 4200 : 3600);
      if (md === "continue") messages.push({ role: "user", content: "Continue exactly where you stopped. Do not repeat anything." });

      try {
        let waiting = false;
        let holding = true;
        const onWait = (sec) => {
          if (waiting) return;
          waiting = true;
          // Lyra switches engines quietly; only keyed models show a notice.
          if (cfg.apiKey) send({ type: "tool_start", name: "queue", label: "The model is busy, retrying", detail: `retrying in about ${sec}s` });
          else waiting = false;
        };
        const onFallback = () => (asst.meta.model = `Lyra Free (${preset.label} unavailable)`);
        for await (const chunk of llmStream(messages, { signal: upstream.signal, onWait, onFallback, cfg })) {
          if (waiting) {
            waiting = false;
            send({ type: "tool_end", name: "queue", label: "Back on track" });
          }
          if (chunk.thinking) {
            asst.meta.thinking = (asst.meta.thinking || "") + chunk.thinking;
            send({ type: "thinking", text: chunk.thinking });
          }
          if (chunk.text) {
            asst.content += chunk.text;
            // Hold back the start of the reply until we know it isn't an image tag.
            if (holding) {
              const head = asst.content.trimStart();
              if (head.length < 8 ? "[[IMAGE:".startsWith(head.toUpperCase()) || head === "" : /^\[\[\s*IMAGE/i.test(head)) continue;
              holding = false;
              send({ type: "text", text: asst.content });
            } else send({ type: "text", text: chunk.text });
            save();
          }
          if (chunk.finish === "length") {
            asst.meta.truncated = true;
            send({ type: "truncated" });
          }
        }
        // The model asked for an image (or wrongly said it can't make one): make it.
        const tag = asst.content.match(IMG_TAG);
        if (tag || (st.toolImage !== false && IMG_REFUSAL.test(asst.content))) {
          const p = tag ? tag[1].trim() : cleanImagePrompt(prompt);
          asst.content = "";
          asst.meta.thinking = undefined;
          send({ type: "replace", text: "" });
          return void (await runImage(p));
        }
        if (holding && asst.content) send({ type: "text", text: asst.content });

        // Connected accounts: the model can ask for one GitHub or Gmail action, we
        // run it here, then it writes the real answer with the result in hand.
        try {
          const conns = window.__LYRA_CONN__;
          const calls = conns?.extract ? conns.extract(asst.content) : [];
          if (calls.length) {
            const call = calls[0];
            const cleaned = asst.content.replace(/```lyra-tool[\s\S]*?```/gi, "").trim();
            asst.content = cleaned;
            send({ type: "replace", text: cleaned });
            const lbl = conns.label(call.tool);
            send({ type: "tool_start", name: call.tool, label: lbl, detail: JSON.stringify(call.args || {}).slice(0, 140) });
            const res = await conns.runTool(call.tool, call.args);
            send({
              type: "tool_end",
              name: call.tool,
              label: lbl,
              detail: res.ok ? "done" : res.text.slice(0, 140),
              error: res.ok ? undefined : res.text,
            });
            asst.meta.tools = [...(asst.meta.tools || []), { name: call.tool, label: lbl, detail: res.ok ? "done" : res.text.slice(0, 90) }];
            let follow = [
              ...messages,
              { role: "assistant", content: cleaned || "(using a connected account)" },
              {
                role: "user",
                content: `Result of ${call.tool}:\n${res.text}\n\nAnswer the user's last message using this result. Do not call another tool.`,
              },
            ];
            if (cfg && cfg.builtin) follow = fitToBudget(follow, cfg.code ? 4200 : 3600);
            let extra = "";
            for await (const chunk of llmStream(follow, { signal: upstream.signal, cfg })) {
              if (chunk.text) {
                extra += chunk.text;
                asst.content = cleaned ? cleaned + "\n\n" + extra : extra;
                send({ type: "text", text: chunk.text });
              }
            }
          }
        } catch (e) {
          if (e.name === "AbortError") return;
        }

        if (!asst.content.trim() && !asst.meta.thinking) {
          asst.meta.error = "Lyra got an empty answer. Please try again.";
          send({ type: "error", message: asst.meta.error });
        }
      } catch (e) {
        if (e.name === "AbortError") return;
        asst.meta.error = e.message || "Connection lost. Please try again.";
        send({ type: "error", message: asst.meta.error });
      }
      await finalize(conv, msgs, md, prompt);
      send({ type: "done" });
      save();
      finish();

      async function finalize(c, list, mdx, firstPrompt) {
        c.updated_at = now();
        if (asst?.content) asst.content = asst.content.replace(/\n+\s*-{3,}\s*\n+[^\n]*(Pollinations|🌸)[\s\S]*$/i, "").trimEnd();
        if (c.title === "New chat" && mdx !== "continue" && firstPrompt) {
          let title = "";
          if (!cfg?.apiKey || cfg.builtin) title = quickTitle(firstPrompt);
          if (!title && cfg?.apiKey) try {
            title = await Promise.race([
              llmText(
                [
                  {
                    role: "system",
                    content: "Write a short title (2 to 6 words) for a chat that starts with the user's message. Reply with the title only, no quotes, no punctuation at the end, same language as the message.",
                  },
                  { role: "user", content: firstPrompt.slice(0, 800) },
                ],
                { maxTokens: 400, cfg },
              ),
              new Promise((r) => setTimeout(() => r(""), 9000)),
            ]);
          } catch {}
          title = (title || "").replace(/^["'#\s*]+|["'.\s*]+$/g, "").split("\n")[0].slice(0, 60);
          if (!title) title = firstPrompt.split(/\s+/).slice(0, 6).join(" ").slice(0, 60);
          c.title = title || "New chat";
          send({ type: "title", conversation_id: c.id, title: c.title });
        }
      }
    })().catch((e) => {
      if (e && e.name === "AbortError") return;
      send({ type: "error", message: (e && e.message) || "Something went wrong" });
      finish();
    });

    return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
  }

  // ------------------------------------------------------ Pollinations sign-in
  // OAuth 2.1 authorization-code flow with PKCE, run entirely in the browser.
  const OAUTH_KEY = "lyra.oauth";
  const b64url = (bytes) =>
    btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const redirectUri = () => location.origin + location.pathname;

  async function connectPollinations(remember) {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
    sessionStorage.setItem(OAUTH_KEY, JSON.stringify({ verifier, state, remember: !!remember, hash: location.hash }));
    const q = new URLSearchParams({
      response_type: "code",
      redirect_uri: redirectUri(),
      scope: "profile",
      models: "text,image",
      budget: "5",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    location.href = `https://enter.pollinations.ai/authorize?${q}`;
  }

  let oauthNotice = null;
  (function handleOAuthReturn() {
    const qs = new URLSearchParams(location.search);
    // Legacy fragment flow: #api_key=sk_...
    if (/(^#|&)api_key=/.test(location.hash)) {
      const h = new URLSearchParams(location.hash.slice(1));
      const key = h.get("api_key");
      if (key) {
        const prov = PROVIDERS.pollinations;
        setAIConfig({ provider: "pollinations", endpoint: prov.endpoint, model: prov.model, apiKey: key }, false);
        oauthNotice = { ok: true, text: "Connected to Pollinations." };
      }
      history.replaceState(null, "", location.pathname + location.search + "#/");
    }
    if (!qs.has("code") && !qs.has("error")) return;
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(OAUTH_KEY) || "null");
    } catch {}
    sessionStorage.removeItem(OAUTH_KEY);
    const code = qs.get("code");
    const state = qs.get("state");
    const err = qs.get("error");
    history.replaceState(null, "", location.pathname + (saved?.hash || "#/"));
    if (err) {
      oauthNotice = { ok: false, text: err === "access_denied" ? "Pollinations sign-in was cancelled." : `Pollinations sign-in failed: ${err}` };
      return;
    }
    if (!saved || saved.state !== state) {
      oauthNotice = { ok: false, text: "Pollinations sign-in expired. Please try again." };
      return;
    }
    oauthNotice = { ok: true, text: "Finishing Pollinations sign-in…", pending: true };
    realFetch("https://enter.pollinations.ai/api/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri(), code_verifier: saved.verifier }),
    })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || `HTTP ${r.status}`);
        const prov = PROVIDERS.pollinations;
        setAIConfig({ provider: "pollinations", endpoint: prov.endpoint, model: prov.model, apiKey: j.access_token }, saved.remember);
        oauthNotice = { ok: true, text: "Connected to Pollinations. You're ready to chat." };
        try {
          const u = await realFetch("https://enter.pollinations.ai/api/oauth/userinfo", {
            headers: { Authorization: `Bearer ${j.access_token}` },
          }).then((x) => x.json());
          await ensureLoaded();
          const name = u.name || u.preferred_username;
          if (name && !S.user.name) {
            S.user = { ...S.user, name };
            save();
          }
          const c = aiConfig();
          if (c) setAIConfig({ ...c, account: u.preferred_username || u.name || "" }, saved.remember);
        } catch {}
      })
      .catch((e) => {
        oauthNotice = { ok: false, text: `Pollinations sign-in failed: ${e.message}` };
      })
      .finally(() => dispatchEvent(new CustomEvent("lyra:ai", { detail: aiConfig() })));
  })();

  async function listModels(cfg) {
    const url = cfg.endpoint.replace(/\/chat\/completions\/?$/, "/models");
    const r = await realFetch(url, { headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {} });
    if (!r.ok) throw new Error(friendlyError(r.status, await r.text().catch(() => "")));
    const j = await r.json();
    return (j.data || j.models || j || []).map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean).sort();
  }

  async function testAI(cfg) {
    const r = await realFetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
      body: JSON.stringify({ model: cfg.model, messages: [{ role: "user", content: "Reply with: OK" }], max_tokens: 400 }),
    });
    if (!r.ok) throw new Error(friendlyError(r.status, await r.text().catch(() => "")));
    return true;
  }

  // ------------------------------------------------------------ public API
  // Short spoken replies for Live voice mode, using the same fast engines as chat.
  async function* quickReply(history, { signal, lang } = {}) {
    const a = currentAccount();
    const sys =
      "You are Lyra 1, the AI model of Lyra AI, created by Gabriel Gonçalves. You are in a live voice conversation" +
      (a ? ` with ${firstName(a.name)}` : "") +
      ". Speak naturally and warmly, like a friend on a call. Keep replies short: one to three sentences unless asked for more. " +
      "Never use markdown, lists, code blocks, emojis or links, because your words are read aloud. " +
      "Always reply in the language the user speaks" + (lang ? ` (their device language is ${lang})` : "") + ". " +
      "If asked, you run on open-source AI models; never claim to be ChatGPT, Claude or another company's model.";
    yield* llmStream([{ role: "system", content: sys }, ...history.slice(-12)], { signal, cfg: fastCfg(false), maxTokens: 300 });
  }

  window.__LYRA_LOCAL__ = {
    quickReply,
    get mode() {
      return mode;
    },
    detectMode,
    PROVIDERS,
    aiConfig,
    aiReady,
    setAIConfig,
    connectPollinations,
    disconnectPollinations() {
      setAIConfig(null);
    },
    get pollinationsConnected() {
      return !!polliKey();
    },
    get pollinationsAccount() {
      return aiConfig().account || "";
    },
    accounts: {
      current: () => (currentAccount() ? publicUser(currentAccount()) : null),
      last: () => {
        const a = accounts().find((x) => x.id === LS.get("lyra.lastAccount", null));
        return a ? { name: a.name, first_name: firstName(a.name), email: a.email } : null;
      },
      exists: (email) => !!acctByEmail(email),
      // Adopt an account that lives on the private service: mirror it here so
      // chats, settings and the signed-in session work off the same id.
      async adopt({ id, name, email, salt, hash }) {
        if (!id) throw new Error("That account details are incomplete.");
        const rec = {
          id,
          name: String(name || "").slice(0, 60),
          email: normEmail(email),
          salt: salt || "",
          hash: hash || "",
          created_at: now(),
          pending: false,
        };
        saveAccounts([...accounts().filter((x) => x.id !== id), rec]);
        await switchAccount(id, true);
        return publicUser(rec);
      },
      requestReset,
      checkReset: async (e, c) => (await checkReset(e, c), true),
      resetPassword,
      resendVerify,
      verifyEmail,
      async changePassword(oldPw, newPw) {
        const a = currentAccount();
        if (!a) fail("Sign in first.");
        if (!sameHash(await pbkdf2(String(oldPw || ""), a.salt), a.hash)) fail("Your current password isn't right.");
        if (String(newPw || "").length < 8) fail("Your new password needs at least 8 characters.");
        const salt = newSalt();
        updateAccount(a.id, { salt, hash: await pbkdf2(newPw, salt) });
        return true;
      },
      async deleteAccount(pw) {
        const a = currentAccount();
        if (!a) fail("Sign in first.");
        if (!sameHash(await pbkdf2(String(pw || ""), a.salt), a.hash)) fail("That password isn't right.");
        const key = "state:" + a.id;
        saveAccounts(accounts().filter((x) => x.id !== a.id));
        try {
          await idbSet(key, null);
        } catch {}
        loaded = null;
        setSession(null);
        return true;
      },
    },
    listModels,
    testAI,
    get oauthNotice() {
      return oauthNotice;
    },
    forceMode(m) {
      LS.set("lyra.mode", m === "local" || m === "server" ? m : null);
      location.reload();
    },
    setServer(url) {
      LS.set("lyra.apiBase", url || null);
      LS.set("lyra.mode", null);
      location.reload();
    },
    stats: async () => (await ensureLoaded(), stats()),
    backup: async () => (await ensureLoaded(), S),
    async restore(data) {
      if (!data || !Array.isArray(data.conversations)) throw new Error("That file isn't a Lyra backup.");
      S = { ...freshState(), ...data };
      if (currentAccount()) S.user = publicUser(currentAccount());
      await save(true);
    },
    async reset() {
      S = freshState();
      if (currentAccount()) S.user = publicUser(currentAccount());
      await save(true);
    },
  };

  detectMode();
})();
