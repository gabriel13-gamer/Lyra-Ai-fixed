/*!
 * Lyra Studio: personalization + motion layer.
 * - Extra appearance options inside Settings › Appearance (backgrounds, chat style,
 *   glass, width, custom color, motion level, sounds, "Surprise me").
 * - Backup / restore inside Settings › Data controls.
 * - Animated backgrounds (aurora, starfield, grid), entrance animations, a live
 *   "thinking" timer, send bursts, cursor spotlight, soft UI sounds.
 * Respects Settings › Accessibility › Reduce motion and prefers-reduced-motion.
 */
(() => {
  "use strict";
  if (window.__LYRA_STUDIO__) return;

  const KEY = "lyra.studio";
  const DEF = { bg: "aurora", bubbles: "classic", glass: true, width: "normal", motion: "lively", sounds: false, hue: null, font: "system", size: "m", radius: "soft", density: "comfy", caret: true, preset: null };
  const load = () => {
    try {
      return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) || "null") || {}) };
    } catch {
      return { ...DEF };
    }
  };
  let ST = load();
  const html = document.documentElement;
  const reducedOS = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => html.dataset.motion !== "reduced" && !reducedOS.matches && ST.motion !== "calm";
  const extra = () => motionOn() && ST.motion === "extra";

  function apply() {
    html.dataset.lsBg = ST.bg;
    html.dataset.lsBubbles = ST.bubbles;
    html.dataset.lsGlass = ST.glass ? "on" : "off";
    html.dataset.lsWidth = ST.width;
    html.dataset.lsMotion = ST.motion;
    html.dataset.lsFont = ST.font;
    html.dataset.lsSize = ST.size;
    html.dataset.lsRadius = ST.radius;
    html.dataset.lsDensity = ST.density;
    html.dataset.lsCaret = ST.caret ? "on" : "off";
    if (ST.hue != null) {
      html.dataset.lsHue = "on";
      html.style.setProperty("--ls-hue", ST.hue);
    } else {
      delete html.dataset.lsHue;
      html.style.removeProperty("--ls-hue");
    }
    bg.update?.();
  }
  function set(patch) {
    ST = { ...ST, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(ST));
    } catch {}
    apply();
    syncPanel();
  }

  // ------------------------------------------------------------------ CSS
  const css = String.raw`
@property --accent-h { syntax: "<number>"; inherits: true; initial-value: 38; }
[data-accent=sunset]{--accent-h:18;--accent-s:90%}
[data-accent=crimson]{--accent-h:354;--accent-s:78%}
[data-accent=ocean]{--accent-h:222;--accent-s:85%}
[data-accent=lime]{--accent-h:88;--accent-s:62%}
[data-accent=orchid]{--accent-h:300;--accent-s:60%}
[data-accent=aurora]{--accent-s:78%;animation:lsHue 40s linear infinite}
html[data-motion=reduced][data-accent=aurora]{animation:none}
html[data-ls-hue=on]{--accent-h:var(--ls-hue)!important;--accent-s:80%!important;animation:none!important}
@keyframes lsHue{from{--accent-h:0}to{--accent-h:360}}

/* ---------- background layer ---------- */
body{background:hsl(var(--background))}
#root{position:relative;z-index:1}
html:not([data-ls-bg=plain]) #root>div.bg-background{background:transparent}
#ls-bg{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:hsl(var(--background))}
#ls-bg>*{position:absolute;inset:0}
#ls-bg .blob{position:absolute;border-radius:50%;filter:blur(100px);opacity:.18;will-change:transform}
html:not(.dark) #ls-bg .blob{opacity:.16}
#ls-bg .b1{width:46vmax;height:46vmax;left:18vmax;top:-18vmax;background:hsl(var(--accent-h) 85% 55%);animation:lsBlob1 26s ease-in-out infinite}
#ls-bg .b2{width:40vmax;height:40vmax;right:-10vmax;top:8vmax;background:hsl(calc(var(--accent-h) + 30) 70% 52%);animation:lsBlob2 32s ease-in-out infinite}
#ls-bg .b3{width:36vmax;height:36vmax;left:30%;bottom:-18vmax;background:hsl(calc(var(--accent-h) + 200) 60% 50%);animation:lsBlob3 38s ease-in-out infinite}
@keyframes lsBlob1{50%{transform:translate(12vmax,10vmax) scale(1.15)}}
@keyframes lsBlob2{50%{transform:translate(-14vmax,8vmax) scale(.9)}}
@keyframes lsBlob3{50%{transform:translate(-8vmax,-12vmax) scale(1.2)}}
#ls-bg .grid{background-image:linear-gradient(hsl(var(--foreground)/.05) 1px,transparent 1px),linear-gradient(90deg,hsl(var(--foreground)/.05) 1px,transparent 1px);background-size:44px 44px;-webkit-mask-image:radial-gradient(ellipse 70% 60% at 50% 40%,#000 30%,transparent 75%);mask-image:radial-gradient(ellipse 70% 60% at 50% 40%,#000 30%,transparent 75%);animation:lsGrid 18s linear infinite}
#ls-bg .grid-glow{background:radial-gradient(600px circle at 50% 30%,hsl(var(--primary)/.12),transparent 60%)}
@keyframes lsGrid{to{background-position:44px 44px,44px 44px}}
#ls-bg .spot{opacity:0;transition:opacity .6s;background:radial-gradient(520px circle at var(--mx,50%) var(--my,40%),hsl(var(--primary)/.10),transparent 60%)}
html[data-ls-motion=extra] #ls-bg .spot{opacity:1}
html:not([data-ls-bg=plain]) .home-glow{opacity:.75}
html[data-ls-bg=plain] #ls-bg{display:none}

/* ---------- glass ---------- */
html[data-ls-glass=on]:not([data-ls-bg=plain]) aside[data-testid=sidebar]{background:hsl(var(--sidebar)/.62);backdrop-filter:blur(22px) saturate(1.3);-webkit-backdrop-filter:blur(22px) saturate(1.3)}
html[data-ls-glass=on]:not([data-ls-bg=plain]) .composer-shell{background:hsl(var(--composer)/.78);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}
html[data-ls-glass=on]:not([data-ls-bg=plain]) .bg-gradient-to-t.from-background{background-image:linear-gradient(to top,hsl(var(--background)/.92),hsl(var(--background)/.55) 60%,transparent)}

/* ---------- width ---------- */
html[data-ls-width=wide] .max-w-\[760px\]{max-width:940px}
html[data-ls-width=wide] .max-w-\[720px\]{max-width:860px}

/* ---------- chat styles ---------- */
html[data-ls-bubbles=gradient] [data-testid^=message-user-]>div:first-child{background:linear-gradient(135deg,hsl(var(--accent-h) var(--accent-s) 62%),hsl(calc(var(--accent-h) - 18) 80% 52%));color:hsl(var(--primary-foreground));box-shadow:0 8px 24px -10px hsl(var(--primary)/.6)}
html[data-ls-bubbles=minimal] [data-testid^=message-user-]>div:first-child{background:transparent;border-right:3px solid hsl(var(--primary));border-radius:4px;padding-right:14px;font-weight:500}
html[data-ls-bubbles=outline] [data-testid^=message-user-]>div:first-child{background:hsl(var(--primary)/.08);border:1px solid hsl(var(--primary)/.45)}

/* ---------- motion (lively + extra) ---------- */
html[data-ls-motion=lively] , html[data-ls-motion=extra]{--ls-on:1}
@keyframes lsRise{from{opacity:0;transform:translateY(14px) scale(.98);filter:blur(4px)}}
@keyframes lsPopR{from{opacity:0;transform:translateX(18px) scale(.94)}60%{transform:translateX(-2px) scale(1.01)}}
@keyframes lsSlideL{from{opacity:0;transform:translateX(-10px)}}
@keyframes lsFloat{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-6px) rotate(8deg)}}
@keyframes lsSpin{to{transform:rotate(360deg)}}
@keyframes lsPulse{0%,100%{box-shadow:0 0 0 0 hsl(var(--primary)/.45)}50%{box-shadow:0 0 0 7px hsl(var(--primary)/0)}}
@keyframes lsDevelop{from{filter:blur(22px) saturate(0) brightness(1.3);transform:scale(1.04);opacity:.4}}
@keyframes lsBorder{to{--ls-ang:360deg}}
@property --ls-ang { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
@keyframes lsDot{0%,80%,100%{transform:scale(.5);opacity:.35}40%{transform:scale(1);opacity:1}}
@keyframes lsBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}

html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) div:has(>[data-testid=text-greeting])>div:first-child svg{animation:lsFloat 6s ease-in-out infinite}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=button-suggestion-]{animation:lsRise .6s cubic-bezier(.16,1,.3,1) both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=button-suggestion-]:nth-child(2){animation-delay:.08s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=button-suggestion-]:nth-child(3){animation-delay:.16s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=button-suggestion-]:nth-child(4){animation-delay:.24s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=button-suggestion-]{transition:transform .25s cubic-bezier(.16,1,.3,1),border-color .2s,background .2s,color .2s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=button-suggestion-]:hover{transform:translateY(-2px)}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=message-user-].msg-enter{animation:lsPopR .5s cubic-bezier(.16,1,.3,1) both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=message-assistant-].msg-enter{animation:lsRise .55s cubic-bezier(.16,1,.3,1) both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) .ls-live>div:first-child{animation:lsPulse 1.8s ease-in-out infinite;border-color:hsl(var(--primary)/.6)}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) .ls-live>div:first-child svg{animation:lsSpin 3s linear infinite}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid=code-block]{animation:lsRise .45s ease-out both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid=img-generated]{animation:lsDevelop 1.4s cubic-bezier(.16,1,.3,1) both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=link-chat-]{transition:transform .2s cubic-bezier(.16,1,.3,1)}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=link-chat-]:hover{transform:translateX(3px)}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) aside [data-testid^=link-chat-]{animation:lsSlideL .35s ease-out both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [role=menu] [role=menuitem]{animation:lsRise .3s cubic-bezier(.16,1,.3,1) both}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [role=menu] [role=menuitem]:nth-child(2){animation-delay:.03s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [role=menu] [role=menuitem]:nth-child(3){animation-delay:.06s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [role=menu] [role=menuitem]:nth-child(4){animation-delay:.09s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [role=menu] [role=menuitem]:nth-child(n+5){animation-delay:.12s}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid=button-scroll-bottom]{animation:lsBounce 1.6s ease-in-out infinite}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) :is([data-testid=button-send],[data-testid=button-tools],[data-testid=button-voice],[data-testid=button-new-chat],[data-testid^=button-suggestion-]):active{transform:scale(.93)}
[data-testid=button-model-selector] svg{transition:transform .25s ease}
[data-testid=button-model-selector][aria-expanded=true] svg{transform:rotate(180deg)}

/* animated border on the composer while focused */
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) .composer-shell:focus-within::before,
html.ls-streaming:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) .composer-shell::before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1px;pointer-events:none;background:conic-gradient(from var(--ls-ang),transparent 0 70%,hsl(var(--primary)) 82%,hsl(calc(var(--accent-h) + 60) 80% 65%) 90%,transparent 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:lsBorder 3.2s linear infinite}

/* thinking timer */
.ls-think{display:inline-flex;align-items:center;gap:8px;margin-left:6px;font-size:12px;color:hsl(var(--muted-foreground))}
.ls-dots{display:inline-flex;gap:3px}
.ls-dots i{width:5px;height:5px;border-radius:50%;background:hsl(var(--primary));animation:lsDot 1.2s ease-in-out infinite}
.ls-dots i:nth-child(2){animation-delay:.15s}.ls-dots i:nth-child(3){animation-delay:.3s}
.ls-think .hint{opacity:0;transition:opacity .5s}
.ls-think .hint.show{opacity:.85}

/* send burst + ripple */
.ls-spark{position:fixed;z-index:9999;width:6px;height:6px;border-radius:50%;pointer-events:none;background:hsl(var(--primary));box-shadow:0 0 8px hsl(var(--primary))}
.ls-ripple{position:absolute;border-radius:50%;pointer-events:none;background:hsl(var(--primary)/.28);transform:scale(0);animation:lsRipple .6s ease-out forwards}
@keyframes lsRipple{to{transform:scale(2.6);opacity:0}}

/* ---------- Studio settings block ---------- */
.ls-studio{margin-top:18px;border:1px solid hsl(var(--border));border-radius:16px;padding:4px 16px 8px;background:linear-gradient(160deg,hsl(var(--primary)/.07),transparent 55%)}
.ls-studio-h{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0 6px}
.ls-studio-h b{font-size:14px}
.ls-studio-h span{display:block;font-size:12.5px;color:hsl(var(--muted-foreground));font-weight:400}
.ls-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid hsl(var(--border)/.6)}
.ls-row:last-child{border-bottom:0}
.ls-row .t{font-size:14px;font-weight:500}
.ls-row .d{font-size:12.5px;color:hsl(var(--muted-foreground));margin-top:2px}
.ls-seg{display:inline-flex;flex-wrap:nowrap;white-space:nowrap;flex-shrink:0;justify-content:flex-end;border:1px solid hsl(var(--border));background:hsl(var(--muted)/.4);border-radius:12px;padding:2px}
.ls-seg button{border:0;background:transparent;color:hsl(var(--muted-foreground));font:inherit;font-size:13px;padding:6px 11px;border-radius:10px;cursor:pointer;transition:background .2s,color .2s}
.ls-seg button:hover{color:hsl(var(--foreground))}
.ls-seg button[aria-pressed=true]{background:hsl(var(--background));color:hsl(var(--foreground));font-weight:500;box-shadow:0 1px 2px hsl(0 0% 0%/.15)}
.ls-sw{position:relative;width:40px;height:22px;border-radius:999px;border:0;background:hsl(var(--input));cursor:pointer;transition:background .2s;flex-shrink:0}
.ls-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .25s cubic-bezier(.16,1,.3,1)}
.ls-sw[aria-checked=true]{background:hsl(var(--primary))}
.ls-sw[aria-checked=true]::after{transform:translateX(18px)}
.ls-hue{display:flex;align-items:center;gap:8px}
.ls-hue input{width:150px;height:10px;-webkit-appearance:none;appearance:none;border-radius:999px;background:linear-gradient(90deg,hsl(0 80% 60%),hsl(60 80% 55%),hsl(120 60% 50%),hsl(180 70% 50%),hsl(240 80% 65%),hsl(300 70% 62%),hsl(360 80% 60%));outline:none}
.ls-hue input::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:#fff;border:3px solid hsl(var(--primary));cursor:pointer}
.ls-hue input::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:#fff;border:3px solid hsl(var(--primary));cursor:pointer}
.ls-stats{font-size:12.5px;color:hsl(var(--muted-foreground));padding:10px 0 6px;border-bottom:1px solid hsl(var(--border)/.6)}
.ls-btn{border:1px solid hsl(var(--border));background:transparent;color:inherit;font:inherit;font-size:13px;padding:6px 12px;border-radius:12px;cursor:pointer;transition:background .2s,transform .15s}
.ls-btn:hover{background:hsl(var(--accent))}
.ls-btn:active{transform:scale(.96)}
.ls-btn.primary{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:transparent;font-weight:600}
.ls-swatches{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:10px 0 4px}
.ls-sw-card{position:relative;height:52px;border-radius:12px;border:1px solid hsl(var(--border));cursor:pointer;overflow:hidden;font-size:11.5px;color:hsl(var(--foreground));display:flex;align-items:flex-end;padding:6px 8px;background:hsl(var(--card));transition:transform .2s,border-color .2s}
.ls-sw-card:hover{transform:translateY(-2px)}
.ls-sw-card[aria-pressed=true]{border-color:hsl(var(--primary));box-shadow:0 0 0 2px hsl(var(--primary)/.35)}
.ls-sw-card .pv{position:absolute;inset:0;opacity:.9}
.ls-sw-card span{position:relative;font-weight:500;text-shadow:0 1px 3px hsl(var(--background))}

/* ---------- fonts, size, corners, density ---------- */
html[data-ls-font=rounded]{--font-sans:ui-rounded,"SF Pro Rounded","Nunito","Quicksand",system-ui,sans-serif}
html[data-ls-font=serif]{--font-sans:"Source Serif 4","Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Times New Roman",serif}
html[data-ls-font=mono]{--font-sans:"JetBrains Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace}
html[data-ls-font=rounded] body,html[data-ls-font=serif] body,html[data-ls-font=mono] body{font-family:var(--font-sans)}
html[data-ls-size=s]{font-size:14.5px}
html[data-ls-size=l]{font-size:17px}
html[data-ls-size=xl]{font-size:18.5px}
html[data-ls-radius=sharp]{--radius:.2rem}
html[data-ls-radius=sharp] [data-testid^=message-user-]>div:first-child,html[data-ls-radius=sharp] .composer-shell{border-radius:6px}
html[data-ls-radius=round]{--radius:1rem}
html[data-ls-radius=round] [data-testid^=message-user-]>div:first-child{border-radius:26px}
html[data-ls-radius=round] .composer-shell{border-radius:30px}
html[data-ls-density=compact] .prose-lyra{line-height:1.5}
html[data-ls-density=compact] [data-testid^=message-]{margin-top:-6px}
html[data-ls-density=airy] .prose-lyra{line-height:1.85}
html[data-ls-density=airy] [data-testid^=message-]{margin-top:10px}

/* ---------- typing caret while Lyra writes ---------- */
@keyframes lsCaret{0%,45%{opacity:1}55%,100%{opacity:0}}
html[data-ls-caret=on] .ls-live .prose-lyra>:last-child::after{content:"";display:inline-block;width:.55em;height:1.05em;margin-left:3px;vertical-align:-.15em;border-radius:3px;background:linear-gradient(180deg,hsl(var(--primary)),hsl(calc(var(--accent-h) + 50) 80% 60%));box-shadow:0 0 12px hsl(var(--primary)/.7);animation:lsCaret 1s steps(1) infinite}

/* ---------- more motion ---------- */
@keyframes lsShine{from{background-position:-200% 0}to{background-position:200% 0}}
@keyframes lsGreet{from{opacity:0;transform:translateY(10px);letter-spacing:.06em;filter:blur(6px)}}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid=text-greeting]{animation:lsGreet .9s cubic-bezier(.16,1,.3,1) both;background:linear-gradient(90deg,hsl(var(--foreground)) 0 40%,hsl(var(--primary)) 50%,hsl(var(--foreground)) 60% 100%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:lsGreet .9s cubic-bezier(.16,1,.3,1) both,lsShine 6s 1s ease-in-out infinite}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=message-assistant-]:not(.ls-live) [data-testid^=button-]{transition:transform .2s cubic-bezier(.16,1,.3,1)}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [data-testid^=message-assistant-]:not(.ls-live) [data-testid^=button-]:hover{transform:translateY(-2px) scale(1.08)}
html:is([data-ls-motion=lively],[data-ls-motion=extra]):not([data-motion=reduced]) [role=dialog]{animation:lsRise .4s cubic-bezier(.16,1,.3,1) both}
html[data-ls-motion=extra]:not([data-motion=reduced]) [data-testid^=button-suggestion-]{transform-style:preserve-3d;will-change:transform}
html[data-ls-motion=extra]:not([data-motion=reduced]) [data-testid=button-send]{transition:transform .18s cubic-bezier(.16,1,.3,1)}

/* ---------- new backgrounds ---------- */
#ls-bg .mesh{background:radial-gradient(at 12% 18%,hsl(var(--accent-h) 85% 60%/.22) 0,transparent 45%),radial-gradient(at 88% 12%,hsl(calc(var(--accent-h) + 70) 80% 60%/.2) 0,transparent 45%),radial-gradient(at 70% 88%,hsl(calc(var(--accent-h) + 180) 70% 55%/.2) 0,transparent 50%),radial-gradient(at 20% 85%,hsl(calc(var(--accent-h) - 50) 80% 60%/.16) 0,transparent 45%);background-size:140% 140%;animation:lsMesh 22s ease-in-out infinite alternate}
@keyframes lsMesh{0%{background-position:0% 0%}50%{background-position:100% 40%}100%{background-position:30% 100%}}
#ls-bg .waves svg{position:absolute;left:0;bottom:0;width:200%;height:46vh}
#ls-bg .waves .w1{animation:lsWave 18s linear infinite;opacity:.16}
#ls-bg .waves .w2{animation:lsWave 26s linear infinite reverse;opacity:.12;height:38vh}
#ls-bg .waves .w3{animation:lsWave 34s linear infinite;opacity:.09;height:30vh}
#ls-bg .waves path{fill:hsl(var(--primary))}
@keyframes lsWave{to{transform:translateX(-50%)}}
#ls-bg canvas{position:absolute;inset:0}
@media (max-width:640px){.ls-swatches{grid-template-columns:repeat(3,1fr)}}
.ls-presets{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:10px 0 4px}
.ls-preset{position:relative;border:1px solid hsl(var(--border));border-radius:14px;padding:10px 10px 8px;background:hsl(var(--card));cursor:pointer;text-align:left;font:inherit;color:inherit;overflow:hidden;transition:transform .2s cubic-bezier(.16,1,.3,1),border-color .2s,box-shadow .2s}
.ls-preset:hover{transform:translateY(-2px)}
.ls-preset[aria-pressed=true]{border-color:hsl(var(--primary));box-shadow:0 0 0 2px hsl(var(--primary)/.35)}
.ls-preset .dots{display:flex;gap:4px;margin-bottom:6px}
.ls-preset .dots i{width:14px;height:14px;border-radius:50%}
.ls-preset b{display:block;font-size:12.5px;font-weight:600}
.ls-preset span{display:block;font-size:11px;color:hsl(var(--muted-foreground))}
@media (max-width:640px){.ls-presets{grid-template-columns:repeat(2,1fr)}}
@media (max-width:640px){.ls-seg{flex-wrap:wrap}.ls-row{flex-direction:column;align-items:flex-start;gap:8px}.ls-seg{justify-content:flex-start}.ls-swatches{grid-template-columns:repeat(3,1fr)}}
`;
  const style = document.createElement("style");
  style.id = "lyra-studio-css";
  style.textContent = css;
  document.head.append(style);

  // ------------------------------------------------------------- background
  const bg = {};
  function mountBg() {
    const el = document.createElement("div");
    el.id = "ls-bg";
    el.setAttribute("aria-hidden", "true");
    document.body.prepend(el);
    let canvas = null;
    let raf = 0;
    bg.update = () => {
      cancelAnimationFrame(raf);
      el.innerHTML = "";
      canvas = null;
      const m = motionOn();
      if (ST.bg === "aurora") el.innerHTML = '<div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>';
      if (ST.bg === "grid") el.innerHTML = '<div class="grid-glow"></div><div class="grid"></div>';
      if (ST.bg === "stars") {
        canvas = document.createElement("canvas");
        el.append(canvas);
        stars(canvas, m);
      }
      if (ST.bg === "mesh") el.innerHTML = '<div class="mesh"></div>';
      if (ST.bg === "waves") {
        const wave = (c, d) => `<svg class="${c}" viewBox="0 0 2880 320" preserveAspectRatio="none"><path d="${d}"/></svg>`;
        const d1 = "M0 160C240 90 480 90 720 160S1200 230 1440 160 1920 90 2160 160 2640 230 2880 160V320H0Z";
        const d2 = "M0 200C180 140 540 140 720 200S1260 260 1440 200 1980 140 2160 200 2700 260 2880 200V320H0Z";
        el.innerHTML = '<div class="mesh" style="opacity:.6"></div><div class="waves">' + wave("w1", d1) + wave("w2", d2) + wave("w3", d1) + "</div>";
      }
      if (ST.bg === "particles") {
        canvas = document.createElement("canvas");
        el.append(canvas);
        particles(canvas, m);
      }
      el.insertAdjacentHTML("beforeend", '<div class="spot"></div>');
      el.querySelectorAll(".blob,.grid,.mesh,.waves svg").forEach((n) => (n.style.animationPlayState = m ? "running" : "paused"));
    };

    // Drifting particles that link up when close and lean toward the cursor.
    function particles(cv, animate) {
      const ctx = cv.getContext("2d");
      let w, h, dpr, pts;
      const resize = () => {
        dpr = Math.min(2, devicePixelRatio || 1);
        w = cv.width = innerWidth * dpr;
        h = cv.height = innerHeight * dpr;
        cv.style.width = innerWidth + "px";
        cv.style.height = innerHeight + "px";
        const n = Math.min(110, Math.round((innerWidth * innerHeight) / 14000));
        pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.35 * dpr, vy: (Math.random() - 0.5) * 0.35 * dpr, r: (Math.random() * 1.6 + 0.8) * dpr }));
      };
      resize();
      addEventListener("resize", resize);
      let mx = -1e9, my = -1e9;
      addEventListener("pointermove", (e) => ((mx = e.clientX * dpr), (my = e.clientY * dpr)), { passive: true });
      const link = 130;
      const draw = () => {
        if (canvas !== cv) return;
        const hue = getComputedStyle(html).getPropertyValue("--accent-h").trim() || 38;
        const dark = html.classList.contains("dark");
        ctx.clearRect(0, 0, w, h);
        for (const p of pts) {
          if (animate) {
            const dx = mx - p.x, dy = my - p.y, d2 = dx * dx + dy * dy;
            if (d2 < (200 * dpr) ** 2) (p.vx += dx * 0.00002), (p.vy += dy * 0.00002);
            p.vx = Math.max(-1, Math.min(1, p.vx)) * 0.995;
            p.vy = Math.max(-1, Math.min(1, p.vy)) * 0.995;
            p.x = (p.x + p.vx + w) % w;
            p.y = (p.y + p.vy + h) % h;
          }
        }
        const L = link * dpr;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          for (let j = i + 1; j < pts.length; j++) {
            const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
            if (d < L) {
              ctx.strokeStyle = `hsla(${hue},80%,${dark ? 70 : 45}%,${(1 - d / L) * 0.28})`;
              ctx.lineWidth = dpr * 0.8;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${hue},85%,${dark ? 72 : 42}%,.75)`;
          ctx.fill();
        }
        if (animate && !document.hidden) raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      document.addEventListener("visibilitychange", () => !document.hidden && canvas === cv && animate && (raf = requestAnimationFrame(draw)));
    }
    function stars(cv, animate) {
      const ctx = cv.getContext("2d");
      let w, h, dpr, pts;
      const resize = () => {
        dpr = Math.min(2, devicePixelRatio || 1);
        w = cv.width = innerWidth * dpr;
        h = cv.height = innerHeight * dpr;
        cv.style.width = innerWidth + "px";
        cv.style.height = innerHeight + "px";
        const n = Math.round((innerWidth * innerHeight) / 5200);
        pts = Array.from({ length: n }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          z: Math.random() * 0.8 + 0.2,
          t: Math.random() * Math.PI * 2,
        }));
      };
      resize();
      addEventListener("resize", resize);
      let mx = 0,
        my = 0;
      addEventListener("pointermove", (e) => ((mx = e.clientX / innerWidth - 0.5), (my = e.clientY / innerHeight - 0.5)), { passive: true });
      const draw = (time) => {
        const hue = getComputedStyle(html).getPropertyValue("--accent-h").trim() || 38;
        const dark = html.classList.contains("dark");
        ctx.clearRect(0, 0, w, h);
        for (const p of pts) {
          if (animate) {
            p.y += p.z * 0.12 * dpr;
            if (p.y > h) p.y = 0;
          }
          const tw = 0.55 + 0.45 * Math.sin(p.t + time / 900);
          const x = p.x + mx * 30 * p.z * dpr;
          const y = p.y + my * 30 * p.z * dpr;
          ctx.beginPath();
          ctx.arc(x, y, p.z * 1.3 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = p.z > 0.8 ? `hsla(${hue},90%,${dark ? 75 : 45}%,${tw})` : dark ? `hsla(0,0%,100%,${tw * 0.7})` : `hsla(0,0%,20%,${tw * 0.35})`;
          ctx.fill();
        }
        if (animate && !document.hidden) raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      document.addEventListener("visibilitychange", () => !document.hidden && canvas === cv && animate && (raf = requestAnimationFrame(draw)));
    }
    addEventListener(
      "pointermove",
      (e) => {
        if (ST.motion !== "extra") return;
        el.style.setProperty("--mx", e.clientX + "px");
        el.style.setProperty("--my", e.clientY + "px");
      },
      { passive: true },
    );
  }

  // ------------------------------------------------------------------ sounds
  let actx = null;
  function tone(freqs, dur = 0.12, vol = 0.05) {
    if (!ST.sounds) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = actx.currentTime;
      freqs.forEach((f, i) => {
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = "sine";
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + i * 0.07);
        g.gain.linearRampToValueAtTime(vol, t0 + i * 0.07 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.07 + dur);
        o.connect(g).connect(actx.destination);
        o.start(t0 + i * 0.07);
        o.stop(t0 + i * 0.07 + dur + 0.02);
      });
    } catch {}
  }
  const sfx = { send: () => tone([660, 880], 0.1), done: () => tone([523, 659, 784], 0.18, 0.04), click: () => tone([1200], 0.04, 0.02) };

  // ------------------------------------------------------------ send burst
  function burst(btn) {
    if (!extra() || !btn) return;
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("i");
      s.className = "ls-spark";
      s.style.left = cx - 3 + "px";
      s.style.top = cy - 3 + "px";
      document.body.append(s);
      const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.4;
      const d = 28 + Math.random() * 38;
      s.animate(
        [
          { transform: "translate(0,0) scale(1)", opacity: 1 },
          { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d - 18}px) scale(0)`, opacity: 0 },
        ],
        { duration: 650 + Math.random() * 300, easing: "cubic-bezier(.16,1,.3,1)" },
      ).onfinish = () => s.remove();
    }
  }
  function ripple(e) {
    if (!extra()) return;
    const b = e.target.closest("[data-testid^=button-suggestion-],[data-testid=button-new-chat],[data-testid^=link-chat-],.ls-btn");
    if (!b) return;
    const r = b.getBoundingClientRect();
    const size = Math.max(r.width, r.height);
    const s = document.createElement("span");
    s.className = "ls-ripple";
    s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    if (getComputedStyle(b).position === "static") b.style.position = "relative";
    b.style.overflow = "hidden";
    b.append(s);
    setTimeout(() => s.remove(), 650);
  }

  // ------------------------------------------------------ live chat signals
  let wasStreaming = false;
  let thinkStart = 0;
  let thinkTimer = 0;
  function watchChat() {
    const streaming = !!document.querySelector("[data-testid=button-stop]");
    html.classList.toggle("ls-streaming", streaming);
    const live = streaming ? [...document.querySelectorAll("[data-testid^=message-assistant-]")].pop() : null;
    document.querySelectorAll(".ls-live").forEach((n) => n !== live && n.classList.remove("ls-live"));
    if (live) live.classList.add("ls-live");
    if (wasStreaming && !streaming) sfx.done();
    wasStreaming = streaming;

    // Thinking indicator: animated dots + elapsed seconds + a hint for the free queue.
    const think = live && [...live.querySelectorAll(".text-shimmer")].find((n) => /^Thinking/.test(n.textContent));
    if (think && !think.parentElement.querySelector(".ls-think")) {
      thinkStart = Date.now();
      const box = document.createElement("span");
      box.className = "ls-think";
      box.innerHTML = '<span class="ls-dots"><i></i><i></i><i></i></span><span class="sec"></span><span class="hint">Free AI is warming up, this can take up to a minute</span>';
      think.parentElement.append(box);
      clearInterval(thinkTimer);
      thinkTimer = setInterval(() => {
        if (!box.isConnected) return clearInterval(thinkTimer);
        const s = Math.round((Date.now() - thinkStart) / 1000);
        box.querySelector(".sec").textContent = s >= 2 ? `${s}s` : "";
        box.querySelector(".hint").classList.toggle("show", s >= 8);
      }, 500);
    }
  }

  // ---------------------------------------------------------- settings UI
  const BGS = [
    ["aurora", "Aurora", "radial-gradient(circle at 20% 30%,hsl(var(--accent-h) 85% 55%/.7),transparent 50%),radial-gradient(circle at 80% 60%,hsl(calc(var(--accent-h) + 60) 75% 55%/.6),transparent 55%)"],
    ["stars", "Starfield", "radial-gradient(1px 1px at 20% 30%,#fff,transparent),radial-gradient(1px 1px at 60% 70%,#fff,transparent),radial-gradient(1.5px 1.5px at 80% 20%,hsl(var(--primary)),transparent),radial-gradient(1px 1px at 35% 80%,#fff,transparent),linear-gradient(hsl(230 30% 8%),hsl(240 25% 12%))"],
    ["grid", "Grid", "linear-gradient(hsl(var(--foreground)/.12) 1px,transparent 1px) 0 0/12px 12px,linear-gradient(90deg,hsl(var(--foreground)/.12) 1px,transparent 1px) 0 0/12px 12px"],
    ["glow", "Glow", "radial-gradient(closest-side,hsl(var(--primary)/.45),transparent)"],
    ["mesh", "Mesh", "radial-gradient(at 15% 20%,hsl(var(--accent-h) 85% 60%/.6),transparent 50%),radial-gradient(at 85% 20%,hsl(calc(var(--accent-h) + 70) 80% 60%/.55),transparent 50%),radial-gradient(at 60% 90%,hsl(calc(var(--accent-h) + 180) 70% 55%/.55),transparent 55%)"],
    ["waves", "Waves", "linear-gradient(transparent 55%,hsl(var(--primary)/.35) 55% 70%,hsl(var(--primary)/.55) 70%)"],
    ["particles", "Particles", "radial-gradient(2px 2px at 20% 30%,hsl(var(--primary)),transparent),radial-gradient(2px 2px at 55% 60%,hsl(var(--primary)),transparent),radial-gradient(2px 2px at 80% 25%,hsl(var(--primary)),transparent),linear-gradient(35deg,transparent 48%,hsl(var(--primary)/.4) 49% 50%,transparent 51%)"],
    ["plain", "Plain", "hsl(var(--background))"],
  ];
  const PRESETS = [
    ["midnight", "Midnight", "Stars, violet glass", [262, "stars", "gradient", "rounded", "round"]],
    ["sunrise", "Sunrise", "Warm mesh, soft", [24, "mesh", "classic", "system", "soft"]],
    ["ocean", "Ocean", "Waves, calm blues", [205, "waves", "outline", "system", "round"]],
    ["forest", "Forest", "Green aurora, serif", [140, "aurora", "minimal", "serif", "soft"]],
    ["neon", "Neon", "Particles, sharp", [310, "particles", "gradient", "mono", "sharp"]],
    ["candy", "Candy", "Pink glow, bubbly", [330, "glow", "gradient", "rounded", "round"]],
    ["paper", "Paper", "Plain and focused", [38, "plain", "minimal", "serif", "sharp"]],
    ["matrix", "Matrix", "Green grid, code", [120, "grid", "outline", "mono", "sharp"]],
  ];
  const seg = (k, opts) =>
    `<div class="ls-seg" role="group">${opts.map(([v, l]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${ST[k] === v}">${l}</button>`).join("")}</div>`;
  const sw = (k, label) => `<button type="button" class="ls-sw" role="switch" data-sw="${k}" aria-checked="${!!ST[k]}" aria-label="${label}"></button>`;

  function studioHTML() {
    return `
