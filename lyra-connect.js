/*!
 * Lyra Connections
 * ---------------------------------------------------------------------------
 * Lets Lyra act inside the accounts you already own: GitHub with a personal
 * token, Gmail through the Lyra Codes Apps Script deployment you control, and
 * a Google AI key for sharper images and answers.
 *
 * Secrets live only in this browser (localStorage "lyra.conn.v1") and are sent
 * straight to the service they belong to — there is no Lyra server in between.
 *
 * Public API: window.__LYRA_CONN__
 *   .promptBlock()          -> tool instructions for the model (or "")
 *   .extract(text)          -> [{tool, args}] found in a reply
 *   .runTool(name, args)    -> {ok, text}
 *   .open()                 -> show the panel
 */
(() => {
  "use strict";
  if (window.__LYRA_CONN__) return;

  const KEY = "lyra.conn.v1";
  const lang = () => ((navigator.language || "en").slice(0, 2) === "pt" ? "pt" : "en");
  const T = (en, pt) => (lang() === "pt" ? pt : en);

  const LS = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
  };

  const defaults = () => ({ github: { token: "", login: "" }, gmail: { url: "", key: "" }, google: { key: "" } });
  let conn = Object.assign(defaults(), LS.get(KEY, {}));
  const save = () => LS.set(KEY, conn);

  const has = {
    github: () => !!conn.github.token,
    gmail: () => !!(conn.gmail.url && conn.gmail.key),
    google: () => !!conn.google.key,
  };

  // ------------------------------------------------------------------ GitHub
  async function gh(path, init = {}) {
    if (!conn.github.token) throw new Error(T("GitHub is not connected yet.", "O GitHub ainda não está ligado."));
    const r = await fetch("https://api.github.com" + path, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${conn.github.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers || {}),
      },
    });
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {}
    if (!r.ok) {
      const msg = data?.message || `GitHub said ${r.status}`;
      throw new Error(msg);
    }
    return data;
  }

  const githubTools = {
    "github.whoami": {
      label: T("Checked your GitHub account", "Verificou a tua conta GitHub"),
      args: "{}",
      run: async () => {
        const u = await gh("/user");
        return `Signed in as ${u.login} (${u.name || "no name"}), ${u.public_repos} public repos.`;
      },
    },
    "github.listRepos": {
      label: T("Listed your repositories", "Listou os teus repositórios"),
      args: '{ "limit": 10 }',
      run: async ({ limit = 10 } = {}) => {
        const repos = await gh(`/user/repos?sort=updated&per_page=${Math.min(30, Math.max(1, limit))}`);
        return repos.map((r) => `${r.full_name} — ${r.private ? "private" : "public"}, updated ${r.updated_at.slice(0, 10)}, ${r.open_issues_count} open issues`).join("\n");
      },
    },
    "github.listIssues": {
      label: T("Read your issues", "Leu os teus issues"),
      args: '{ "repo": "owner/name", "state": "open", "limit": 15 }',
      run: async ({ repo, state = "open", limit = 15 }) => {
        if (!repo) throw new Error("repo is required, like owner/name");
        const list = await gh(`/repos/${repo}/issues?state=${state}&per_page=${Math.min(50, limit)}`);
        if (!list.length) return `No ${state} issues in ${repo}.`;
        return list.map((i) => `#${i.number} ${i.title} — ${i.state}${i.user ? ` (by ${i.user.login})` : ""}${i.pull_request ? " [PR]" : ""}`).join("\n");
      },
    },
    "github.createIssue": {
      label: T("Created the issue", "Criou o issue"),
      args: '{ "repo": "owner/name", "title": "...", "body": "..." }',
      run: async ({ repo, title, body = "" }) => {
        if (!repo || !title) throw new Error("repo and title are required");
        const i = await gh(`/repos/${repo}/issues`, { method: "POST", body: JSON.stringify({ title, body }) });
        return `Created #${i.number} in ${repo}: ${i.html_url}`;
      },
    },
    "github.readFile": {
      label: T("Opened a file in your repo", "Abriu um ficheiro do teu repositório"),
      args: '{ "repo": "owner/name", "path": "README.md" }',
      run: async ({ repo, path }) => {
        if (!repo || !path) throw new Error("repo and path are required");
        const f = await gh(`/repos/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}`);
        if (!f.content) throw new Error("That path is not a file.");
        const txt = decodeURIComponent(escape(atob(f.content.replace(/\n/g, ""))));
        return `File ${path} in ${repo} (${txt.length} chars):\n${txt.slice(0, 12000)}`;
      },
    },
    "github.listCommits": {
      label: T("Read recent commits", "Leu commits recentes"),
      args: '{ "repo": "owner/name", "limit": 10 }',
      run: async ({ repo, limit = 10 }) => {
        if (!repo) throw new Error("repo is required");
        const list = await gh(`/repos/${repo}/commits?per_page=${Math.min(30, limit)}`);
        return list.map((c) => `${c.sha.slice(0, 7)} ${c.commit.message.split("\n")[0]} — ${c.commit.author?.name || "?"}`).join("\n");
      },
    },
  };

  // ------------------------------------------------------------------- Gmail
  async function mail(action, payload) {
    if (!has.gmail()) throw new Error(T("Gmail is not connected yet.", "O Gmail ainda não está ligado."));
    const r = await fetch(conn.gmail.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, key: conn.gmail.key, ...payload }),
    });
    const text = await r.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(T("The mail service answered with something unexpected.", "O serviço de email respondeu algo inesperado."));
    }
    if (!data || data.ok === false) throw new Error(data?.error || T("The mail service refused.", "O serviço de email recusou."));
    return data;
  }

  const gmailTools = {
    "gmail.inbox": {
      label: T("Read your inbox", "Leu a tua caixa de entrada"),
      args: '{ "query": "is:unread", "limit": 10 }',
      run: async ({ query = "in:inbox", limit = 10 } = {}) => {
        const d = await mail("mail.inbox", { query, limit });
        if (!d.messages?.length) return "No messages matched.";
        return d.messages.map((m) => `${m.from} — ${m.subject} (${m.date})`).join("\n");
      },
    },
    "gmail.read": {
      label: T("Opened a message", "Abriu uma mensagem"),
      args: '{ "id": "thread id" }',
      run: async ({ id }) => {
        const d = await mail("mail.read", { id });
        return `${d.from}\n${d.subject}\n\n${String(d.body || "").slice(0, 8000)}`;
      },
    },
    "gmail.send": {
      label: T("Sent the email", "Enviou o email"),
      args: '{ "to": "name@example.com", "subject": "...", "body": "..." }',
      run: async ({ to, subject, body }) => {
        if (!to || !subject) throw new Error("to and subject are required");
        await mail("mail.send", { to, subject, body: body || "" });
        return `Email sent to ${to}.`;
      },
    },
  };

  const TOOLS = { ...githubTools, ...gmailTools };
  const available = () => Object.keys(TOOLS).filter((n) => (n.startsWith("github.") ? has.github() : has.gmail()));

  function promptBlock() {
    const names = available();
    if (!names.length) return "";
    const lines = [
      "The user has connected accounts you can use. To use one, reply with ONLY a fenced block and nothing else:",
      "```lyra-tool",
      '{"tool": "github.listIssues", "args": {"repo": "owner/name"}}',
      "```",
      "Lyra runs it and sends you the result, then you write the final answer. One tool per reply. Never invent results, and never show the block to the user in your final answer.",
      "Available tools:",
    ];
    for (const n of names) lines.push(`- ${n} args ${TOOLS[n].args}`);
    if (conn.github.login) lines.push(`GitHub is connected as ${conn.github.login}.`);
    return lines.join("\n");
  }

  function extract(text) {
    const out = [];
    const re = /```lyra-tool\s*([\s\S]*?)```/gi;
    let m;
    while ((m = re.exec(String(text || "")))) {
      try {
        const j = JSON.parse(m[1].trim());
        if (j && typeof j.tool === "string" && TOOLS[j.tool]) out.push({ tool: j.tool, args: j.args || {} });
      } catch {}
    }
    return out;
  }

  async function runTool(name, args) {
    const tool = TOOLS[name];
    if (!tool) return { ok: false, text: `Unknown tool ${name}.` };
    try {
      return { ok: true, text: String(await tool.run(args || {})) };
    } catch (e) {
      return { ok: false, text: `${e.message || e}` };
    }
  }
  const label = (name) => TOOLS[name]?.label || name;

  // ------------------------------------------------------------------- panel
  const css = `
  #lc-fab{position:fixed;left:14px;bottom:140px;z-index:70;display:flex;align-items:center;gap:7px;height:36px;padding:0 12px;
    border-radius:999px;border:1px solid hsl(var(--border));background:hsl(var(--card)/.92);backdrop-filter:blur(10px);
    color:hsl(var(--foreground));font:500 12.5px/1 inherit;cursor:pointer;box-shadow:0 10px 30px -14px rgba(0,0,0,.6)}
  #lc-fab:hover{border-color:hsl(var(--primary)/.55)}
  #lc-wrap{position:fixed;inset:0;z-index:9995;background:hsl(var(--background)/.55);backdrop-filter:blur(6px);display:flex;
    align-items:center;justify-content:center;padding:16px}
  .lc-card{width:min(720px,100%);max-height:min(88vh,820px);overflow:auto;border-radius:18px;border:1px solid hsl(var(--border));
    background:hsl(var(--card));color:hsl(var(--foreground));box-shadow:0 30px 80px -30px #000}
  .lc-head{display:flex;align-items:center;gap:10px;padding:15px 16px;border-bottom:1px solid hsl(var(--border));position:sticky;top:0;
    background:hsl(var(--card));z-index:1}
  .lc-head h2{margin:0;font:650 15px/1.2 inherit;margin-right:auto}
  .lc-head .sub{font-size:11.5px;opacity:.6;font-weight:400;display:block;margin-top:3px}
  .lc-btn{height:30px;padding:0 12px;border-radius:9px;border:1px solid hsl(var(--border));background:hsl(var(--foreground)/.04);
    color:inherit;font:600 12px/1 inherit;cursor:pointer}
  .lc-btn:hover{background:hsl(var(--foreground)/.09)}
  .lc-btn.primary{background:hsl(var(--primary));border-color:transparent;color:hsl(var(--primary-foreground))}
  .lc-body{padding:16px;display:flex;flex-direction:column;gap:14px}
  .lc-svc{border:1px solid hsl(var(--border));border-radius:14px;padding:14px}
  .lc-svc h3{margin:0 0 4px;font:650 13.5px/1.2 inherit;display:flex;align-items:center;gap:8px}
  .lc-svc p{margin:0 0 10px;font-size:12px;opacity:.66;line-height:1.55}
  .lc-pill{margin-left:auto;font-size:10.5px;font-weight:600;padding:3px 8px;border-radius:999px;border:1px solid hsl(var(--border));opacity:.8}
  .lc-pill[data-ok="1"]{background:hsl(150 60% 45%/.16);border-color:hsl(150 60% 45%/.4);color:hsl(150 60% 55%);opacity:1}
  .lc-field{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
  .lc-field input{flex:1;min-width:190px;border:1px solid hsl(var(--border));border-radius:10px;background:hsl(var(--background)/.5);
    color:inherit;font:13px/1.5 inherit;padding:8px 11px;outline:0}
  .lc-field input:focus{border-color:hsl(var(--primary)/.6)}
  .lc-note{font-size:11px;opacity:.55;line-height:1.55;margin-top:8px}
  .lc-note a{color:hsl(var(--primary));text-decoration:underline}
  .lc-msg{font-size:11.5px;margin-top:8px;line-height:1.5}
  .lc-msg[data-ok="1"]{color:hsl(150 60% 55%)}
  .lc-msg[data-ok="0"]{color:#ff7a7a}
  .lc-toast{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9999;padding:9px 14px;border-radius:11px;
    background:hsl(var(--foreground));color:hsl(var(--background));font:500 12.5px/1 inherit;box-shadow:0 14px 36px -12px #000}
  @media (max-width:720px){
    #lc-fab{bottom:132px;left:10px;height:40px;width:40px;padding:0;justify-content:center;font-size:16px}
    #lc-fab span:last-child{display:none}
  }`;

  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function el(tag, props = {}, kids = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v != null) n.setAttribute(k, v);
    }
    for (const kid of [].concat(kids)) if (kid) n.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
    return n;
  }

  function toast(msg) {
    document.querySelectorAll(".lc-toast").forEach((n) => n.remove());
    const t = el("div", { class: "lc-toast" }, msg);
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  function service({ title, body, ok, fields, actions, msg, note }) {
    const box = el("div", { class: "lc-svc" });
    box.appendChild(el("h3", {}, [title, el("span", { class: "lc-pill", "data-ok": ok ? "1" : "0" }, ok ? T("Connected", "Ligado") : T("Not connected", "Não ligado"))]));
    box.appendChild(el("p", {}, body));
    const wrap = el("div", {});
    for (const f of fields) wrap.appendChild(f.node);
    for (const a of actions) wrap.appendChild(a);
    box.appendChild(wrap);
    if (msg) box.appendChild(msg);
    if (note) box.appendChild(el("div", { class: "lc-note", html: note }));
    return box;
  }

  function field(placeholder, value, type = "text") {
    const inp = el("input", { type, placeholder, autocomplete: "off", spellcheck: "false" });
    inp.value = value || "";
    return { node: el("div", { class: "lc-field" }, [inp]), input: inp };
  }

  function panel() {
    document.getElementById("lc-wrap")?.remove();
    const wrap = el("div", { id: "lc-wrap", role: "dialog", "aria-label": T("Connections", "Ligações") });
    const card = el("div", { class: "lc-card" });
    card.appendChild(
      el("div", { class: "lc-head" }, [
        el("div", { html: `<h2>${T("Connections", "Ligações")}<span class="sub">${T(
          "Sign Lyra into the accounts you already have. Keys stay in this browser.",
          "Liga a Lyra às contas que já tens. As chaves ficam neste navegador.",
        )}</span></h2>` }),
        el("button", { class: "lc-btn", type: "button", onclick: () => wrap.remove() }, T("Close", "Fechar")),
      ]),
    );
    const body = el("div", { class: "lc-body" });

    // GitHub
    {
      const t = field("github_pat_…", conn.github.token, "password");
      const msg = el("div", { class: "lc-msg" });
      const test = el("button", {
        class: "lc-btn primary",
        type: "button",
        onclick: async () => {
          conn.github.token = t.input.value.trim();
          save();
          msg.removeAttribute("data-ok");
          msg.textContent = T("Checking…", "A verificar…");
          const r = await runTool("github.whoami", {});
          if (r.ok) {
            const m = r.text.match(/as ([^ ]+)/);
            conn.github.login = m ? m[1] : "";
            save();
          }
          msg.setAttribute("data-ok", r.ok ? "1" : "0");
          msg.textContent = r.text;
          if (r.ok) setTimeout(panel, 700);
        },
      }, T("Save and test", "Guardar e testar"));
      body.appendChild(
        service({
          title: "GitHub",
          ok: has.github(),
          body: T(
            "Read repos, issues and commits, open files, and create issues. Needs a fine-grained token with access to the repos you want Lyra to see.",
            "Lê repositórios, issues e commits, abre ficheiros e cria issues. Precisa de um token fine-grained com acesso aos repositórios que queres dar à Lyra.",
          ),
          fields: [t],
          actions: [test],
          msg,
          note: `${T("Create one at", "Cria um em")} <a href="https://github.com/settings/tokens?type=beta" target="_blank" rel="noopener">github.com/settings/tokens</a> — ${T(
            "read access to Contents, Issues and Metadata is enough.",
            "acesso de leitura a Contents, Issues e Metadata chega.",
          )}`,
        }),
      );
    }

    // Gmail
    {
      const u = field("https://script.google.com/macros/s/…/exec", conn.gmail.url);
      const k = field(T("shared key", "chave partilhada"), conn.gmail.key, "password");
      const msg = el("div", { class: "lc-msg" });
      const test = el("button", {
        class: "lc-btn primary",
        type: "button",
        onclick: async () => {
          conn.gmail.url = u.input.value.trim();
          conn.gmail.key = k.input.value.trim();
          save();
          msg.removeAttribute("data-ok");
          msg.textContent = T("Checking…", "A verificar…");
          const r = await runTool("gmail.inbox", { query: "in:inbox", limit: 1 });
          msg.setAttribute("data-ok", r.ok ? "1" : "0");
          msg.textContent = r.ok ? T("Gmail connected.", "Gmail ligado.") : r.text;
          if (r.ok) setTimeout(panel, 700);
        },
      }, T("Save and test", "Guardar e testar"));
      body.appendChild(
        service({
          title: "Gmail",
          ok: has.gmail(),
          body: T(
            "Read your inbox and send mail as you. This goes through your own Apps Script deployment, so no new account and no third-party server.",
            "Lê a tua caixa de entrada e envia email em teu nome. Passa pela tua própria implementação do Apps Script, sem conta nova e sem servidor de terceiros.",
          ),
          fields: [u, k],
          actions: [test],
          msg,
          note: T(
            "Update your Apps Script with the latest lyra-codes script and set a MAIL_KEY in Project Settings → Script Properties, then paste the same key here.",
            "Atualiza o teu Apps Script com o lyra-codes mais recente e define MAIL_KEY em Definições do projeto → Propriedades do script, depois cola a mesma chave aqui.",
          ),
        }),
      );
    }

    // Google AI
    {
      const g = field("AIza…", conn.google.key, "password");
      const msg = el("div", { class: "lc-msg" });
      const test = el("button", {
        class: "lc-btn primary",
        type: "button",
        onclick: async () => {
          conn.google.key = g.input.value.trim();
          save();
          msg.removeAttribute("data-ok");
          msg.textContent = T("Checking…", "A verificar…");
          try {
            const r = await fetch(
              "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image",
              { headers: { "x-goog-api-key": conn.google.key } },
            );
            const j = await r.json().catch(() => ({}));
            const ok = r.ok;
            msg.setAttribute("data-ok", ok ? "1" : "0");
            msg.textContent = ok
              ? T("Key works. Sharp, watermark-free images are on.", "A chave funciona. Imagens nítidas e sem marca de água ativas.")
              : j?.error?.message || `Google said ${r.status}`;
            if (ok) {
              // Hand the key to the AI layer so images and answers use it.
              window.__LYRA_LOCAL__?.setAIConfig?.(
                { provider: "gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", apiKey: conn.google.key },
                true,
              );
              setTimeout(panel, 800);
            }
          } catch (e) {
            msg.setAttribute("data-ok", "0");
            msg.textContent = e.message || String(e);
          }
        },
      }, T("Save and test", "Guardar e testar"));
      body.appendChild(
        service({
          title: T("Google AI (image quality)", "Google AI (qualidade das imagens)"),
          ok: has.google(),
          body: T(
            "Optional. With a free AI Studio key, Lyra draws images with Google's image model: sharp, higher resolution and no watermark.",
            "Opcional. Com uma chave gratuita do AI Studio, a Lyra desenha imagens com o modelo do Google: nítidas, com mais resolução e sem marca de água.",
          ),
          fields: [g],
          actions: [test],
          msg,
          note: `${T("Free key at", "Chave gratuita em")} <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> — ${T(
            "sign in with the Google account you already use.",
            "entra com a conta Google que já usas.",
          )}`,
        }),
      );
    }

    body.appendChild(
      el("div", { class: "lc-note" }, T(
        "More services (Drive, Notion, Slack, Calendar) need a server that can hold OAuth secrets. GitHub and Gmail work today because they never need one.",
        "Mais serviços (Drive, Notion, Slack, Calendário) precisam de um servidor que guarde segredos OAuth. GitHub e Gmail funcionam hoje porque não precisam.",
      )),
    );
    card.appendChild(body);
    wrap.appendChild(card);
    wrap.addEventListener("pointerdown", (e) => {
      if (e.target === wrap) wrap.remove();
    });
    document.body.appendChild(wrap);
  }

  function fab() {
    if (document.getElementById("lc-fab")) return;
    const b = el("button", { id: "lc-fab", type: "button", title: T("Connections", "Ligações"), onclick: panel }, [
      el("span", { html: "🔗" }),
      el("span", {}, T("Connect", "Ligar")),
    ]);
    document.body.appendChild(b);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(fab, 500), { once: true });
  else setTimeout(fab, 500);

  window.__LYRA_CONN__ = {
    promptBlock,
    extract,
    runTool,
    label,
    available,
    open: panel,
    has,
    get: () => JSON.parse(JSON.stringify(conn)),
    toast,
  };
})();
