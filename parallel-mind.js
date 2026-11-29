/*!
 * Lyra Parallel Mind
 * Explore a problem from several independent perspectives (Inventor, Analyst,
 * Builder), let a Critic challenge them, and get a Synthesizer's final answer.
 *
 * Backend: POST /api/parallel-mind  { prompt, perspectives }  ->  { result, drafts?, critique? }
 * In local mode this endpoint is answered in the browser by lyra-local.js.
 * Shortcut: Ctrl/Cmd + Shift + P
 */
(() => {
  "use strict";
  if (document.getElementById("lyra-pm-overlay")) return;

  const PERSPECTIVES = ["Inventor", "Analyst", "Builder", "Critic", "Synthesizer"];
  const api = () => window.__LYRA_API__ || { url: (p) => p, headers: () => ({}) };

  const css = `
#lyra-pm-launch{position:fixed;right:16px;bottom:112px;z-index:40;display:none;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:999px;border:1px solid hsl(var(--primary)/.45);background:hsl(var(--card));color:hsl(var(--foreground));font:600 13px var(--font-sans,system-ui);box-shadow:0 6px 24px hsl(0 0% 0%/.25);cursor:pointer;transition:transform .15s,border-color .15s}
#lyra-pm-launch:hover{transform:translateY(-1px);border-color:hsl(var(--primary))}
#lyra-pm-launch .pm-star{color:hsl(var(--primary))}
html.lyra-has-composer #lyra-pm-launch{display:inline-flex}
@media (max-width:640px){#lyra-pm-launch{bottom:auto;top:10px;right:56px;height:34px;padding:0 10px}#lyra-pm-launch .pm-label{display:none}}
#lyra-pm-overlay{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;padding:16px;background:hsl(0 0% 0%/.55);backdrop-filter:blur(3px)}
#lyra-pm-overlay.open{display:flex}
#lyra-pm-card{width:min(760px,100%);max-height:min(88vh,900px);overflow:auto;background:hsl(var(--popover));color:hsl(var(--popover-foreground));border:1px solid hsl(var(--border));border-radius:18px;padding:22px;box-shadow:0 24px 80px hsl(0 0% 0%/.45);font-family:var(--font-sans,system-ui)}
#lyra-pm-card h2{margin:0;font-size:18px;display:flex;align-items:center;gap:8px}
#lyra-pm-card p.pm-sub{margin:6px 0 14px;color:hsl(var(--muted-foreground));font-size:14px;line-height:1.5}
#lyra-pm-card textarea{width:100%;min-height:110px;resize:vertical;box-sizing:border-box;background:hsl(var(--background)/.6);color:inherit;border:1px solid hsl(var(--border));border-radius:12px;padding:12px;font:inherit;font-size:15px;outline:none}
#lyra-pm-card textarea:focus{border-color:hsl(var(--primary));box-shadow:0 0 0 4px hsl(var(--primary)/.15)}
.pm-btn{border:1px solid hsl(var(--border));border-radius:10px;padding:8px 14px;cursor:pointer;background:transparent;color:inherit;font:inherit;font-size:14px}
.pm-btn:hover{background:hsl(var(--accent))}
.pm-btn[disabled]{opacity:.55;cursor:not-allowed}
.pm-primary{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:transparent;font-weight:600}
.pm-primary:hover{background:hsl(var(--primary)/.9)}
.pm-icon{border:0;background:transparent;color:hsl(var(--muted-foreground));cursor:pointer;font-size:18px;line-height:1;padding:6px;border-radius:8px}
.pm-icon:hover{background:hsl(var(--accent));color:hsl(var(--foreground))}
.pm-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}
.pm-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:14px}
.pm-chip{font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid hsl(var(--border));color:hsl(var(--muted-foreground));transition:all .2s}
.pm-chip.run{border-color:hsl(var(--primary)/.6);color:hsl(var(--foreground));animation:pmPulse 1.2s ease-in-out infinite}
.pm-chip.ok{border-color:hsl(var(--primary));color:hsl(var(--primary))}
@keyframes pmPulse{50%{opacity:.5}}
#lyra-pm-results{margin-top:16px;line-height:1.6;font-size:15px}
#lyra-pm-results .pm-error{color:hsl(var(--destructive));white-space:pre-wrap}
#lyra-pm-results h1,#lyra-pm-results h2,#lyra-pm-results h3,#lyra-pm-results h4{margin:1em 0 .4em;line-height:1.3}
#lyra-pm-results h1{font-size:1.25em}#lyra-pm-results h2{font-size:1.15em}#lyra-pm-results h3,#lyra-pm-results h4{font-size:1.05em}
#lyra-pm-results p{margin:.5em 0}#lyra-pm-results ul,#lyra-pm-results ol{padding-left:1.4em;margin:.4em 0}
#lyra-pm-results code{font-family:var(--font-mono,monospace);font-size:.9em;background:hsl(var(--muted));padding:.1em .35em;border-radius:5px}
#lyra-pm-results pre{background:hsl(var(--muted));padding:12px;border-radius:10px;overflow:auto}#lyra-pm-results pre code{background:none;padding:0}
#lyra-pm-results details{margin-top:10px;border:1px solid hsl(var(--border));border-radius:12px;padding:8px 12px}
#lyra-pm-results summary{cursor:pointer;font-weight:600;font-size:14px}
`;

  // Small, safe Markdown renderer (escapes HTML first).
  function md(src) {
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inline = (s) =>
      esc(s)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    let html = "";
    let list = null;
    let code = null;
    let para = [];
    const flushPara = () => {
      if (para.length) html += `<p>${inline(para.join(" "))}</p>`;
      para = [];
    };
    const closeList = () => {
      if (list) html += `</${list}>`;
      list = null;
    };
    for (const line of lines) {
      if (code !== null) {
        if (/^```/.test(line)) {
          html += `<pre><code>${esc(code)}</code></pre>`;
          code = null;
        } else code += (code ? "\n" : "") + line;
        continue;
      }
      if (/^```/.test(line)) {
        flushPara();
        closeList();
        code = "";
        continue;
      }
      const h = line.match(/^(#{1,4})\s+(.*)/);
      const ul = line.match(/^\s*[-*•]\s+(.*)/);
      const ol = line.match(/^\s*\d+[.)]\s+(.*)/);
      if (h) {
        flushPara();
        closeList();
        html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      } else if (ul || ol) {
        flushPara();
        const kind = ul ? "ul" : "ol";
        if (list !== kind) {
          closeList();
          html += `<${kind}>`;
          list = kind;
        }
        html += `<li>${inline((ul || ol)[1])}</li>`;
      } else if (!line.trim()) {
        flushPara();
        closeList();
      } else {
        closeList();
        para.push(line.trim());
      }
    }
    if (code !== null) html += `<pre><code>${esc(code)}</code></pre>`;
    flushPara();
    closeList();
    return html;
  }

  function mount() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);

    const launch = document.createElement("button");
    launch.id = "lyra-pm-launch";
    launch.type = "button";
    launch.title = "Parallel Mind (Ctrl+Shift+P)";
    launch.setAttribute("aria-label", "Open Parallel Mind");
    launch.innerHTML = '<span class="pm-star" aria-hidden="true">✦</span><span class="pm-label">Parallel Mind</span>';

    const overlay = document.createElement("div");
    overlay.id = "lyra-pm-overlay";
    overlay.innerHTML = `
<section id="lyra-pm-card" role="dialog" aria-modal="true" aria-labelledby="lyra-pm-title">
  <header style="display:flex;justify-content:space-between;align-items:center;gap:8px">
    <h2 id="lyra-pm-title"><span style="color:hsl(var(--primary))">✦</span> Parallel Mind</h2>
    <button class="pm-icon" id="lyra-pm-close" aria-label="Close">✕</button>
  </header>
  <p class="pm-sub">Three independent minds attack your problem, a Critic challenges them, and a Synthesizer writes the strongest combined answer.</p>
  <textarea id="lyra-pm-input" placeholder="What should Lyra explore from multiple perspectives? e.g. How should I launch my app with no budget?"></textarea>
  <div class="pm-row">
    <button class="pm-btn pm-primary" id="lyra-pm-run">Explore</button>
    <button class="pm-btn" id="lyra-pm-copy" hidden>Copy answer</button>
    <span style="font-size:12px;color:hsl(var(--muted-foreground));margin-left:auto">Ctrl + Enter to run</span>
  </div>
  <div class="pm-chips" id="lyra-pm-chips" hidden>${PERSPECTIVES.map((p) => `<span class="pm-chip" data-p="${p}">${p}</span>`).join("")}</div>
  <div id="lyra-pm-results" aria-live="polite"></div>
</section>`;
    document.body.append(launch, overlay);

    const $ = (id) => document.getElementById(id);
    const input = $("lyra-pm-input");
    const out = $("lyra-pm-results");
    const run = $("lyra-pm-run");
    const copy = $("lyra-pm-copy");
    const chips = $("lyra-pm-chips");
    let lastResult = "";
    let ctl = null;
    let timers = [];

    const open = () => {
      overlay.classList.add("open");
      setTimeout(() => input.focus(), 0);
    };
    const close = () => overlay.classList.remove("open");
    launch.onclick = open;
    $("lyra-pm-close").onclick = close;
    overlay.addEventListener("mousedown", (e) => e.target === overlay && close());
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run.click();
    });
    addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        overlay.classList.contains("open") ? close() : open();
      }
    });

    const setChip = (name, state) => {
      const el = chips.querySelector(`[data-p="${name}"]`);
      if (el) el.className = `pm-chip ${state || ""}`;
    };
    const progress = () => {
      chips.hidden = false;
      PERSPECTIVES.forEach((p) => setChip(p, ""));
      ["Inventor", "Analyst", "Builder"].forEach((p) => setChip(p, "run"));
      timers.push(setTimeout(() => (["Inventor", "Analyst", "Builder"].forEach((p) => setChip(p, "ok")), setChip("Critic", "run")), 9000));
      timers.push(setTimeout(() => (setChip("Critic", "ok"), setChip("Synthesizer", "run")), 15000));
    };
    const stopProgress = (ok) => {
      timers.forEach(clearTimeout);
      timers = [];
      PERSPECTIVES.forEach((p) => setChip(p, ok ? "ok" : ""));
    };

    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(lastResult);
        copy.textContent = "Copied";
        setTimeout(() => (copy.textContent = "Copy answer"), 1400);
      } catch {}
    };

    run.onclick = async () => {
      const prompt = input.value.trim();
      if (!prompt || run.disabled) return;
      run.disabled = true;
      run.textContent = "Exploring…";
      copy.hidden = true;
      out.innerHTML = '<p style="color:hsl(var(--muted-foreground))">Lyra is thinking from several perspectives at once…</p>';
      progress();
      ctl = new AbortController();
      try {
        const { url, headers } = api();
        const r = await fetch(url("/api/parallel-mind"), {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers() },
          credentials: "same-origin",
          body: JSON.stringify({ prompt, perspectives: PERSPECTIVES }),
          signal: ctl.signal,
        });
        if (!r.ok) {
          let msg = `HTTP ${r.status}`;
          try {
            const j = await r.json();
            msg = j.detail || msg;
          } catch {}
          if (r.status === 404) msg = "Your Lyra server doesn't have POST /api/parallel-mind yet. See PARALLEL-MIND-BACKEND.md.";
          throw new Error(msg);
        }
        const data = await r.json();
        lastResult = typeof data.result === "string" ? data.result : JSON.stringify(data.result ?? data, null, 2);
        let html = md(lastResult);
        if (Array.isArray(data.drafts) && data.drafts.length) {
          html +=
            "<details><summary>See each perspective</summary>" +
            data.drafts
              .filter((d) => d && d.text)
              .map((d) => `<h3>${d.perspective}</h3>${md(d.text)}`)
              .join("") +
            (data.critique ? `<h3>Critic</h3>${md(data.critique)}` : "") +
            "</details>";
        }
        out.innerHTML = html;
        copy.hidden = false;
        stopProgress(true);
      } catch (e) {
        stopProgress(false);
        chips.hidden = true;
        const p = document.createElement("p");
        p.className = "pm-error";
        p.textContent = e.message || "Parallel Mind failed. Please try again.";
        out.replaceChildren(p);
      } finally {
        run.disabled = false;
        run.textContent = "Explore";
        ctl = null;
      }
    };

    // Only show the launcher inside the app (not on the sign-in screen).
    const sync = () =>
      document.documentElement.classList.toggle("lyra-has-composer", !!document.querySelector("[data-testid=input-message]"));
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => ((queued = false), sync()));
    }).observe(document.body, { childList: true, subtree: true });
    sync();
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mount) : mount();
})();