<div class="ls-studio-h"><div><b>Lyra Studio</b><span>Make Lyra yours: backgrounds, chat style, color and motion.</span></div><button type="button" class="ls-btn primary" data-act="surprise">Surprise me</button></div>
<div class="ls-row" style="display:block"><div class="t">Themes</div><div class="d">One tap sets the color, background, chat style, font and corners.</div>
  <div class="ls-presets">${PRESETS.map(([id, l, d, [h]]) => `<button type="button" class="ls-preset" data-preset="${id}" aria-pressed="${ST.preset === id}"><span class="dots"><i style="background:hsl(${h} 80% 58%)"></i><i style="background:hsl(${h + 40} 75% 60%)"></i><i style="background:hsl(${h + 180} 60% 55%)"></i></span><b>${l}</b><span>${d}</span></button>`).join("")}</div></div>
<div class="ls-row" style="display:block"><div class="t">Background</div>
  <div class="ls-swatches">${BGS.map(([v, l, pv]) => `<button type="button" class="ls-sw-card" data-k="bg" data-v="${v}" aria-pressed="${ST.bg === v}"><span class="pv" style="background:${pv}"></span><span>${l}</span></button>`).join("")}</div></div>
<div class="ls-row"><div><div class="t">Custom color</div><div class="d">Pick any hue, overrides the accent above.</div></div>
  <div class="ls-hue"><input type="range" min="0" max="359" step="1" value="${ST.hue ?? 38}" data-act="hue" aria-label="Custom accent hue"><button type="button" class="ls-btn" data-act="hue-reset"${ST.hue == null ? " hidden" : ""}>Reset</button></div></div>
