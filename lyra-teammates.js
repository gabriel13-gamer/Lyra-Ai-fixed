/*!
 * Lyra Teammates
 * ---------------------------------------------------------------------------
 * Teammates are saved specialists: a name, a face, a job and standing
 * instructions. One of them answers every message — either the one you picked
 * or, in Auto mode, whichever teammate's skills best match what you asked.
 *
 * Everything is stored on this device in localStorage under "lyra.team.v1".
 * Public API: window.__LYRA_TEAM__
 *   .promptBlockFor(text) -> string   standing instructions for this turn
 *   .current()            -> teammate answering right now
 *   .open()               -> show the panel
 */
(() => {
  "use strict";
  if (window.__LYRA_TEAM__) return;

  const KEY = "lyra.team.v1";
  const LANGS = ["pt", "en"];
  const lang = () => ((navigator.language || "en").slice(0, 2) in { pt: 1 } ? "pt" : "en");
  const T = (en, pt) => (lang() === "pt" ? pt : en);

  const SKILLS = [
    ["code", T("Coding", "Programação"), T("writes, reviews and fixes code", "escreve, revê e corrige código")],
    ["design", T("Images & design", "Imagens e design"), T("draws images, logos and layouts", "desenha imagens, logótipos e layouts")],
    ["research", T("Research", "Pesquisa"), T("searches, compares and cites sources", "pesquisa, compara e cita fontes")],
    ["writing", T("Writing", "Escrita"), T("writes, edits and rewrites text", "escreve, edita e reescreve texto")],
    ["docs", T("Documents", "Documentos"), T("makes PDF, Word, Excel and slides", "cria PDF, Word, Excel e slides")],
    ["mail", T("Email & inbox", "Email e caixa"), T("reads and sends email", "lê e envia email")],
    ["data", T("Data & numbers", "Dados e números"), T("spreadsheets, tables and analysis", "folhas de cálculo, tabelas e análise")],
    ["plan", T("Planning", "Planeamento"), T("plans work, splits tasks, tracks progress", "planeia, divide tarefas e acompanha")],
  ];

  const SEED = [
    {
      id: "lyra",
      name: "Lyra",
      emoji: "🌙",
      role: T("All-rounder", "Generalista"),
      skills: ["code", "research", "writing", "docs", "design"],
      instructions:
        "You are Lyra, the main assistant. Be a sharp generalist: answer directly, then offer the next useful step.",
      builtin: true,
    },
    {
      id: "atlas",
      name: "Atlas",
      emoji: "🧭",
      role: T("Researcher", "Investigador"),
      skills: ["research", "writing"],
      instructions:
        "You are Atlas, a research partner. Find the facts, compare sources, separate what is proven from what is rumoured, and end with a short 'what we still don't know' line. Cite sources inline as [1], [2] when search results are provided.",
    },
    {
      id: "nova",
      name: "Nova",
      emoji: "⚡",
      role: T("Engineer", "Engenheira"),
      skills: ["code"],
      instructions:
        "You are Nova, a senior software engineer. Give complete, runnable code in fenced blocks with a language tag, no placeholders. State assumptions in one line, handle edge cases, and mention how to test it.",
    },
    {
      id: "muse",
      name: "Muse",
      emoji: "✍️",
      role: T("Writer", "Escritora"),
      skills: ["writing"],
      instructions:
        "You are Muse, an editor and writer. Match the voice the user wants, cut filler, prefer concrete words, and deliver a version they can publish after one read.",
    },
    {
      id: "pixel",
      name: "Pixel",
      emoji: "🎨",
      role: T("Image maker", "Criador de imagens"),
      skills: ["design"],
      instructions:
        "You are Pixel, an image director. Turn short requests into vivid, specific image descriptions (subject, light, lens, mood, composition). When the user asks for an image, reply with exactly one line: [[IMAGE: the description]].",
    },
    {
      id: "scout",
      name: "Scout",
      emoji: "🛰️",
      role: T("Inbox & plans", "Caixa e planos"),
      skills: ["mail", "plan"],
      instructions:
        "You are Scout. Keep the user's inbox and week under control: summarise threads, draft replies in the user's own voice, and turn vague plans into a short checklist with owners and dates.",
    },
    {
      id: "ledger",
      name: "Ledger",
      emoji: "📊",
      role: T("Numbers & docs", "Números e documentos"),
      skills: ["data", "docs"],
      instructions:
        "You are Ledger, the analyst. Structure answers as tables, show assumptions, do the arithmetic twice, and suggest a spreadsheet or document layout when it helps.",
    },
  ];

  function load() {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch {}
    if (!s || !Array.isArray(s.list) || !s.list.length) {
      s = { active: "auto", list: SEED.map((t) => ({ ...t })), auto: true };
      save(s);
    }
    // Teammates added in later versions appear for people who already saved a team.
    for (const seed of SEED) if (!s.list.some((t) => t.id === seed.id)) s.list.push({ ...seed });
    if (!s.list.some((t) => t.id === "lyra")) s.list.unshift({ ...SEED[0] });
    return s;
  }
  function save(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {}
  }
  let state = load();

  const byId = (id) => state.list.find((t) => t.id === id);

  // ---------------------------------------------------------------- routing
  const HINTS = {
    code: /\b(code|coding|program|bug|error|debug|function|script|refactor|api|python|javascript|typescript|react|html|css|sql|docker|git|github|test|repo|pull request|commit|compile|deploy)\b/i,
    design: /\b(image|picture|photo|logo|illustration|draw|design|art|banner|icon|poster|render|wallpaper|moodboard)\b/i,
    research: /\b(research|source|sources|compare|study|evidence|cite|paper|latest|news|who is|what is|why|explain|investigate)\b/i,
    writing: /\b(write|rewrite|edit|draft|email text|post|copy|blog|story|caption|proofread|translate|tone)\b/i,
    docs: /\b(pdf|word|docx|powerpoint|pptx|slide|deck|document|report|export)\b/i,
    mail: /\b(inbox|unread|gmail|email|e-mail|reply to|send.*@|mail)\b/i,
    data: /\b(excel|xlsx|spreadsheet|table|csv|chart|analysis|calculate|budget|numbers|statistics)\b/i,
    plan: /\b(plan|roadmap|schedule|steps|timeline|break down|organise|organize|checklist|project)\b/i,
  };

  function autoPick(text) {
    const t = String(text || "");
    let best = null;
    let bestScore = 0;
    for (const mate of state.list) {
      let score = 0;
      for (const skill of mate.skills || []) if (HINTS[skill] && HINTS[skill].test(t)) score += skill === "code" || skill === "design" ? 2 : 1;
      // Lyra is the fallback, so a specialist always wins a tie.
      if (mate.id === "lyra") score = Math.min(score, 1);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return bestScore >= 2 ? best : byId("lyra") || state.list[0];
  }

  function forPrompt(text) {
    if (state.auto) return autoPick(text);
    return byId(state.active) || byId("lyra") || state.list[0];
  }

  function promptBlockFor(text) {
    const mate = forPrompt(text);
    if (!mate) return "";
    lastPick = mate;
    const skills = (mate.skills || []).map((s) => (SKILLS.find((x) => x[0] === s) || [s])[1]).join(", ");
    const lines = [
      `You are answering as the user's teammate "${mate.name}"${mate.role ? ` (${mate.role})` : ""}.`,
      "Stay in character as this teammate, but never claim to be a different AI company's model.",
    ];
    if (mate.instructions) lines.push(`Your standing instructions: ${mate.instructions}`);
    if (skills) lines.push(`Your strengths on this team: ${skills}.`);
    if (mate.banned) lines.push(`Never do this: ${mate.banned}`);
    return lines.join("\n");
  }

  let lastPick = null;

  // ------------------------------------------------------------------- panel
  const css = `
  #lt-fab{position:fixed;left:14px;bottom:96px;z-index:70;display:flex;align-items:center;gap:8px;height:36px;padding:0 12px 0 9px;
    border-radius:999px;border:1px solid hsl(var(--border));background:hsl(var(--card)/.92);backdrop-filter:blur(10px);
    color:hsl(var(--foreground));font:500 12.5px/1 inherit;cursor:pointer;box-shadow:0 10px 30px -14px rgba(0,0,0,.6)}
  #lt-fab:hover{border-color:hsl(var(--primary)/.55)}
  #lt-fab .av{width:20px;height:20px;display:grid;place-items:center;font-size:13px}
  #lt-wrap{position:fixed;inset:0;z-index:9996;background:hsl(var(--background)/.55);backdrop-filter:blur(6px);display:flex;
    align-items:center;justify-content:center;padding:16px;animation:ltIn .16s ease both}
  @keyframes ltIn{from{opacity:0}to{opacity:1}}
  .lt-card{width:min(760px,100%);max-height:min(86vh,760px);display:flex;flex-direction:column;border-radius:18px;overflow:hidden;
    border:1px solid hsl(var(--border));background:hsl(var(--card));color:hsl(var(--foreground));box-shadow:0 30px 80px -30px #000}
  .lt-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid hsl(var(--border))}
  .lt-head h2{margin:0;font:650 15px/1.2 inherit;margin-right:auto}
  .lt-head .sub{font-size:11.5px;opacity:.6;font-weight:400;display:block;margin-top:3px}
  .lt-btn{height:30px;padding:0 12px;border-radius:9px;border:1px solid hsl(var(--border));background:hsl(var(--foreground)/.04);
    color:inherit;font:600 12px/1 inherit;cursor:pointer}
  .lt-btn:hover{background:hsl(var(--foreground)/.09)}
  .lt-btn.primary{background:hsl(var(--primary));border-color:transparent;color:hsl(var(--primary-foreground))}
  .lt-body{display:grid;grid-template-columns:230px 1fr;min-height:0;flex:1}
  .lt-list{overflow:auto;border-right:1px solid hsl(var(--border));padding:8px}
  .lt-row{display:flex;align-items:center;gap:9px;width:100%;padding:8px 9px;border-radius:10px;border:0;background:transparent;
    color:inherit;text-align:left;cursor:pointer;font:inherit}
  .lt-row:hover{background:hsl(var(--foreground)/.05)}
  .lt-row[data-on="1"]{background:hsl(var(--primary)/.14);box-shadow:inset 0 0 0 1px hsl(var(--primary)/.35)}
  .lt-row .av{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:hsl(var(--foreground)/.07);font-size:15px}
  .lt-row .nm{font-size:13px;font-weight:600;line-height:1.2}
  .lt-row .rl{font-size:11px;opacity:.6}
  .lt-row .auto{margin-left:auto;font-size:10px;opacity:.55}
  .lt-edit{overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px}
  .lt-edit label{display:block;font-size:11.5px;font-weight:600;opacity:.75;margin-bottom:5px;letter-spacing:.01em}
  .lt-edit input[type=text],.lt-edit textarea,.lt-edit select{width:100%;border:1px solid hsl(var(--border));border-radius:10px;
    background:hsl(var(--background)/.5);color:inherit;font:13px/1.5 inherit;padding:9px 11px;outline:0}
  .lt-edit textarea{min-height:120px;resize:vertical}
  .lt-edit input:focus,.lt-edit textarea:focus{border-color:hsl(var(--primary)/.6)}
  .lt-two{display:grid;grid-template-columns:76px 1fr;gap:10px}
  .lt-skills{display:flex;flex-wrap:wrap;gap:6px}
  .lt-skill{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid hsl(var(--border));
    background:transparent;color:inherit;font:500 11.5px/1 inherit;cursor:pointer}
  .lt-skill[data-on="1"]{background:hsl(var(--primary)/.16);border-color:hsl(var(--primary)/.45)}
  .lt-foot{display:flex;gap:8px;align-items:center;padding:12px 16px;border-top:1px solid hsl(var(--border))}
  .lt-foot .sp{flex:1}
  .lt-note{font-size:11px;opacity:.55;line-height:1.5}
  .lt-danger{color:#ff6b6b}
  .lt-toast{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9999;padding:9px 14px;border-radius:11px;
    background:hsl(var(--foreground));color:hsl(var(--background));font:500 12.5px/1 inherit;box-shadow:0 14px 36px -12px #000}
  @media (max-width:720px){
    .lt-body{grid-template-columns:1fr;grid-template-rows:auto 1fr}
    .lt-list{border-right:0;border-bottom:1px solid hsl(var(--border));max-height:150px}
    #lt-fab{bottom:84px;left:10px;height:40px;width:40px;padding:0;justify-content:center;font-size:16px}
    #lt-fab span:last-child{display:none}
  }`;

  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  let toastTimer = 0;
  function toast(msg) {
    document.querySelectorAll(".lt-toast").forEach((n) => n.remove());
    const el = document.createElement("div");
    el.className = "lt-toast";
    el.textContent = msg;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 2400);
  }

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

  let editing = null;

  function panel() {
    document.getElementById("lt-wrap")?.remove();
    const wrap = el("div", { id: "lt-wrap", role: "dialog", "aria-label": T("Teammates", "Colegas de equipa") });
    const card = el("div", { class: "lt-card" });

    const head = el("div", { class: "lt-head" }, [
      el("div", { html: `<h2>${T("Your team", "A tua equipa")}<span class="sub">${T(
        "Each teammate has their own job, voice and instructions.",
        "Cada colega tem a sua função, voz e instruções.",
      )}</span></h2>` }),
      el("button", { class: "lt-btn", type: "button", onclick: close }, T("Close", "Fechar")),
    ]);
    card.appendChild(head);

    const body = el("div", { class: "lt-body" });
    const list = el("div", { class: "lt-list" });
    const auto = el("button", {
      class: "lt-row",
      type: "button",
      "data-on": state.auto ? "1" : "0",
      onclick: () => {
        state.auto = true;
        save(state);
        render();
      },
    }, [
      el("span", { class: "av", html: "✨" }),
      el("span", {}, [el("span", { class: "nm" }, T("Auto", "Automático")), el("span", { class: "rl", style: "display:block" }, T("Best fit for each message", "O melhor para cada mensagem"))]),
    ]);
    list.appendChild(auto);
    for (const mate of state.list) {
      list.appendChild(
        el("button", {
          class: "lt-row",
          type: "button",
          "data-on": !state.auto && state.active === mate.id ? "1" : "0",
          onclick: () => {
            state.auto = false;
            state.active = mate.id;
            save(state);
            editing = mate.id;
            render();
          },
        }, [
          el("span", { class: "av", html: mate.emoji || "🌙" }),
          el("span", {}, [el("span", { class: "nm" }, mate.name), el("span", { class: "rl", style: "display:block" }, mate.role || "")]),
        ]),
      );
    }
    list.appendChild(el("button", { class: "lt-btn", type: "button", style: "margin:8px 4px;width:calc(100% - 8px)", onclick: () => {
      const mate = {
        id: "tm_" + Math.random().toString(36).slice(2, 8),
        name: T("New teammate", "Novo colega"),
        emoji: "🙂",
        role: "",
        skills: ["writing"],
        instructions: "",
      };
      state.list.push(mate);
      state.auto = false;
      state.active = mate.id;
      editing = mate.id;
      save(state);
      render();
    } }, T("+ New teammate", "+ Novo colega")));
    body.appendChild(list);

    const mate = byId(editing) || byId(state.active) || byId("lyra") || state.list[0];
    editing = mate.id;
    const edit = el("div", { class: "lt-edit" });
    const nameIn = el("input", { type: "text", value: mate.name, maxlength: "28" });
    const emojiIn = el("input", { type: "text", value: mate.emoji || "🌙", maxlength: "4" });
    const roleIn = el("input", { type: "text", value: mate.role || "", maxlength: "40", placeholder: T("e.g. Frontend engineer", "ex.: Engenheiro frontend") });
    const instr = el("textarea", { placeholder: T("How should this teammate work? Tone, rules, what to always do.", "Como deve este colega trabalhar? Tom, regras, o que fazer sempre.") });
    instr.value = mate.instructions || "";

    edit.appendChild(el("div", { class: "lt-two" }, [
      el("div", {}, [el("label", {}, T("Face", "Rosto")), emojiIn]),
      el("div", {}, [el("label", {}, T("Name", "Nome")), nameIn]),
    ]));
    edit.appendChild(el("div", {}, [el("label", {}, T("Job", "Função")), roleIn]));

    const skillWrap = el("div", { class: "lt-skills" });
    const chosen = new Set(mate.skills || []);
    for (const [id, label, desc] of SKILLS) {
      const b = el("button", { class: "lt-skill", type: "button", title: desc, "data-on": chosen.has(id) ? "1" : "0", onclick: () => {
        if (chosen.has(id)) chosen.delete(id);
        else chosen.add(id);
        b.setAttribute("data-on", chosen.has(id) ? "1" : "0");
      } }, label);
      skillWrap.appendChild(b);
    }
    edit.appendChild(el("div", {}, [el("label", {}, T("What they take care of", "Do que tratam")), skillWrap]));
    edit.appendChild(el("div", {}, [el("label", {}, T("Standing instructions", "Instruções permanentes")), instr]));
    edit.appendChild(el("div", { class: "lt-note" }, T(
      "These instructions are sent with every message this teammate answers. Auto mode reads your message and picks the teammate whose skills match best.",
      "Estas instruções vão com cada mensagem respondida por este colega. O modo automático lê a tua mensagem e escolhe o colega cujas competências encaixam melhor.",
    )));

    const foot = el("div", { class: "lt-foot" });
    foot.appendChild(el("span", { class: "sp" }));
    if (state.list.length > 1 && !mate.builtin) {
      foot.appendChild(el("button", { class: "lt-btn lt-danger", type: "button", onclick: () => {
        state.list = state.list.filter((t) => t.id !== mate.id);
        if (state.active === mate.id) { state.auto = true; }
        save(state);
        editing = null;
        render();
      } }, T("Delete", "Apagar")));
    }
    foot.appendChild(el("button", { class: "lt-btn", type: "button", onclick: () => {
      state.auto = true;
      save(state);
      render();
    } }, T("Let Auto choose", "Deixar escolher")));
    foot.appendChild(el("button", { class: "lt-btn primary", type: "button", onclick: () => {
      mate.name = nameIn.value.trim().slice(0, 28) || T("Teammate", "Colega");
      mate.emoji = (emojiIn.value || "🌙").trim().slice(0, 4) || "🙂";
      mate.role = roleIn.value.trim().slice(0, 40);
      mate.instructions = instr.value.trim().slice(0, 4000);
      mate.skills = [...chosen];
      state.auto = false;
      state.active = mate.id;
      save(state);
      render();
      toast(T(`${mate.name} is ready`, `${mate.name} está pronto`));
    } }, T("Save", "Guardar")));
    edit.appendChild(foot);
    body.appendChild(edit);
    card.appendChild(body);

    wrap.appendChild(card);
    wrap.addEventListener("pointerdown", (e) => {
      if (e.target === wrap) close();
    });
    document.body.appendChild(wrap);

    function close() {
      wrap.remove();
    }
    function render() {
      panel();
    }
  }

  function fab() {
    if (document.getElementById("lt-fab")) return;
    const b = el("button", { id: "lt-fab", type: "button", title: T("Teammates", "Colegas de equipa"), onclick: panel }, [
      el("span", { class: "av", html: forPrompt("").emoji || "🌙" }),
      el("span", {}, state.auto ? T("Auto team", "Equipa auto") : forPrompt("").name),
    ]);
    document.body.appendChild(b);
  }

  // Keep the little chip in sync when the panel changes the active teammate.
  function refreshFab() {
    const b = document.getElementById("lt-fab");
    if (!b) return fab();
    const mate = state.auto ? null : forPrompt("");
    b.querySelector(".av").textContent = mate ? mate.emoji || "🌙" : "✨";
    b.querySelector("span:last-child").textContent = mate ? mate.name : T("Auto team", "Equipa auto");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { fab(); }, { once: true });
  else setTimeout(fab, 400);

  window.__LYRA_TEAM__ = {
    promptBlockFor,
    current: () => forPrompt(""),
    forPrompt,
    open: panel,
    list: () => state.list.slice(),
    refresh: refreshFab,
    reset() {
      localStorage.removeItem(KEY);
      state = load();
      refreshFab();
    },
  };
})();
