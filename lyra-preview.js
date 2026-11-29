/* Lyra code preview
 * ---------------------------------------------------------------------------
 * Adds a "Preview" button next to Copy on every code block that can actually
 * run in a browser (HTML, SVG, CSS and JavaScript), so you can see the result
 * instead of guessing. Everything runs in a sandboxed iframe: no access to the
 * page, your chats or your keys.
 */
(() => {
  "use strict";
  if (window.__LYRA_PREVIEW__) return;

  const pt = () => /^pt/i.test(navigator.language || "");
  const T = (en, p) => (pt() ? p : en);

  const RUNNABLE = /^(html|htm|xhtml|xml|svg|css|scss|less|js|javascript|jsx|mjs|ts|typescript|tsx|vue|svelte)$/i;

  const css = `
  [data-testid="code-block"]{content-visibility:auto;contain-intrinsic-size:auto 260px}
  .lp-btn{border-radius:8px;padding:5px 9px;font-size:11px;font-weight:600;line-height:1;display:inline-flex;align-items:center;gap:5px;
    color:hsl(var(--foreground));border:1px solid hsl(var(--border));background:hsl(var(--primary)/.12);transition:transform .15s,background .2s}
  .lp-btn:hover{background:hsl(var(--primary)/.24);transform:translateY(-1px)}
  .lp-btn svg{width:13px;height:13px}
  .lp-wrap{position:fixed;inset:0;z-index:9997;display:flex;flex-direction:column;padding:18px;gap:10px;
    background:hsl(var(--background)/.9);backdrop-filter:blur(14px);animation:lpIn .22s ease both}
  @keyframes lpIn{from{opacity:0;transform:scale(.995)}to{opacity:1;transform:none}}
  .lp-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .lp-title{font-size:13px;font-weight:650;opacity:.85;margin-right:auto;font-family:ui-monospace,monospace}
  .lp-top button{height:32px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid hsl(var(--border));
    background:hsl(var(--secondary,var(--muted)));transition:transform .15s,background .2s}
  .lp-top button:hover{transform:translateY(-1px);background:hsl(var(--accent,var(--muted)))}
  .lp-top button.on{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:transparent}
  .lp-stage{flex:1;min-height:0;display:flex;justify-content:center;overflow:auto;padding:4px}
  .lp-frame{width:100%;max-width:100%;height:100%;border:1px solid hsl(var(--border));border-radius:14px;background:#fff;
    box-shadow:0 24px 70px -30px rgba(0,0,0,.6);transition:max-width .25s ease,height .25s ease;flex:none}
  .lp-stage[data-dev=mobile] .lp-frame{max-width:390px;height:100%;border-radius:26px;border-width:6px;border-color:hsl(var(--border))}
  .lp-note{font-size:11.5px;opacity:.6;text-align:center}
  .lp-canvas-note{padding:10px 14px;font-size:12.5px;opacity:.75}
  @media (max-width:640px){.lp-wrap{padding:10px;gap:8px}.lp-title{display:none}}
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const EYE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;

  // A tiny console the previewed page can write into, so errors are visible
  // instead of silently doing nothing.
  const CONSOLE_JS = `<script>
(() => {
  let lastError = "";
  const ensureBar = () => {
    let box = document.getElementById("__lp_console");
    if (box) return box;
    box = document.createElement("div");
    box.id = "__lp_console";
    box.style.cssText = "position:fixed;left:0;right:0;bottom:0;max-height:38%;overflow:auto;z-index:2147483647;font:12px/1.45 ui-monospace,monospace;background:rgba(12,12,16,.94);color:#e9e9ef;border-top:1px solid #ffffff22;display:none";
    const top = document.createElement("div");
    top.style.cssText = "position:sticky;top:0;display:flex;align-items:center;gap:8px;padding:6px 10px;background:rgba(12,12,16,.98);border-bottom:1px solid #ffffff14";
    const title = document.createElement("span");
    title.textContent = "Console";
    title.style.cssText = "opacity:.55;letter-spacing:.09em;text-transform:uppercase;font-size:10.5px;font-weight:700";
    const fix = document.createElement("button");
    fix.type = "button";
    fix.id = "__lp_fix";
    fix.textContent = "Fix with Lyra";
    fix.style.cssText = "margin-left:auto;display:none;cursor:pointer;font:inherit;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;border:1px solid #8b5cf699;background:#8b5cf62e;color:#e2d9ff";
    fix.onclick = () => { try { parent.postMessage({ __lyra: "fix", error: lastError }, "*"); } catch (e) {} };
    const body = document.createElement("div");
    body.id = "__lp_console_body";
    body.style.cssText = "padding:6px 10px 10px";
    top.appendChild(title);
    top.appendChild(fix);
    box.appendChild(top);
    box.appendChild(body);
    document.documentElement.appendChild(box);
    return box;
  };
  const log = (kind, args) => {
    const box = ensureBar();
    box.style.display = "block";
    const line = document.createElement("div");
    line.style.cssText = "white-space:pre-wrap;word-break:break-word;color:" + (kind === "error" ? "#ff8a8a" : kind === "warn" ? "#ffd479" : "#cfe3ff");
    line.textContent = (kind === "error" ? "✕ " : kind === "warn" ? "! " : "› ") + args.map((a) => {
      if (typeof a === "string") return a;
      try { return JSON.stringify(a); } catch { return String(a); }
    }).join(" ");
    document.getElementById("__lp_console_body").appendChild(line);
    box.scrollTop = box.scrollHeight;
    if (kind === "error") {
      if (!lastError) lastError = line.textContent.slice(0, 400);
      const fix = document.getElementById("__lp_fix");
      if (fix) fix.style.display = "inline-block";
    }
  };
  for (const k of ["log", "info", "warn", "error"]) {
    const orig = console[k].bind(console);
    console[k] = (...a) => { try { orig(...a); } catch {} log(k === "warn" ? "warn" : k === "error" ? "error" : "log", a); };
  }
  addEventListener("error", (e) => log("error", [e.message || "Script error", (e.filename || "").split("/").pop() + (e.lineno ? ":" + e.lineno : "")]));
  addEventListener("unhandledrejection", (e) => log("error", ["Unhandled promise:", e.reason && (e.reason.message || e.reason)]));
})();
</script>`;

  const base = (extra = "") => `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  :root{color-scheme:light dark}
  body{margin:0;padding:16px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#0f1116;color:#e8eaf0}
  @media (prefers-color-scheme:light){body{background:#fff;color:#111}}
  ${extra}
</style></head><body>`;

  function scaffoldCss(userCss) {
    return `${base(`<style>${userCss}</style>`)}
<h1>Heading one</h1><h2>Heading two</h2>
<p>Paragraph text with a <a href="#">link</a>, some <strong>bold</strong> and <em>italic</em>.</p>
<button>Button</button> <button disabled>Disabled</button>
<div class="card" style="margin-top:16px">A <code>.card</code> block with a <span class="tag">.tag</span>.</div>
<ul><li>List item</li><li>Another item</li></ul>
</body></html>`;
  }

  function scaffoldJs(userJs) {
    return `${base("")}
<div id="app">
  <p class="lp-canvas-note" id="__lp_hint">Your script runs below. <code>console.log</code> output and errors appear at the bottom.</p>
  <div id="root"></div>
</div>
${CONSOLE_JS}
<script>
${userJs}
</script>
</body></html>`;
  }

  function buildDoc(lang, code) {
    const L = (lang || "").toLowerCase();
    if (L === "css" || L === "scss" || L === "less") return scaffoldCss(code);
    if (/^(js|javascript|mjs|jsx|ts|typescript|tsx)$/.test(L)) return scaffoldJs(code);
    if (L === "svg") return `${base("body{display:grid;place-items:center;min-height:100vh}svg{max-width:90%;height:auto}")}${code}${CONSOLE_JS}</body></html>`;
    // HTML (and anything else that looks like a document)
    if (/<html[\s>]|<!doctype/i.test(code)) {
      // Inject the console before </body> when possible.
      return /<\/body>/i.test(code) ? code.replace(/<\/body>/i, `${CONSOLE_JS}</body>`) : `${code}${CONSOLE_JS}`;
    }
    return `${base("")}${code}${CONSOLE_JS}</body></html>`;
  }

  // Push a message into the chat composer and send it, the way a person would.
  function composer() {
    return (
      document.querySelector("textarea") ||
      document.querySelector('[contenteditable="true"]') ||
      document.querySelector('[data-testid="input-message"]')
    );
  }

  function fillComposer(text) {
    const el = composer();
    if (!el) return false;
    el.focus();
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      el.textContent = text;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function sendComposer() {
    const btn =
      document.querySelector('[data-testid="button-send"]') ||
      [...document.querySelectorAll("button")].find((b) => /send/i.test(b.getAttribute("aria-label") || ""));
    if (btn && !btn.disabled) return btn.click(), true;
    return false;
  }

  function fixPrompt(lang, code, error) {
    const body = String(code || "").slice(0, 7000);
    const cut = body.length < String(code || "").length ? "\n… (code truncated, ask me for the rest if needed)" : "";
    return (
      "The code you gave me crashes when I run it in the browser. Fix the bug and reply with the complete corrected code, ready to run.\n\n" +
      "Error from the console:\n" +
      error +
      "\n\nHere is the exact code I ran:\n```" + (lang || "") + "\n" + body + cut + "\n```"
    );
  }

  function opener(lang, getCode) {
    const w = document.createElement("div");
    w.className = "lp-wrap";
    w.setAttribute("data-testid", "code-preview");
    w.innerHTML = `
      <div class="lp-top">
        <span class="lp-title">${T("Preview", "Pré-visualizar")} · ${lang || "code"}</span>
        <button data-a="desk" class="on">${T("Desktop", "Computador")}</button>
        <button data-a="mobile">${T("Mobile", "Telemóvel")}</button>
        <button data-a="reload">${T("Refresh", "Atualizar")}</button>
        <button data-a="tab">${T("New tab", "Novo separador")}</button>
        <button data-a="x">${T("Close", "Fechar")}</button>
      </div>
      <div class="lp-stage" data-dev="desk"><iframe class="lp-frame" sandbox="allow-scripts allow-forms allow-modals allow-popups"></iframe></div>
      <div class="lp-note">${T("Runs in a sandbox: it can't touch your chats, files or account.", "Corre numa caixa isolada: não tem acesso às tuas conversas, ficheiros ou conta.")}</div>`;
    document.body.appendChild(w);
    const stage = w.querySelector(".lp-stage");
    const frame = w.querySelector("iframe");
    let last = "";

    const render = () => {
      last = buildDoc(lang, getCode());
      frame.srcdoc = last;
    };
    render();

    const onFix = (e) => {
      if (e.source !== frame.contentWindow || !e.data || e.data.__lyra !== "fix") return;
      const text = fixPrompt(lang, getCode(), String(e.data.error || "Script error"));
      close();
      if (!fillComposer(text)) {
        alert(T("Open a chat first, then press Fix again.", "Abre uma conversa primeiro e volta a carregar em Corrigir."));
        return;
      }
      // One tick for React to register the value before the send button enables.
      setTimeout(() => {
        if (!sendComposer()) {
          const el = composer();
          el?.focus?.();
        }
      }, 120);
    };
    addEventListener("message", onFix);
    const close = () => {
      w.remove();
      removeEventListener("keydown", key);
      removeEventListener("message", onFix);
    };
    const key = (e) => {
      if (e.key === "Escape") close();
    };
    addEventListener("keydown", key);

    w.addEventListener("click", (e) => {
      const a = e.target.closest("button")?.dataset.a;
      if (!a) return;
      if (a === "x") return close();
      if (a === "reload") return render();
      if (a === "desk" || a === "mobile") {
        stage.dataset.dev = a;
        w.querySelectorAll("[data-a=desk],[data-a=mobile]").forEach((b) => b.classList.toggle("on", b.dataset.a === a));
        return;
      }
      if (a === "tab") {
        const url = URL.createObjectURL(new Blob([last], { type: "text/html" }));
        const t = window.open(url, "_blank");
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        if (!t) alert(T("Allow pop-ups to open the preview in a new tab.", "Permite pop-ups para abrir a pré-visualização num separador novo."));
      }
    });
    // Clicking the dark backdrop closes it.
    w.addEventListener("click", (e) => {
      if (e.target === w) close();
    });
  }

  function codeOf(block) {
    const pre = block.querySelector("pre");
    if (!pre) return "";
    // The first child is the aria-hidden line-number gutter; skip it.
    const parts = [...pre.childNodes]
      .filter((n) => !(n.nodeType === 1 && n.getAttribute && n.getAttribute("aria-hidden") === "true"))
      .map((n) => n.textContent);
    return parts.join("");
  }

  function langOf(block) {
    const head = block.firstElementChild;
    const label = head && head.querySelector("span");
    return (label?.textContent || "").trim().toLowerCase();
  }

  // Some replies come back as ```html but many arrive as a bare fence. Sniff
  // the first tag so a real page still gets a preview button.
  const DOC = /^\s*(?:<!--[\s\S]*?-->\s*)*(?:<!doctype|<html|<head|<body|<div|<section|<main|<article|<header|<footer|<nav|<svg|<style|<canvas|<form|<table|<button|<h[1-6]|<p[\s>]|<ul|<ol|<a[\s>]|<img[\s>])/i;

  // Which language label should the preview use? "" means "don't offer one".
  function previewLang(block) {
    const lang = langOf(block);
    if (RUNNABLE.test(lang)) return lang;
    const code = codeOf(block);
    if (!code.trim() || !DOC.test(code)) return "";
    return /^\s*<svg/i.test(code) ? "svg" : "html";
  }

  function makeButton(lang) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lp-btn";
    btn.setAttribute("data-testid", "button-code-preview");
    btn.setAttribute("aria-label", T("Preview this code", "Pré-visualizar este código"));
    btn.title = T("Preview this code", "Pré-visualizar este código");
    btn.innerHTML = `${EYE}<span>${T("Preview", "Ver")}</span>`;
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      opener(previewLang(btn.closest('[data-testid="code-block"]')) || lang, () => codeOf(btn.closest('[data-testid="code-block"]')));
    };
    return btn;
  }

  // React wipes the header buttons on every re-render (and it re-renders on
  // every streamed token), so this has to be able to put the button back
  // instead of remembering "already done" forever.
  function enhance(block) {
    const lang = previewLang(block);
    if (!lang) return;
    const head = block.firstElementChild;
    const group = head && head.lastElementChild;
    if (!group) return;
    const copy = [...group.querySelectorAll("button")].find((x) =>
      /copy/i.test(x.getAttribute("aria-label") || x.getAttribute("data-testid") || "")
    );
    let btn = group.querySelector('[data-testid="button-code-preview"]');
    if (!btn) {
      btn = makeButton(lang);
      if (copy) copy.after(btn);
      else group.appendChild(btn);
      return;
    }
    // Keep it parked right after Copy, and keep the label in sync with the
    // language that is actually on screen.
    if (copy && btn.previousElementSibling !== copy) copy.after(btn);
    if (!btn.querySelector("span")) btn.appendChild(document.createElement("span"));
  }

  function scan(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('[data-testid="code-block"]').forEach(enhance);
    if (root && root.matches && root.matches('[data-testid="code-block"]')) enhance(root);
  }

  // Streaming replies fire hundreds of mutations a second. Touching the whole
  // document on each one is what made long chats crawl on a phone, so only the
  // nodes that were actually added get looked at, and a full sweep is rate
  // limited to twice a second.
  let sweepAt = 0;
  function scheduleSweep() {
    const now = Date.now();
    if (now - sweepAt < 500) return;
    sweepAt = now;
    scan(document);
  }

  new MutationObserver((records) => {
    if (document.hidden) return;
    for (const r of records) {
      for (const node of r.addedNodes) {
        if (node.nodeType === 1) scan(node);
      }
    }
    scheduleSweep();
  }).observe(document.documentElement, { childList: true, subtree: true });

  scan(document);
  addEventListener("load", () => setTimeout(() => scan(document), 300));
  window.__LYRA_PREVIEW__ = { open: opener, scan };
})();