<div class="ls-row"><div><div class="t">Chat style</div><div class="d">How your messages look.</div></div>${seg("bubbles", [["classic", "Classic"], ["gradient", "Gradient"], ["outline", "Outline"], ["minimal", "Minimal"]])}</div>
<div class="ls-row"><div><div class="t">Font</div><div class="d">The typeface across Lyra.</div></div>${seg("font", [["system", "System"], ["rounded", "Rounded"], ["serif", "Serif"], ["mono", "Mono"]])}</div>
<div class="ls-row"><div><div class="t">Text size</div></div>${seg("size", [["s", "S"], ["m", "M"], ["l", "L"], ["xl", "XL"]])}</div>
<div class="ls-row"><div><div class="t">Corners</div><div class="d">How rounded bubbles, cards and the composer are.</div></div>${seg("radius", [["sharp", "Sharp"], ["soft", "Soft"], ["round", "Round"]])}</div>
<div class="ls-row"><div><div class="t">Spacing</div></div>${seg("density", [["compact", "Compact"], ["comfy", "Comfortable"], ["airy", "Airy"]])}</div>
<div class="ls-row"><div><div class="t">Typing cursor</div><div class="d">A glowing cursor while Lyra writes.</div></div>${sw("caret", "Typing cursor")}</div>
<div class="ls-row"><div><div class="t">Glass effect</div><div class="d">Frosted, see-through sidebar and composer.</div></div>${sw("glass", "Glass effect")}</div>
<div class="ls-row"><div><div class="t">Chat width</div></div>${seg("width", [["normal", "Normal"], ["wide", "Wide"]])}</div>
<div class="ls-row"><div><div class="t">Animations</div><div class="d">Extra adds a spotlight that follows your cursor, sparks when you send, and ripples.</div></div>${seg("motion", [["calm", "Calm"], ["lively", "Lively"], ["extra", "Extra"]])}</div>
<div class="ls-row"><div><div class="t">Sounds</div><div class="d">Soft tones when you send and when Lyra finishes.</div></div>${sw("sounds", "Sounds")}</div>`;
  }

  function syncPanel() {
    document.querySelectorAll(".ls-studio [data-k]").forEach((b) => b.setAttribute("aria-pressed", String(ST[b.dataset.k] === b.dataset.v)));
    document.querySelectorAll(".ls-studio [data-preset]").forEach((b) => b.setAttribute("aria-pressed", String(ST.preset === b.dataset.preset)));
    document.querySelectorAll(".ls-studio [data-sw]").forEach((b) => b.setAttribute("aria-checked", String(!!ST[b.dataset.sw])));
    const rs = document.querySelector('.ls-studio [data-act="hue-reset"]');
    if (rs) rs.hidden = ST.hue == null;
  }

  function onStudioClick(e) {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.preset) {
      const p = PRESETS.find((x) => x[0] === t.dataset.preset);
      const [hue, bgv, bubbles, font, radius] = p[3];
      set({ preset: p[0], hue, bg: bgv, bubbles, font, radius, glass: bgv !== "plain" });
      const r = document.querySelector('.ls-studio [data-act="hue"]');
      if (r) r.value = hue;
      burst(t);
      sfx.done();
    } else if (t.dataset.k) {
      set({ [t.dataset.k]: t.dataset.v, preset: null });
      sfx.click();
    } else if (t.dataset.sw) {
      set({ [t.dataset.sw]: !ST[t.dataset.sw] });
      sfx.click();
    } else if (t.dataset.act === "hue-reset") set({ hue: null });
    else if (t.dataset.act === "surprise") {
      const pick = (a) => a[Math.floor(Math.random() * a.length)];
      set({
        preset: null,
        bg: pick(["aurora", "stars", "grid", "glow", "mesh", "waves", "particles"]),
        font: pick(["system", "rounded", "serif", "system"]),
        radius: pick(["soft", "round", "sharp"]),
        bubbles: pick(["classic", "gradient", "outline", "minimal"]),
        hue: Math.floor(Math.random() * 360),
        glass: Math.random() > 0.3,
      });
      const r = document.querySelector('.ls-studio [data-act="hue"]');
      if (r) r.value = ST.hue;
      burst(t);
      sfx.done();
    }
  }

  function enhanceSettings() {
    const dlg = document.querySelector("[data-testid=dialog-settings]");
    if (!dlg) return;
    const title = [...dlg.querySelectorAll("h2")].find((h) => !h.classList.contains("sr-only"))?.textContent?.trim();
    const scroller = dlg.querySelector(".scroll-thin.overflow-y-auto");
    if (!scroller) return;
    if (title !== "Appearance") scroller.querySelectorAll(".ls-studio").forEach((n) => n.remove());
    if (title !== "Data controls") scroller.querySelectorAll(".ls-data").forEach((n) => n.remove());
    if (title === "Appearance" && !scroller.querySelector(".ls-studio")) {
      const box = document.createElement("section");
      box.className = "ls-studio";
      box.innerHTML = studioHTML();
      box.addEventListener("click", onStudioClick);
      box.querySelector('[data-act="hue"]').addEventListener("input", (e) => set({ hue: +e.target.value }));
      scroller.append(box);
      // Picking a built-in accent clears the custom hue.
      scroller.querySelectorAll("[data-testid^=accent-]").forEach((b) => b.addEventListener("click", () => ST.hue != null && set({ hue: null })));
    }
    if (title === "Data controls" && !scroller.querySelector(".ls-data") && window.__LYRA_LOCAL__?.mode === "local") {
      const L = window.__LYRA_LOCAL__;
      const row = (t, d, btn) =>
        `<div class="flex items-center justify-between gap-6 border-b border-border/60 py-3.5"><div class="min-w-0"><div class="text-sm font-medium">${t}</div><div class="mt-0.5 text-[13px] text-muted-foreground">${d}</div></div><div class="shrink-0">${btn}</div></div>`;
      const box = document.createElement("div");
      box.className = "ls-data";
      box.innerHTML =
        row("Back up everything", "Download all chats, projects, files and memories as one file.", '<button type="button" class="ls-btn" data-act="backup">Download backup</button>') +
        row("Restore a backup", "Replace what's saved in this browser with a backup file.", '<button type="button" class="ls-btn" data-act="restore">Restore</button><input type="file" accept=".json,application/json" hidden>') +
        '<div class="ls-stats"></div>';
      scroller.prepend(box);
      L.stats().then((s) => {
        const kb = s.bytes > 1e6 ? `${(s.bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(s.bytes / 1e3))} KB`;
        box.querySelector(".ls-stats").textContent = `Saved in this browser: ${s.conversations} chats, ${s.messages} messages, ${s.projects} projects, ${s.memories} memories, ${s.files} files (${kb}).`;
      });
      const file = box.querySelector("input[type=file]");
      box.addEventListener("click", async (e) => {
        const a = e.target.closest("[data-act]")?.dataset.act;
        if (a === "backup") {
          const data = await L.backup();
          const link = document.createElement("a");
          link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
          link.download = `lyra-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.append(link);
          link.click();
          setTimeout(() => (URL.revokeObjectURL(link.href), link.remove()), 1000);
        }
        if (a === "restore") file.click();
      });
      file.addEventListener("change", async () => {
        const f = file.files?.[0];
        file.value = "";
        if (!f) return;
        try {
          const data = JSON.parse(await f.text());
          if (!confirm("Replace everything saved in this browser with this backup?")) return;
          await L.restore(data);
          location.hash = "#/";
          location.reload();
        } catch (err) {
          alert(err.message || "Couldn't read that backup.");
        }
      });
      const note = [...scroller.querySelectorAll("div")].find((d) => /API keys are kept on the server/.test(d.textContent) && !d.children.length);
      if (note) note.textContent = "Everything is saved privately in this browser. Export any conversation as Markdown, text or JSON from the menu at the top of a chat.";
    }
  }

  // ------------------------------------------------------------- wiring
  function start() {
    mountBg();
    apply();
    let q = false;
    new MutationObserver(() => {
      if (q) return;
      q = true;
      requestAnimationFrame(() => {
        q = false;
        watchChat();
        enhanceSettings();
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: false });
    // Re-render background when theme/motion settings change.
    new MutationObserver(() => bg.update()).observe(html, { attributes: true, attributeFilter: ["data-motion"] });

    document.addEventListener(
      "click",
      (e) => {
        const send = e.target.closest("[data-testid=button-send],[data-testid^=button-suggestion-]");
        if (send) {
          burst(send);
          sfx.send();
        }
        ripple(e);
      },
      true,
    );
    // Extra motion: suggestion cards tilt toward the cursor and the send button leans in.
    document.addEventListener(
      "pointermove",
      (e) => {
        if (!extra()) return;
        const card = e.target.closest?.("[data-testid^=button-suggestion-]");
        document.querySelectorAll("[data-ls-tilt]").forEach((n) => n !== card && (n.style.transform = "", n.removeAttribute("data-ls-tilt")));
        if (card) {
          const r = card.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5;
          const y = (e.clientY - r.top) / r.height - 0.5;
          card.setAttribute("data-ls-tilt", "");
          card.style.transform = `perspective(600px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg) translateY(-2px)`;
        }
        const send = document.querySelector("[data-testid=button-send]");
        if (send) {
          const r = send.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width / 2);
          const dy = e.clientY - (r.top + r.height / 2);
          const d = Math.hypot(dx, dy);
          send.style.transform = d < 90 ? `translate(${(dx * 0.18).toFixed(1)}px,${(dy * 0.18).toFixed(1)}px)` : "";
        }
      },
      { passive: true },
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target?.dataset?.testid === "input-message" && e.target.value.trim()) {
          burst(document.querySelector("[data-testid=button-send]"));
          sfx.send();
        }
      },
      true,
    );
  }

  window.__LYRA_STUDIO__ = { get: () => ({ ...ST }), set };
  apply();
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
