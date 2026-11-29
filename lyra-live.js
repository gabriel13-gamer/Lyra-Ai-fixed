/* Lyra Live: talk with Lyra by voice, interrupt her any time, and pick her voice.
 * Also: an image viewer with zoom, pan and download for generated images. */
(() => {
  "use strict";
  const $ = (sel, el = document) => el.querySelector(sel);
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem("lyra.live." + k);
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem("lyra.live." + k, JSON.stringify(v));
      } catch {}
    },
  };
  const pt = () => /^pt/i.test(navigator.language || "");
  const T = (en, p) => (pt() ? p : en);

  const css = `
  .ll-btn{display:flex;height:36px;align-items:center;gap:6px;border-radius:999px;padding:0 12px 0 10px;font-size:13px;font-weight:600;
    color:hsl(var(--primary));background:hsl(var(--primary)/.12);transition:transform .15s,background .2s}
  .ll-btn:hover{background:hsl(var(--primary)/.22);transform:translateY(-1px)}
  .ll-btn svg{width:16px;height:16px}
  .ll-wrap{position:fixed;inset:0;z-index:9998;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;overflow:auto;
    background:radial-gradient(1200px 700px at 50% 40%,hsl(var(--primary)/.18),transparent 60%),hsl(var(--background)/.96);
    backdrop-filter:blur(18px);color:hsl(var(--foreground));animation:llIn .35s ease;padding:24px}
  @keyframes llIn{from{opacity:0;transform:scale(1.02)}to{opacity:1;transform:none}}
  .ll-orb{position:relative;width:min(220px,52vw);aspect-ratio:1;border-radius:50%;
    background:radial-gradient(circle at 35% 30%,#fff8,transparent 40%),conic-gradient(from var(--a,0deg),hsl(var(--primary)),#8b5cf6,#22d3ee,hsl(var(--primary)));
    box-shadow:0 0 80px hsl(var(--primary)/.45),inset 0 0 40px #0004;transform:scale(var(--s,1));transition:transform .08s linear;animation:llSpin 8s linear infinite}
  .ll-orb::after{content:"";position:absolute;inset:-14px;border-radius:50%;border:2px solid hsl(var(--primary)/.35);opacity:0;transform:scale(.9)}
  .ll-wrap[data-st=listening] .ll-orb::after{animation:llRing 1.6s ease-out infinite}
  .ll-wrap[data-st=thinking] .ll-orb{animation:llSpin 1.4s linear infinite;filter:saturate(1.3)}
  .ll-wrap[data-st=speaking] .ll-orb{filter:brightness(1.1)}
  @keyframes llSpin{to{--a:360deg;rotate:360deg}}
  @keyframes llRing{0%{opacity:.8;transform:scale(.92)}100%{opacity:0;transform:scale(1.35)}}
  /* --- live stage: orbiting particles, ripple rings, audio-reactive waveform --- */
  .ll-stage{position:relative;display:grid;place-items:center;width:min(268px,62vw);aspect-ratio:1;margin:6px 0;flex:none}
  /* The orb breathes up to ~1.2x, so leave room inside the stage for that. */
  .ll-stage .ll-orb{width:78%}
  .ll-ring{position:absolute;inset:0;border-radius:50%;border:2px solid hsl(var(--primary)/.5);opacity:0;pointer-events:none}
  .ll-wrap[data-st=listening] .ll-ring{animation:llRipple 2.8s cubic-bezier(.22,.61,.36,1) infinite}
  .ll-wrap[data-st=listening] .ll-ring:nth-child(2){animation-delay:.9s}
  .ll-wrap[data-st=listening] .ll-ring:nth-child(3){animation-delay:1.8s}
  .ll-wrap[data-st=thinking] .ll-ring{animation:llRipple 1.6s ease-out infinite;border-color:hsl(var(--primary)/.65)}
  .ll-wrap[data-st=speaking] .ll-ring{animation:llRipple 1.2s ease-out infinite;border-color:#22d3ee80}
  @keyframes llRipple{0%{opacity:.75;transform:scale(.86)}70%{opacity:.12}100%{opacity:0;transform:scale(1.42)}}
  .ll-p{position:absolute;top:50%;left:50%;width:6px;height:6px;margin:-3px;border-radius:50%;
    background:radial-gradient(circle,#fff,hsl(var(--primary)));box-shadow:0 0 10px hsl(var(--primary)/.9);
    opacity:.85;transform:rotate(calc(var(--i)*45deg)) translateY(calc(var(--orb-r,118px)*-1));
    animation:llOrbit 9s linear infinite;animation-delay:calc(var(--i)*-.42s)}
  .ll-p:nth-child(2n){width:4px;height:4px;opacity:.6;animation-duration:13s}
  .ll-wrap[data-st=thinking] .ll-p{animation-duration:2.6s}
  .ll-wrap[data-st=listening] .ll-p{animation-duration:5s}
  @keyframes llOrbit{from{rotate:0deg}to{rotate:360deg}}
  .ll-orb{animation:llSpin 8s linear infinite,llHue 14s ease-in-out infinite}
  @keyframes llHue{0%,100%{filter:hue-rotate(0deg) saturate(1.05)}50%{filter:hue-rotate(28deg) saturate(1.25)}}
  .ll-wrap[data-st=speaking] .ll-orb{animation:llSpin 6s linear infinite,llHue 6s ease-in-out infinite}
  .ll-glow{position:absolute;inset:-18%;border-radius:50%;pointer-events:none;
    background:radial-gradient(circle,hsl(var(--primary)/.35),transparent 62%);filter:blur(18px);
    transform:scale(calc(.9 + var(--lvl,0)*.28));transition:transform .12s linear}
  .ll-wave{display:flex;align-items:center;justify-content:center;gap:4px;height:34px;margin-top:-6px}
  .ll-wave i{display:block;width:4px;height:100%;border-radius:99px;background:linear-gradient(hsl(var(--primary)),#22d3ee);
    transform-origin:center;transform:scaleY(calc(.12 + var(--lvl,0)*.9));opacity:.5;transition:opacity .3s}
  .ll-wave i:nth-child(3n){opacity:.85}
  .ll-wrap[data-st=speaking] .ll-wave i{opacity:.95;animation:llBar 1.1s ease-in-out infinite;animation-delay:calc(var(--i)*-70ms)}
  .ll-wrap[data-st=listening] .ll-wave i{opacity:.75}
  .ll-wrap[data-st=thinking] .ll-wave i{animation:llBreathe 1.2s ease-in-out infinite;animation-delay:calc(var(--i)*-60ms)}
  @keyframes llBar{0%,100%{transform:scaleY(calc(.18 + var(--lvl,0)*.55))}50%{transform:scaleY(calc(.35 + var(--lvl,0)*1.1))}}
  @keyframes llBreathe{0%,100%{transform:scaleY(.18)}50%{transform:scaleY(.62)}}
  .ll-status{font-size:15px;font-weight:600;letter-spacing:.02em;opacity:.85;min-height:22px;
    background:linear-gradient(90deg,hsl(var(--foreground)/.65),hsl(var(--primary)),hsl(var(--foreground)/.65));
    background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;
    animation:llShimmer 3.4s linear infinite}
  @keyframes llShimmer{from{background-position:180% 0}to{background-position:-80% 0}}
  .ll-say{max-width:640px;text-align:center;font-size:18px;line-height:1.5;min-height:56px;opacity:.95;
    transition:opacity .2s,transform .25s}
  .ll-say.fresh{animation:llSpeakIn .3s ease both}
  @keyframes llSpeakIn{from{opacity:.35;transform:translateY(4px) scale(.995)}to{opacity:.95;transform:none}}
  .ll-you{max-width:640px;text-align:center;font-size:14px;opacity:.6;min-height:20px;transition:opacity .25s}
  .ll-dots{display:inline-flex;gap:5px;margin-left:8px;vertical-align:middle}
  .ll-dots i{width:5px;height:5px;border-radius:50%;background:hsl(var(--primary));animation:llDot 1.2s ease-in-out infinite}
  .ll-dots i:nth-child(2){animation-delay:.15s}
  .ll-dots i:nth-child(3){animation-delay:.3s}
  @keyframes llDot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
  @media (prefers-reduced-motion: reduce){
    .ll-p,.ll-ring,.ll-wave i,.ll-status,.ll-orb{animation:none!important}
  }
  .ll-bar{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
  .ll-bar button{height:46px;min-width:46px;border-radius:999px;padding:0 16px;font-weight:600;font-size:14px;
    background:hsl(var(--secondary,var(--muted)));border:1px solid hsl(var(--border));transition:transform .15s}
  .ll-bar button:hover{transform:translateY(-2px)}
  .ll-bar .ll-end{background:#ef4444;color:#fff;border-color:#ef4444}
  .ll-bar .ll-on{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:transparent}
  .ll-panel{width:min(420px,92vw);border:1px solid hsl(var(--border));border-radius:18px;padding:14px 16px;background:hsl(var(--card));display:none;gap:10px;flex-direction:column}
  .ll-panel.open{display:flex;animation:llIn .25s ease}
  .ll-panel label{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:13px}
  .ll-panel select,.ll-panel input[type=range]{flex:1;max-width:240px}
  .ll-panel select{background:hsl(var(--background));border:1px solid hsl(var(--border));border-radius:10px;padding:6px 8px;color:inherit}
  .ll-note{font-size:12px;opacity:.6;text-align:center;max-width:420px}
  /* image viewer */
  .lv-wrap{position:fixed;inset:0;z-index:9999;background:#000e;display:flex;align-items:center;justify-content:center;overflow:hidden;
    animation:llIn .2s ease;touch-action:none;user-select:none}
  .lv-wrap img{max-width:92vw;max-height:84vh;border-radius:12px;transform-origin:0 0;cursor:grab;will-change:transform;box-shadow:0 20px 80px #000a}
  .lv-wrap img.drag{cursor:grabbing}
  .lv-top{position:absolute;top:12px;left:12px;right:12px;display:flex;gap:8px;justify-content:flex-end;z-index:2}
  .lv-top button{height:42px;min-width:42px;padding:0 14px;border-radius:999px;background:#fff2;color:#fff;font-weight:600;font-size:14px;
    border:1px solid #fff3;backdrop-filter:blur(8px)}
  .lv-top button:hover{background:#fff3}
  .lv-cap{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);color:#fffc;font-size:13px;max-width:90vw;text-align:center;
    background:#0008;padding:6px 12px;border-radius:999px}
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  try {
    CSS.registerProperty({ name: "--a", syntax: "<angle>", inherits: false, initialValue: "0deg" });
  } catch {}

  // ------------------------------------------------------------- image viewer
  function openViewer(src, caption) {
    const w = document.createElement("div");
    w.className = "lv-wrap";
    w.setAttribute("data-testid", "image-viewer");
    w.innerHTML = `<div class="lv-top">
      <button data-a="out" aria-label="Zoom out">−</button><button data-a="in" aria-label="Zoom in">+</button>
      <button data-a="fit">${T("Fit", "Ajustar")}</button><button data-a="dl" data-testid="button-image-download">${T("Download", "Transferir")}</button>
      <button data-a="x" aria-label="Close" data-testid="button-image-close">✕</button></div>
      <img alt="" draggable="false">${caption ? `<div class="lv-cap"></div>` : ""}`;
    const img = $("img", w);
    img.src = src;
    if (caption) $(".lv-cap", w).textContent = caption;
    document.body.appendChild(w);
    let s = 1, x = 0, y = 0;
    const apply = () => (img.style.transform = `translate(${x}px,${y}px) scale(${s})`);
    const zoomAt = (f, cx, cy) => {
      const r = img.getBoundingClientRect();
      const ns = Math.min(8, Math.max(1, s * f));
      // Keep the point under the cursor fixed while zooming.
      const L = r.left - x, Tp = r.top - y;
      x = cx - L - ((cx - r.left) / s) * ns;
      y = cy - Tp - ((cy - r.top) / s) * ns;
      s = ns;
      if (s === 1) x = y = 0;
      apply();
    };
    const center = () => {
      const r = img.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    const close = () => {
      w.remove();
      removeEventListener("keydown", key);
    };
    const key = (e) => {
      if (e.key === "Escape") close();
      if (e.key === "+" || e.key === "=") zoomAt(1.3, ...center());
      if (e.key === "-") zoomAt(1 / 1.3, ...center());
    };
    addEventListener("keydown", key);
    w.addEventListener("click", (e) => {
      const a = e.target.closest("button")?.dataset.a;
      if (a === "x" || e.target === w) return close();
      if (a === "in") zoomAt(1.4, ...center());
      if (a === "out") zoomAt(1 / 1.4, ...center());
      if (a === "fit") ((s = 1), (x = y = 0), apply());
      if (a === "dl") download(src, caption);
    });
    w.addEventListener("wheel", (e) => (e.preventDefault(), zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY)), { passive: false });
    img.addEventListener("dblclick", (e) => (s > 1 ? ((s = 1), (x = y = 0), apply()) : zoomAt(2.5, e.clientX, e.clientY)));
    // Drag to pan, pinch to zoom.
    const pts = new Map();
    let last = null, pinch = 0;
    img.addEventListener("pointerdown", (e) => {
      img.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      img.classList.add("drag");
      last = [e.clientX, e.clientY];
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
    });
    img.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        pinch = d;
        return;
      }
      if (s > 1 && last) {
        x += e.clientX - last[0];
        y += e.clientY - last[1];
        apply();
      }
      last = [e.clientX, e.clientY];
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (!pts.size) (img.classList.remove("drag"), (last = null));
    };
    img.addEventListener("pointerup", up);
    img.addEventListener("pointercancel", up);
  }
  async function download(src, caption) {
    const name = "lyra-" + (String(caption || "image").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "image");
    try {
      const blob = await (await fetch(src)).blob();
      const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url, download: `${name}.${ext}` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      alert(T("Couldn't download the image. Long-press or right-click it to save.", "Não deu para transferir. Mantém premida a imagem ou usa o botão direito para guardar."));
    }
  }
  // Open message images in the viewer instead of a new tab (data: images can't open in a tab).
  document.addEventListener(
    "click",
    (e) => {
      const img = e.target.closest?.("img");
      if (!img || img.closest(".lv-wrap")) return;
      const inChat = img.closest('[data-testid=list-messages], [data-testid^=message-], figure');
      if (!inChat || img.width < 60) return;
      e.preventDefault();
      e.stopPropagation();
      openViewer(img.currentSrc || img.src, img.alt || "");
    },
    true,
  );

  // ---------------------------------------------------------------- live voice
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  let ui = null;

  function voices() {
    return synth ? synth.getVoices() : [];
  }
  function pickVoice() {
    const all = voices();
    const want = store.get("voice", "");
    const lang = store.get("lang", navigator.language || "en-US");
    return all.find((v) => v.voiceURI === want) || all.find((v) => v.lang === lang && /natural|neural|google|premium|enhanced/i.test(v.name)) || all.find((v) => v.lang === lang) || all.find((v) => v.lang.slice(0, 2) === lang.slice(0, 2)) || null;
  }

  function openLive() {
    if (ui) return;
    if (!SR || !synth) {
      alert(T("Live voice needs Chrome, Edge or Safari with microphone access.", "A conversa por voz precisa do Chrome, Edge ou Safari com acesso ao microfone."));
      return;
    }
    const w = document.createElement("div");
    w.className = "ll-wrap";
    w.setAttribute("data-testid", "live-voice");
    w.innerHTML = `
      <div class="ll-status"></div>
      <div class="ll-stage">
        <div class="ll-glow"></div>
        <span class="ll-ring"></span><span class="ll-ring"></span><span class="ll-ring"></span>
        <div class="ll-orb"></div>
        ${[0,1,2,3,4,5,6,7].map((i) => `<span class="ll-p" style="--i:${i}"></span>`).join("")}
      </div>
      <div class="ll-wave">${Array.from({ length: 21 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</div>
      <div class="ll-say"></div>
      <div class="ll-you"></div>
      <div class="ll-bar">
        <button class="ll-mic" data-testid="button-live-mic">${T("Mute", "Silenciar")}</button>
        <button class="ll-set" data-testid="button-live-voice">${T("Voice", "Voz")}</button>
        <button class="ll-end" data-testid="button-live-end">${T("End", "Terminar")}</button>
      </div>
      <div class="ll-panel">
        <label>${T("Language", "Idioma")} <select class="ll-lang">
          <option value="pt-PT">Português (Portugal)</option><option value="pt-BR">Português (Brasil)</option>
          <option value="en-US">English (US)</option><option value="en-GB">English (UK)</option>
          <option value="es-ES">Español</option><option value="fr-FR">Français</option><option value="de-DE">Deutsch</option><option value="it-IT">Italiano</option>
        </select></label>
        <label>${T("Lyra's voice", "Voz da Lyra")} <select class="ll-voice" data-testid="select-live-voice"></select></label>
        <label>${T("Speed", "Velocidade")} <input class="ll-rate" type="range" min="0.6" max="1.6" step="0.05"></label>
        <label>${T("Pitch", "Tom")} <input class="ll-pitch" type="range" min="0.5" max="1.8" step="0.05"></label>
        <button class="ll-test" style="height:36px;border-radius:999px;border:1px solid hsl(var(--border))">${T("Try this voice", "Experimentar voz")}</button>
      </div>
      <div class="ll-note">${T("Talk any time. If you speak while Lyra is talking, she stops and listens.", "Fala quando quiseres. Se falares enquanto a Lyra fala, ela para e ouve-te.")}</div>`;
    document.body.appendChild(w);
    const el = {
      st: $(".ll-status", w), orb: $(".ll-orb", w), stage: $(".ll-stage", w), glow: $(".ll-glow", w), wave: $(".ll-wave", w),
      say: $(".ll-say", w), you: $(".ll-you", w),
      lang: $(".ll-lang", w), voice: $(".ll-voice", w), rate: $(".ll-rate", w), pitch: $(".ll-pitch", w), panel: $(".ll-panel", w), mic: $(".ll-mic", w),
    };
    // Orbiting particles ride just outside the orb, whatever its size on screen.
    const fitOrbit = () => {
      const r = Math.max(60, Math.round(el.orb.offsetWidth / 2 + 10));
      el.stage.style.setProperty("--orb-r", r + "px");
    };
    fitOrbit();
    addEventListener("resize", fitOrbit);
    let lang = store.get("lang", /^pt-BR/i.test(navigator.language) ? "pt-BR" : /^pt/i.test(navigator.language) ? "pt-PT" : navigator.language || "en-US");
    if (![...el.lang.options].some((o) => o.value === lang)) lang = "en-US";
    el.lang.value = lang;
    el.rate.value = store.get("rate", 1.05);
    el.pitch.value = store.get("pitch", 1.05);
    const fillVoices = () => {
      const list = voices().filter((v) => v.lang.slice(0, 2) === lang.slice(0, 2));
      const cur = pickVoice();
      el.voice.innerHTML = (list.length ? list : voices()).map((v) => `<option value="${v.voiceURI}">${v.name}</option>`).join("") || `<option value="">${T("Default voice", "Voz padrão")}</option>`;
      if (cur) el.voice.value = cur.voiceURI;
    };
    fillVoices();
    synth.onvoiceschanged = fillVoices;

    const history = [];
    let state = "idle", muted = false, rec = null, ctrl = null, heard = "", sendTimer = 0, speakingText = "", queue = [], alive = true, turn = 0;
    const setState = (s) => {
      state = s;
      w.dataset.st = s;
      const label = { listening: T("Listening…", "A ouvir…"), thinking: T("Thinking…", "A pensar…"), speaking: T("Lyra is speaking · talk to interrupt", "A Lyra está a falar · fala para interromper"), idle: T("Microphone off", "Microfone desligado") }[s] || "";
      el.st.textContent = label;
      if (s === "thinking") {
        const dots = document.createElement("span");
        dots.className = "ll-dots";
        dots.innerHTML = "<i></i><i></i><i></i>";
        el.st.appendChild(dots);
      }
    };

    // Orb reacts to the microphone level.
    let audioCtx = null, stream = null, raf = 0;
    navigator.mediaDevices?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then((st) => {
      if (!alive) return st.getTracks().forEach((t) => t.stop());
      stream = st;
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const an = audioCtx.createAnalyser();
      an.fftSize = 512;
      audioCtx.createMediaStreamSource(st).connect(an);
      const buf = new Uint8Array(an.fftSize);
      let smooth = 0;
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) ** 2;
        const raw = Math.min(1, Math.sqrt(sum / buf.length) / 26);
        // Ease the level so the orb and waveform breathe instead of twitching.
        smooth = smooth * 0.82 + raw * 0.18;
        const lvl = muted ? 0 : smooth;
        const pulse = state === "speaking" ? 0.05 * Math.sin(Date.now() / 110) + 0.03 : 0;
        el.orb.style.setProperty("--s", Math.min(1.2, 1 + lvl * 0.22 + pulse).toFixed(3));
        w.style.setProperty("--lvl", lvl.toFixed(3));
        raf = requestAnimationFrame(loop);
      };
      loop();
    }).catch(() => {});

    const stopSpeaking = () => {
      queue = [];
      speakingText = "";
      try {
        synth.cancel();
      } catch {}
    };
    const interrupt = () => {
      turn++;
      ctrl?.abort();
      ctrl = null;
      stopSpeaking();
      setState("listening");
    };
    const words = (t) => t.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
    // Ignore the microphone picking up Lyra's own voice.
    const isEcho = (t) => {
      if (!speakingText) return false;
      const said = new Set(words(speakingText));
      const w2 = words(t);
      return w2.length > 0 && w2.filter((x) => said.has(x)).length / w2.length > 0.6;
    };
    const speakNext = () => {
      if (!queue.length) {
        speakingText = "";
        if (state === "speaking" && !ctrl) setState("listening");
        return;
      }
      const text = queue.shift();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      if (v) u.voice = v;
      u.lang = v?.lang || lang;
      u.rate = +el.rate.value;
      u.pitch = +el.pitch.value;
      const my = turn;
      u.onend = u.onerror = () => my === turn && speakNext();
      speakingText = text;
      setState("speaking");
      synth.speak(u);
    };
    const say = (text) => {
      queue.push(text);
      if (!synth.speaking && !speakingText) speakNext();
    };
    // Soft fade whenever the caption changes, so words land instead of snapping.
    const setSay = (t) => {
      if (el.say.textContent === t) return;
      el.say.textContent = t;
      el.say.classList.remove("fresh");
      void el.say.offsetWidth;
      el.say.classList.add("fresh");
    };

    async function reply(userText) {
      interrupt();
      history.push({ role: "user", content: userText });
      el.you.textContent = userText;
      setSay("");
      setState("thinking");
      const my = ++turn;
      ctrl = new AbortController();
      let full = "", pending = "";
      try {
        for await (const ch of window.__LYRA_LOCAL__.quickReply(history, { signal: ctrl.signal, lang })) {
          if (my !== turn) return;
          if (!ch.text) continue;
          const clean = ch.text.replace(/[*_#`>]+/g, "");
          full += clean;
          pending += clean;
          setSay(full);
          // Speak sentence by sentence as the reply arrives.
          let m;
          while ((m = pending.match(/^([\s\S]*?[.!?…:;])(\s+|$)/)) && m[1].trim().length > 1) {
            say(m[1].trim());
            pending = pending.slice(m[0].length);
          }
        }
        if (my !== turn) return;
        if (pending.trim()) say(pending.trim());
        history.push({ role: "assistant", content: full });
        ctrl = null;
        if (!full) setState("listening");
      } catch (e) {
        if (e.name === "AbortError" || my !== turn) return;
        ctrl = null;
        setSay(T("I couldn't answer just now. Say that again?", "Não consegui responder agora. Podes repetir?"));
        say(el.say.textContent);
      }
    }

    const startRec = () => {
      if (!alive || muted) return;
      rec = new SR();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let interim = "", fin = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          e.results[i].isFinal ? (fin += t) : (interim += t);
        }
        const now = (fin || interim).trim();
        if (!now || isEcho(now)) return;
        // You started talking: Lyra stops right away and listens.
        if (state === "speaking" || state === "thinking") {
          if (words(now).length >= 2 || fin) interrupt();
          else return;
        }
        el.you.textContent = (heard + " " + now).trim();
        if (fin) heard = (heard + " " + fin).trim();
        clearTimeout(sendTimer);
        if (heard) sendTimer = setTimeout(() => {
          const t = heard;
          heard = "";
          if (t) reply(t);
        }, fin ? 650 : 1400);
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          el.st.textContent = T("Allow the microphone to talk with Lyra.", "Permite o microfone para falares com a Lyra.");
          muted = true;
          el.mic.classList.add("ll-on");
        }
      };
      rec.onend = () => alive && !muted && setTimeout(startRec, 150);
      try {
        rec.start();
      } catch {}
    };

    const end = () => {
      alive = false;
      turn++;
      ctrl?.abort();
      stopSpeaking();
      try {
        rec && ((rec.onend = null), rec.abort());
      } catch {}
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      audioCtx?.close().catch(() => {});
      w.remove();
      removeEventListener("keydown", esc);
      ui = null;
    };
    const esc = (e) => e.key === "Escape" && end();
    addEventListener("keydown", esc);
    $(".ll-end", w).onclick = end;
    $(".ll-set", w).onclick = () => el.panel.classList.toggle("open");
    el.mic.onclick = () => {
      muted = !muted;
      el.mic.classList.toggle("ll-on", muted);
      el.mic.textContent = muted ? T("Unmute", "Ativar som") : T("Mute", "Silenciar");
      if (muted) {
        try {
          rec && ((rec.onend = null), rec.abort());
        } catch {}
        setState("idle");
      } else {
        setState("listening");
        startRec();
      }
    };
    el.lang.onchange = () => {
      lang = el.lang.value;
      store.set("lang", lang);
      store.set("voice", "");
      fillVoices();
      try {
        rec && rec.abort();
      } catch {}
    };
    el.voice.onchange = () => store.set("voice", el.voice.value);
    el.rate.oninput = () => store.set("rate", +el.rate.value);
    el.pitch.oninput = () => store.set("pitch", +el.pitch.value);
    $(".ll-test", w).onclick = () => {
      stopSpeaking();
      say(T("Hi, I'm Lyra. This is how I sound.", "Olá, eu sou a Lyra. É assim que eu soo."));
    };

    ui = { end };
    const name = window.__LYRA_LOCAL__?.accounts?.current()?.name?.split(" ")[0];
    setState("listening");
    startRec();
    const hello = lang.startsWith("pt") ? `Olá${name ? " " + name : ""}, estou a ouvir.` : `Hi${name ? " " + name : ""}, I'm listening.`;
    setSay(hello);
    say(hello);
  }
  window.__LYRA_LIVE__ = { open: openLive, viewer: openViewer };

  // "Live" button next to the composer's microphone.
  const icon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12h2M6 8v8M10 4v16M14 7v10M18 10v4M22 12h0"/></svg>`;
  const addBtn = () => {
    const mic = document.querySelector("[data-testid=button-voice]");
    if (!mic || mic.parentElement.querySelector(".ll-btn")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ll-btn";
    b.setAttribute("data-testid", "button-live");
    b.setAttribute("aria-label", "Live voice conversation");
    b.title = T("Talk with Lyra", "Falar com a Lyra");
    b.innerHTML = icon + "<span>Live</span>";
    b.onclick = openLive;
    mic.closest("span, div")?.parentElement === mic.parentElement ? mic.parentElement.insertBefore(b, mic) : mic.insertAdjacentElement("beforebegin", b);
  };
  // One check per frame at most: streaming replies mutate the DOM constantly and
  // this used to run on every single change.
  let queued = false;
  const queueBtn = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      addBtn();
    });
  };
  new MutationObserver(queueBtn).observe(document.documentElement, { childList: true, subtree: true });
  addBtn();
})();
