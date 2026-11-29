/*!
 * Lyra Local Mode panel
 * A small "Local mode" chip + settings dialog shown only when Lyra runs without a server.
 * Lets you connect an AI provider, back up / restore your data, or point Lyra at a server.
 */
(() => {
  "use strict";
  const L = window.__LYRA_LOCAL__;
  if (!L || document.getElementById("lyra-lm-overlay")) return;

  const css = `
#lyra-lm-chip{position:fixed;right:16px;bottom:156px;z-index:40;display:none;align-items:center;gap:8px;height:32px;padding:0 12px;border-radius:999px;border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--foreground));font:500 12.5px var(--font-sans,system-ui);cursor:pointer;box-shadow:0 6px 24px hsl(0 0% 0%/.2)}
#lyra-lm-chip:hover{border-color:hsl(var(--primary)/.6)}
#lyra-lm-chip .dot{width:8px;height:8px;border-radius:50%;background:hsl(38 92% 55%);box-shadow:0 0 0 3px hsl(38 92% 55%/.2)}
#lyra-lm-chip.ok .dot{background:hsl(142 65% 45%);box-shadow:0 0 0 3px hsl(142 65% 45%/.2)}
#lyra-lm-chip.need{border-color:hsl(var(--primary));animation:lmGlow 1.6s ease-in-out 3}
@keyframes lmGlow{50%{box-shadow:0 0 0 6px hsl(var(--primary)/.25)}}
html[data-lyra-mode=local].lyra-has-composer #lyra-lm-chip{display:inline-flex}
@media (max-width:640px){#lyra-lm-chip{bottom:auto;top:10px;right:100px;height:34px;padding:0 10px}#lyra-lm-chip .lbl{display:none}}
#lyra-lm-overlay{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;padding:16px;background:hsl(0 0% 0%/.55);backdrop-filter:blur(3px)}
#lyra-lm-overlay.open{display:flex}
#lyra-lm-card{width:min(600px,100%);max-height:min(90vh,860px);overflow:auto;background:hsl(var(--popover));color:hsl(var(--popover-foreground));border:1px solid hsl(var(--border));border-radius:18px;padding:22px;box-shadow:0 24px 80px hsl(0 0% 0%/.45);font:14px/1.5 var(--font-sans,system-ui)}
#lyra-lm-card h2{margin:0;font-size:18px}
#lyra-lm-card h3{margin:20px 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:hsl(var(--muted-foreground))}
#lyra-lm-card .sub{margin:6px 0 0;color:hsl(var(--muted-foreground))}
#lyra-lm-card label{display:block;font-size:12.5px;color:hsl(var(--muted-foreground));margin:10px 0 4px}
#lyra-lm-card input[type=text],#lyra-lm-card input[type=password],#lyra-lm-card input[type=url],#lyra-lm-card select{width:100%;box-sizing:border-box;height:38px;padding:0 10px;border-radius:10px;border:1px solid hsl(var(--border));background:hsl(var(--background)/.6);color:inherit;font:inherit;outline:none}
#lyra-lm-card input:focus,#lyra-lm-card select:focus{border-color:hsl(var(--primary));box-shadow:0 0 0 3px hsl(var(--primary)/.15)}
.lm-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}
.lm-btn{border:1px solid hsl(var(--border));border-radius:10px;padding:8px 14px;cursor:pointer;background:transparent;color:inherit;font:inherit}
.lm-btn:hover{background:hsl(var(--accent))}
.lm-btn[disabled]{opacity:.55;cursor:not-allowed}
.lm-primary{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:transparent;font-weight:600}
.lm-primary:hover{background:hsl(var(--primary)/.9)}
.lm-danger{color:hsl(var(--destructive));border-color:hsl(var(--destructive)/.4)}
.lm-x{border:0;background:transparent;color:hsl(var(--muted-foreground));cursor:pointer;font-size:18px;padding:6px;border-radius:8px}
.lm-x:hover{background:hsl(var(--accent));color:hsl(var(--foreground))}
.lm-status{margin-top:10px;padding:10px 12px;border-radius:12px;border:1px solid hsl(var(--border));background:hsl(var(--muted)/.5)}
.lm-status.ok{border-color:hsl(142 65% 45%/.5)}
.lm-status.bad{border-color:hsl(var(--destructive)/.5);color:hsl(var(--destructive))}
.lm-note{font-size:12.5px;color:hsl(var(--muted-foreground));margin-top:6px}
.lm-note a{color:hsl(var(--primary))}
.lm-sep{display:flex;align-items:center;gap:10px;margin:16px 0 4px;color:hsl(var(--muted-foreground));font-size:12px}
.lm-sep:before,.lm-sep:after{content:"";flex:1;height:1px;background:hsl(var(--border))}
.lm-check{display:flex!important;align-items:center;gap:8px;color:inherit!important;font-size:13.5px!important;cursor:pointer}
`;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmtBytes = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

  function mount() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);

    const chip = document.createElement("button");
    chip.id = "lyra-lm-chip";
    chip.type = "button";
    chip.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="lbl">Local mode</span>';

    const overlay = document.createElement("div");
    overlay.id = "lyra-lm-overlay";
    overlay.innerHTML = `
<section id="lyra-lm-card" role="dialog" aria-modal="true" aria-labelledby="lyra-lm-title">
  <header style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
    <div>
      <h2 id="lyra-lm-title">Local mode</h2>
      <p class="sub">No Lyra server was found, so Lyra runs entirely in your browser. Chats, projects, files and memories are saved privately on this device.</p>
    </div>
    <button class="lm-x" data-close aria-label="Close">✕</button>
  </header>

  <h3>AI provider</h3>
  <div id="lm-status" class="lm-status"></div>
  <div class="lm-row">
    <button class="lm-btn lm-primary" id="lm-polli">Connect with Pollinations</button>
    <button class="lm-btn" id="lm-disconnect" hidden>Disconnect</button>
  </div>
  <p class="lm-note">Free to start: sign in with GitHub on Pollinations and approve a small spending budget. Gives Lyra chat and image generation.</p>

  <div class="lm-sep">or use your own API key</div>
  <label for="lm-provider">Provider</label>
  <select id="lm-provider"></select>
  <div id="lm-endpoint-wrap"><label for="lm-endpoint">Endpoint (OpenAI-compatible /chat/completions)</label><input id="lm-endpoint" type="url" placeholder="https://…/v1/chat/completions"></div>
  <div id="lm-key-wrap"><label for="lm-key">API key</label><input id="lm-key" type="password" autocomplete="off" placeholder="Paste your key"><p class="lm-note" id="lm-keylink"></p></div>
  <label for="lm-model">Model</label>
  <input id="lm-model" type="text" list="lm-models" placeholder="model id">
  <datalist id="lm-models"></datalist>
  <label class="lm-check"><input type="checkbox" id="lm-remember"> Remember on this device (otherwise forgotten when you close the tab)</label>
  <div class="lm-row">
    <button class="lm-btn lm-primary" id="lm-save">Save &amp; test</button>
    <button class="lm-btn" id="lm-load">Load models</button>
  </div>
  <p class="lm-note">Your key is only sent to the provider you choose, straight from your browser.</p>

  <h3>Your data</h3>
  <div id="lm-stats" class="lm-note" style="margin-top:0"></div>
  <div class="lm-row">
    <button class="lm-btn" id="lm-backup">Download backup</button>
    <button class="lm-btn" id="lm-restore">Restore backup</button>
    <button class="lm-btn lm-danger" id="lm-reset">Erase local data</button>
    <input type="file" id="lm-file" accept="application/json,.json" hidden>
  </div>

  <h3>Lyra server</h3>
  <label for="lm-server">Have a Lyra backend running? Enter its URL to use it instead.</label>
  <input id="lm-server" type="url" placeholder="https://my-lyra-server.example.com">
  <div class="lm-row">
    <button class="lm-btn" id="lm-server-save">Use this server</button>
    <button class="lm-btn" id="lm-server-retry">Retry server detection</button>
  </div>
</section>`;
    document.body.append(chip, overlay);

    const $ = (id) => document.getElementById(id);
    const P = L.PROVIDERS;
    const sel = $("lm-provider");
    sel.innerHTML = Object.entries(P)
      .filter(([k]) => k !== "pollinations")
      .map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`)
      .join("");

    const open = () => {
      refresh();
      overlay.classList.add("open");
    };
    const close = () => overlay.classList.remove("open");
    chip.onclick = open;
    overlay.querySelector("[data-close]").onclick = close;
    overlay.addEventListener("mousedown", (e) => e.target === overlay && close());
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    });

    function setStatus(kind, html) {
      const el = $("lm-status");
      el.className = `lm-status ${kind || ""}`;
      el.innerHTML = html;
    }

    function fillProvider(k, cfg) {
      const p = P[k] || P.custom;
      $("lm-endpoint-wrap").hidden = k !== "custom" && k !== "ollama";
      $("lm-key-wrap").hidden = !!p.noKey;
      $("lm-endpoint").value = cfg?.endpoint || p.endpoint;
      $("lm-model").value = cfg?.model || p.model;
      $("lm-key").value = cfg?.apiKey || "";
      $("lm-keylink").innerHTML = p.keyUrl ? `Get a key at <a href="${p.keyUrl}" target="_blank" rel="noopener noreferrer">${esc(p.keyUrl.replace(/^https:\/\//, ""))}</a>` : "";
      $("lm-models").innerHTML = "";
    }
    sel.onchange = () => fillProvider(sel.value, null);

    async function refresh() {
      const cfg = L.aiConfig();
      const ready = L.aiReady();
      chip.classList.toggle("ok", ready);
      chip.querySelector(".lbl").textContent = ready ? "Local mode" : "Connect AI";
      chip.title = ready ? "Local mode settings" : "Connect an AI provider";
      const notice = L.oauthNotice;
      if (ready) {
        const name = P[cfg.provider]?.label || "Custom provider";
        setStatus("ok", `Connected to <strong>${esc(name)}</strong>${cfg.account ? ` as ${esc(cfg.account)}` : ""} · model <code>${esc(cfg.model)}</code>${cfg.remember ? "" : " · until this tab closes"}`);
      } else if (notice && !notice.ok) setStatus("bad", esc(notice.text));
      else if (notice?.pending) setStatus("", esc(notice.text));
      else setStatus("", "Not connected yet. Connect an AI provider to start chatting.");
      $("lm-disconnect").hidden = !cfg;
      $("lm-remember").checked = !!cfg?.remember;
      if (cfg && cfg.provider !== "pollinations") {
        sel.value = P[cfg.provider] ? cfg.provider : "custom";
        fillProvider(sel.value, cfg);
      } else fillProvider(sel.value || "openrouter", null);
      try {
        const st = await L.stats();
        $("lm-stats").textContent = `${st.conversations} chats · ${st.messages} messages · ${st.projects} projects · ${st.memories} memories · ${st.files} files · ${fmtBytes(st.bytes)} on this device`;
      } catch {}
      try {
        $("lm-server").value = JSON.parse(localStorage.getItem("lyra.apiBase") || "null") || "";
      } catch {}
    }

    $("lm-polli").onclick = () => L.connectPollinations($("lm-remember").checked);
    $("lm-disconnect").onclick = () => {
      L.setAIConfig(null);
      refresh();
    };

    const formCfg = () => {
      const k = sel.value;
      return {
        provider: k,
        endpoint: $("lm-endpoint").value.trim() || P[k].endpoint,
        apiKey: $("lm-key").value.trim(),
        model: $("lm-model").value.trim(),
      };
    };
    $("lm-save").onclick = async (e) => {
      const btn = e.currentTarget;
      const cfg = formCfg();
      if (!cfg.endpoint) return setStatus("bad", "Enter the provider endpoint.");
      if (!cfg.model) return setStatus("bad", "Enter a model id (use “Load models” to pick one).");
      if (!P[cfg.provider]?.noKey && cfg.provider !== "custom" && !cfg.apiKey) return setStatus("bad", "Paste your API key.");
      btn.disabled = true;
      setStatus("", "Testing connection…");
      try {
        await L.testAI(cfg);
        L.setAIConfig(cfg, $("lm-remember").checked);
        await refresh();
      } catch (err) {
        setStatus("bad", esc(err.message));
      } finally {
        btn.disabled = false;
      }
    };
    $("lm-load").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const models = await L.listModels(formCfg());
        $("lm-models").innerHTML = models.slice(0, 400).map((m) => `<option value="${esc(m)}"></option>`).join("");
        setStatus("", `Found ${models.length} models. Click the Model field to pick one.`);
        $("lm-model").focus();
      } catch (err) {
        setStatus("bad", esc(err.message));
      } finally {
        btn.disabled = false;
      }
    };

    $("lm-backup").onclick = async () => {
      const data = await L.backup();
      const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `lyra-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
    };
    $("lm-restore").onclick = () => $("lm-file").click();
    $("lm-file").onchange = async (e) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!confirm("Replace everything saved in this browser with this backup?")) return;
        await L.restore(data);
        location.hash = "#/";
        location.reload();
      } catch (err) {
        setStatus("bad", esc(err.message || "Couldn't read that backup."));
      }
    };
    $("lm-reset").onclick = async () => {
      if (!confirm("Erase all chats, projects, files and memories saved in this browser? This can't be undone.")) return;
      await L.reset();
      location.hash = "#/";
      location.reload();
    };
    $("lm-server-save").onclick = () => {
      const v = $("lm-server").value.trim().replace(/\/+$/, "");
      if (v && !/^https?:\/\//i.test(v)) return setStatus("bad", "Server URL must start with https://");
      L.setServer(v || null);
    };
    $("lm-server-retry").onclick = () => L.forceMode(null);

    addEventListener("lyra:ai", refresh);
    addEventListener("lyra:need-ai", () => {
      chip.classList.add("need");
      setTimeout(() => chip.classList.remove("need"), 5000);
      if (!overlay.classList.contains("open")) open();
    });

    // Show the chip only inside the app (not on the sign-in screen).
    const sync = () =>
      document.documentElement.classList.toggle("lyra-has-composer", !!document.querySelector("[data-testid=input-message]"));
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => ((queued = false), sync()));
    }).observe(document.body, { childList: true, subtree: true });
    sync();
    refresh();
    if (L.oauthNotice) setTimeout(open, 400);
  }

  const start = () => L.detectMode().then((m) => m === "local" && mount());
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
