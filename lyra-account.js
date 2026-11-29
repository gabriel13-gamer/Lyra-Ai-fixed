/*
 * Lyra accounts UI
 * - "Forgot password?" flow: email → 6-digit code (sent by email, addressed to you by name) → new password.
 * - Unlock dialog for models that run on a Pollinations account (Claude, Gemini, Grok, GPT-5.4).
 * - Extra account controls in Settings › General: change password, Pollinations, delete account.
 * Emails go out through EmailJS when lyra-config.js has keys; otherwise the code is shown on screen.
 */
(() => {
  "use strict";
  const L = () => window.__LYRA_LOCAL__;
  const A = () => L()?.accounts;
  const CFG = () => (window.LYRA_CONFIG && window.LYRA_CONFIG.emailjs) || {};
  const emailReady = () => !!(CFG().publicKey && CFG().serviceId && CFG().templateId);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const css = `
.la-back{position:fixed;inset:0;z-index:200;display:grid;place-items:center;padding:16px;background:hsl(var(--background)/.55);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:la-fade .25s ease both}
.la-card{position:relative;width:100%;max-width:420px;border:1px solid hsl(var(--border));background:hsl(var(--card)/.92);color:hsl(var(--foreground));border-radius:24px;padding:26px 24px 22px;box-shadow:0 30px 80px -20px rgba(0,0,0,.55);animation:la-pop .45s cubic-bezier(.16,1,.3,1) both;overflow:hidden}
.la-card:before{content:"";position:absolute;inset:-40% -20% auto;height:220px;background:radial-gradient(closest-side,hsl(var(--primary)/.28),transparent);filter:blur(10px);pointer-events:none;animation:la-glow 6s ease-in-out infinite alternate}
.la-x{position:absolute;right:12px;top:12px;width:32px;height:32px;border-radius:10px;border:0;background:transparent;color:hsl(var(--muted-foreground));cursor:pointer;font-size:20px;line-height:1}
.la-x:hover{background:hsl(var(--accent));color:hsl(var(--foreground))}
.la-ico{position:relative;width:52px;height:52px;border-radius:16px;display:grid;place-items:center;margin:0 auto 14px;background:hsl(var(--primary)/.14);color:hsl(var(--primary));animation:la-float 4s ease-in-out infinite}
.la-ico svg{width:26px;height:26px}
.la-h{position:relative;text-align:center;font-size:22px;font-weight:650;letter-spacing:-.01em}
.la-p{position:relative;text-align:center;font-size:14px;color:hsl(var(--muted-foreground));margin:6px 0 18px;line-height:1.5}
.la-in{width:100%;border:1px solid hsl(var(--border));background:hsl(var(--background)/.6);color:inherit;border-radius:14px;padding:12px 14px;font:inherit;font-size:15px;outline:none;transition:border-color .2s,box-shadow .2s}
.la-in:focus{border-color:hsl(var(--primary));box-shadow:0 0 0 4px hsl(var(--primary)/.15)}
.la-code{display:flex;gap:8px;justify-content:center}
.la-code input{width:46px;height:56px;text-align:center;font-size:24px;font-weight:650;padding:0;border-radius:14px}
.la-code input.on{border-color:hsl(var(--primary));transform:translateY(-2px)}
.la-btn{position:relative;width:100%;margin-top:14px;border:0;border-radius:14px;padding:12px;font:inherit;font-size:15px;font-weight:650;cursor:pointer;background:hsl(var(--primary));color:hsl(var(--primary-foreground));box-shadow:0 10px 24px -10px hsl(var(--primary)/.7);transition:transform .15s,box-shadow .2s,opacity .2s}
.la-btn:hover{transform:translateY(-1px);box-shadow:0 14px 30px -10px hsl(var(--primary)/.8)}
.la-btn:active{transform:translateY(0)}
.la-btn[disabled]{opacity:.6;cursor:default;transform:none}
.la-btn.ghost{background:transparent;color:hsl(var(--foreground));border:1px solid hsl(var(--border));box-shadow:none}
.la-btn.ghost:hover{background:hsl(var(--accent))}
.la-link{display:block;margin:14px auto 0;border:0;background:none;color:hsl(var(--muted-foreground));font:inherit;font-size:13px;cursor:pointer;text-underline-offset:4px}
.la-link:hover{color:hsl(var(--primary));text-decoration:underline}
.la-err{min-height:18px;margin-top:10px;font-size:13px;color:hsl(var(--destructive));text-align:center}
.la-err.shake{animation:la-shake .4s}
.la-note{position:relative;margin:0 0 14px;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.45;background:hsl(var(--muted)/.7);color:hsl(var(--muted-foreground))}
.la-note b{color:hsl(var(--foreground));font-size:16px;letter-spacing:.18em}
.la-steps{display:flex;gap:6px;justify-content:center;margin-bottom:16px}
.la-steps i{width:22px;height:4px;border-radius:4px;background:hsl(var(--muted));transition:background .3s,width .3s}
.la-steps i.on{background:hsl(var(--primary));width:34px}
.la-step{animation:la-slide .4s cubic-bezier(.16,1,.3,1) both}
.la-list{position:relative;display:grid;gap:8px;margin:0 0 6px;padding:0;list-style:none;font-size:13.5px}
.la-list li{display:block;padding:9px 12px;border-radius:12px;background:hsl(var(--muted)/.55);line-height:1.4}
.la-list li b{display:block;font-weight:600}
.la-list li span{display:block;color:hsl(var(--muted-foreground));font-size:12.5px}
.la-check{width:64px;height:64px;margin:4px auto 12px;display:block}
.la-check circle{stroke:hsl(var(--primary));stroke-dasharray:190;stroke-dashoffset:190;animation:la-draw .7s ease forwards}
.la-check path{stroke:hsl(var(--primary));stroke-dasharray:50;stroke-dashoffset:50;animation:la-draw .45s .55s ease forwards}
.la-confetti{position:fixed;inset:0;width:100vw;height:100vh;z-index:220;pointer-events:none}
.la-toast{position:fixed;left:50%;bottom:24px;z-index:210;transform:translateX(-50%);padding:11px 16px;border-radius:14px;font-size:14px;background:hsl(var(--foreground));color:hsl(var(--background));box-shadow:0 18px 40px -12px rgba(0,0,0,.5);animation:la-toast 4.2s cubic-bezier(.16,1,.3,1) both;max-width:min(92vw,460px);text-align:center}
.ls-lock{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:600;vertical-align:2px;background:hsl(var(--primary)/.14);color:hsl(var(--primary))}
.la-rows .la-row{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:14px 0;border-bottom:1px solid hsl(var(--border)/.6)}
.la-rows .la-row .t{font-size:14px;font-weight:500}
.la-rows .la-row .d{font-size:13px;color:hsl(var(--muted-foreground));margin-top:2px}
.la-rows .la-mini{border:1px solid hsl(var(--border));background:transparent;color:inherit;font:inherit;font-size:13px;padding:6px 12px;border-radius:10px;cursor:pointer;white-space:nowrap}
.la-rows .la-mini:hover{background:hsl(var(--accent))}
.la-rows .la-mini.danger{color:hsl(var(--destructive));border-color:hsl(var(--destructive)/.4)}
@keyframes la-fade{from{opacity:0}}
@keyframes la-pop{from{opacity:0;transform:translateY(18px) scale(.96)}}
@keyframes la-slide{from{opacity:0;transform:translateX(16px)}}
@keyframes la-float{50%{transform:translateY(-4px)}}
@keyframes la-glow{to{transform:translateX(12%) scale(1.15)}}
@keyframes la-shake{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
@keyframes la-draw{to{stroke-dashoffset:0}}
@keyframes la-toast{0%{opacity:0;transform:translate(-50%,16px)}8%,88%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,8px)}}
@media (prefers-reduced-motion:reduce){.la-back,.la-card,.la-step,.la-ico,.la-card:before,.la-toast{animation:none!important}}
@media (max-width:640px){.la-rows .la-row{flex-direction:column;align-items:flex-start;gap:8px}.la-code input{width:40px;height:50px}}
`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const ICONS = {
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  };
  const CHECK = '<svg class="la-check" viewBox="0 0 64 64" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="32" r="29"/><path d="M20 33l8 8 16-17"/></svg>';

  function toast(text) {
    document.querySelectorAll(".la-toast").forEach((n) => n.remove());
    const t = document.createElement("div");
    t.className = "la-toast";
    t.setAttribute("role", "status");
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4300);
  }

  function modal(html, { onClose } = {}) {
    document.querySelectorAll(".la-back").forEach((n) => n.remove());
    const back = document.createElement("div");
    back.className = "la-back";
    back.innerHTML = `<div class="la-card" role="dialog" aria-modal="true"><button class="la-x" type="button" aria-label="Close">×</button><div class="la-body">${html}</div></div>`;
    const close = () => {
      back.remove();
      document.removeEventListener("keydown", onKey, true);
      onClose?.();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    back.addEventListener("mousedown", (e) => e.target === back && close());
    back.querySelector(".la-x").addEventListener("click", close);
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(back);
    return { back, body: back.querySelector(".la-body"), close };
  }
  const setErr = (root, msg) => {
    const e = root.querySelector(".la-err");
    if (!e) return;
    e.textContent = msg || "";
    e.classList.remove("shake");
    if (msg) void e.offsetWidth, e.classList.add("shake");
  };
  const busy = (btn, on, label) => {
    btn.disabled = on;
    if (label) btn.textContent = label;
  };

  // ------------------------------------------------------------ email
  async function sendEmail(params) {
    const c = CFG();
    const r = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service_id: c.serviceId, template_id: c.templateId, user_id: c.publicKey, template_params: { app_name: "Lyra", ...params } }),
    });
    if (!r.ok) throw new Error((await r.text().catch(() => "")) || `Email failed (${r.status})`);
    return true;
  }

  // ------------------------------------------------------------ forgot password
  function forgot(prefill) {
    const steps = (n) => `<div class="la-steps">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</div>`;
    const m = modal("");
    let email = (prefill || "").trim();
    let who = null;
    let code = "";

    function stepEmail() {
      m.body.innerHTML = `${steps(1)}<div class="la-step"><div class="la-ico">${ICONS.key}</div><div class="la-h">Forgot your password?</div>
<div class="la-p">Enter the email of your Lyra account and we'll send you a 6-digit code.</div>
<form><input class="la-in" type="email" required autocomplete="email" placeholder="Email" value="${esc(email)}" data-testid="input-forgot-email">
<button class="la-btn" type="submit" data-testid="button-forgot-send">Send code</button><div class="la-err"></div></form>
<button class="la-link" type="button" data-back>Back to sign in</button></div>`;
      const f = m.body.querySelector("form");
      const inp = f.querySelector("input");
      setTimeout(() => inp.focus(), 60);
      m.body.querySelector("[data-back]").onclick = m.close;
      f.onsubmit = async (e) => {
        e.preventDefault();
        email = inp.value.trim();
        const btn = f.querySelector("button");
        busy(btn, true, "Sending…");
        setErr(f, "");
        try {
          who = await A().requestReset(email);
          if (who.sent) {
            stepCode(null, false);
            return;
          }
          let shown = false;
          if (emailReady()) {
            try {
              await sendEmail({
                to_email: who.email,
                to_name: who.first_name || who.name,
                subject: `Your Lyra reset code: ${who.code}`,
                code: who.code,
                message: `We got a request to reset your Lyra password. Your code is ${who.code}\n\nIt expires in 15 minutes. If you didn't ask for this, you can safely ignore this email and your password stays the same.`,
              });
            } catch (err) {
              console.warn("Lyra email failed", err);
              shown = true;
            }
          } else shown = true;
          stepCode(shown ? who.code : null, emailReady() && shown);
        } catch (err) {
          setErr(f, err.message);
          busy(btn, false, "Send code");
        }
      };
    }

    function stepCode(showCode, failed) {
      const note = showCode
        ? `<div class="la-note">${failed ? "The email couldn't be sent right now." : "Email sending isn't set up on this site yet."} Your code is <b>${showCode}</b></div>`
        : "";
      const whoName = esc(who.first_name || who.name || "");
      m.body.innerHTML = `${steps(2)}<div class="la-step"><div class="la-ico">${ICONS.mail}</div><div class="la-h">${showCode ? "Here's your code" : "Check your email"}${whoName ? `, ${whoName}` : ""}</div>
<div class="la-p">${showCode ? "Enter the 6-digit code for" : "We sent a 6-digit code to"} <b>${esc(who.email)}</b>. It expires in 15 minutes.</div>${note}
<form><div class="la-code">${Array.from({ length: 6 }, (_, i) => `<input class="la-in" inputmode="numeric" maxlength="1" autocomplete="${i ? "off" : "one-time-code"}" aria-label="Digit ${i + 1}" data-testid="input-code-${i}">`).join("")}</div>
<button class="la-btn" type="submit" data-testid="button-code-verify">Verify code</button><div class="la-err"></div></form>
<button class="la-link" type="button" data-resend>Send a new code</button></div>`;
      const f = m.body.querySelector("form");
      const boxes = [...f.querySelectorAll(".la-code input")];
      const read = () => boxes.map((b) => b.value).join("");
      boxes.forEach((b, i) => {
        b.addEventListener("input", () => {
          b.value = b.value.replace(/\D/g, "").slice(-1);
          b.classList.toggle("on", !!b.value);
          if (b.value && boxes[i + 1]) boxes[i + 1].focus();
          if (read().length === 6) f.requestSubmit();
        });
        b.addEventListener("keydown", (e) => {
          if (e.key === "Backspace" && !b.value && boxes[i - 1]) boxes[i - 1].focus();
        });
        b.addEventListener("paste", (e) => {
          const d = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
          if (!d) return;
          e.preventDefault();
          d.split("").forEach((c, j) => boxes[j] && ((boxes[j].value = c), boxes[j].classList.add("on")));
          (boxes[d.length] || boxes[5]).focus();
          if (d.length === 6) f.requestSubmit();
        });
      });
      setTimeout(() => boxes[0].focus(), 60);
      m.body.querySelector("[data-resend]").onclick = stepEmail;
      f.onsubmit = async (e) => {
        e.preventDefault();
        code = read();
        if (code.length < 6) return setErr(f, "Enter all 6 digits.");
        const btn = f.querySelector("button");
        busy(btn, true, "Checking…");
        try {
          await A().checkReset(email, code);
          stepPassword();
        } catch (err) {
          setErr(f, err.message);
          busy(btn, false, "Verify code");
          boxes.forEach((b) => ((b.value = ""), b.classList.remove("on")));
          boxes[0].focus();
        }
      };
    }

    function stepPassword() {
      m.body.innerHTML = `${steps(3)}<div class="la-step"><div class="la-ico">${ICONS.lock}</div><div class="la-h">Choose a new password</div>
<div class="la-p">Almost there, ${esc(who.first_name || who.name)}. Use at least 8 characters.</div>
<form><input class="la-in" type="password" required minlength="8" autocomplete="new-password" placeholder="New password" data-testid="input-new-password">
<input class="la-in" style="margin-top:10px" type="password" required minlength="8" autocomplete="new-password" placeholder="Repeat new password" data-testid="input-new-password2">
<button class="la-btn" type="submit" data-testid="button-reset-save">Save and sign in</button><div class="la-err"></div></form></div>`;
      const f = m.body.querySelector("form");
      const [p1, p2] = f.querySelectorAll("input");
      setTimeout(() => p1.focus(), 60);
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (p1.value !== p2.value) return setErr(f, "The two passwords don't match.");
        const btn = f.querySelector("button");
        busy(btn, true, "Saving…");
        try {
          await A().resetPassword(email, code, p1.value);
          try {
            localStorage.removeItem("lyra.guest");
          } catch {}
          m.body.innerHTML = `<div class="la-step" style="text-align:center">${CHECK}<div class="la-h">You're all set, ${esc(who.first_name || who.name)}</div><div class="la-p">Your password was changed. Taking you to your chats…</div></div>`;
          setTimeout(() => location.reload(), 1300);
        } catch (err) {
          setErr(f, err.message);
          busy(btn, false, "Save and sign in");
        }
      };
    }
    stepEmail();
  }
  addEventListener("lyra:forgot", (e) => forgot(e.detail?.email));

  // ------------------------------------------------------------ confetti
  function confetti(n = 120) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = document.createElement("canvas");
    c.className = "la-confetti";
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    document.body.appendChild(c);
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    const hue = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--primary")) || 260;
    const ps = Array.from({ length: n }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 120,
      y: innerHeight * 0.42,
      vx: (Math.random() - 0.5) * 13,
      vy: -Math.random() * 13 - 4,
      r: Math.random() * 6 + 3,
      a: Math.random() * 6.28,
      va: (Math.random() - 0.5) * 0.3,
      h: hue + (Math.random() - 0.5) * 140,
    }));
    const t0 = performance.now();
    (function frame(t) {
      const k = (t - t0) / 2200;
      g.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of ps) {
        p.vy += 0.32;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.a += p.va;
        g.save();
        g.globalAlpha = Math.max(0, 1 - k);
        g.translate(p.x, p.y);
        g.rotate(p.a);
        g.fillStyle = `hsl(${p.h} 85% 62%)`;
        g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
        g.restore();
      }
      if (k < 1) requestAnimationFrame(frame);
      else c.remove();
    })(t0);
  }

  // Shared 6-digit code boxes. Calls onDone(code) when all 6 are filled.
  function codeBoxes(f, onDone) {
    const boxes = [...f.querySelectorAll(".la-code input")];
    const read = () => boxes.map((b) => b.value).join("");
    boxes.forEach((b, i) => {
      b.addEventListener("input", () => {
        b.value = b.value.replace(/\D/g, "").slice(-1);
        b.classList.toggle("on", !!b.value);
        if (b.value && boxes[i + 1]) boxes[i + 1].focus();
        if (read().length === 6) onDone();
      });
      b.addEventListener("keydown", (e) => {
        if (e.key === "Backspace" && !b.value && boxes[i - 1]) boxes[i - 1].focus();
      });
      b.addEventListener("paste", (e) => {
        const d = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
        if (!d) return;
        e.preventDefault();
        d.split("").forEach((c, j) => boxes[j] && ((boxes[j].value = c), boxes[j].classList.add("on")));
        (boxes[d.length] || boxes[5]).focus();
        if (d.length === 6) onDone();
      });
    });
    setTimeout(() => boxes[0].focus(), 60);
    return {
      read,
      clear() {
        boxes.forEach((b) => ((b.value = ""), b.classList.remove("on")));
        boxes[0].focus();
      },
    };
  }
  const CODE_HTML = (id) =>
    `<div class="la-code">${Array.from({ length: 6 }, (_, i) => `<input class="la-in" inputmode="numeric" maxlength="1" autocomplete="${i ? "off" : "one-time-code"}" aria-label="Digit ${i + 1}" data-testid="input-${id}-${i}">`).join("")}</div>`;

  // ------------------------------------------------------------ confirm email on sign-up
  async function mailVerify(who) {
    if (who && who.sent) return true; // the private service already mailed it
    if (!who.code || !emailReady()) return false;
    try {
      await sendEmail({
        to_email: who.email,
        to_name: who.first_name || who.name,
        subject: `Your Lyra confirmation code: ${who.code}`,
        code: who.code,
        message: `Welcome to Lyra. To finish creating your account, enter this code: ${who.code}\n\nIt expires in 15 minutes. If you didn't sign up for Lyra, you can ignore this email.`,
      });
      return true;
    } catch (err) {
      console.warn("Lyra email failed", err);
      return false;
    }
  }
  let verifyOpen = false;
  async function verify(who) {
    if (verifyOpen) return;
    verifyOpen = true;
    const m = modal("", { onClose: () => (verifyOpen = false) });
    const first = esc(who.first_name || who.name);
    m.body.innerHTML = `<div class="la-step" style="text-align:center"><div class="la-ico">${ICONS.mail}</div><div class="la-h">Sending your code…</div></div>`;
    let sent = await mailVerify(who);
    const render = () => {
      const show = !sent && who.code;
      const note = show
        ? `<div class="la-note">${emailReady() ? "The email couldn't be sent right now." : "Email sending isn't set up on this site yet, so here is your code:"} <b>${who.code}</b></div>`
        : "";
      m.body.innerHTML = `<div class="la-steps"><i class="on"></i><i class="on"></i><i></i></div><div class="la-step"><div class="la-ico">${ICONS.mail}</div><div class="la-h">Confirm it's you${first ? `, ${first}` : ""}</div>
<div class="la-p">${sent ? "We sent a 6-digit code to" : "Enter the 6-digit code for"} <b>${esc(who.email)}</b>. It expires in 15 minutes.</div>${note}
<form>${CODE_HTML("verify")}<button class="la-btn" type="submit" data-testid="button-verify">Confirm email</button><div class="la-err"></div></form>
<button class="la-link" type="button" data-resend data-testid="button-verify-resend">Send a new code</button></div>`;
      const f = m.body.querySelector("form");
      const cb = codeBoxes(f, () => f.requestSubmit());
      m.body.querySelector("[data-resend]").onclick = async () => {
        try {
          who = { ...who, ...(await A().resendVerify(who.email)) };
          sent = await mailVerify(who);
          render();
          toast(sent ? `New code sent to ${who.email}` : "Here's a new code.");
        } catch (err) {
          setErr(f, err.message);
        }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const code = cb.read();
        if (code.length < 6) return setErr(f, "Enter all 6 digits.");
        const btn = f.querySelector("button");
        busy(btn, true, "Checking…");
        try {
          await A().verifyEmail(who.email, code);
          try {
            localStorage.removeItem("lyra.guest");
          } catch {}
          m.body.innerHTML = `<div class="la-step" style="text-align:center">${CHECK}<div class="la-h">Welcome to Lyra, ${first}</div><div class="la-p">Your email is confirmed and your account is ready.</div></div>`;
          confetti();
          setTimeout(() => location.reload(), 1800);
        } catch (err) {
          setErr(f, err.message);
          busy(btn, false, "Confirm email");
          cb.clear();
        }
      };
    };
    render();
  }
  addEventListener("lyra:verify", (e) => setTimeout(() => verify(e.detail), 50));

  // A free model that hit its limit, or a premium model out of Pollen, answers with Lyra's free AI instead.
  addEventListener("lyra:fallback", (e) => toast(`That model ${e.detail?.why || "didn't answer"}, so Lyra's free AI answered instead.`));

  // ------------------------------------------------------------ Pollinations unlock
  function unlock(modelLabel) {
    const l = L();
    if (!l) return;
    const m = modal(`<div class="la-step"><div class="la-ico">${ICONS.spark}</div><div class="la-h">Unlock ${esc(modelLabel || "more models")}</div>
<div class="la-p">Claude, Gemini, Grok and GPT-5.4 are premium models. Every provider charges for them, so they run on your own Pollinations account and Pollen.</div>
<ul class="la-list"><li><b>GPT-5.4 and Grok 4.3</b><span>Can use the free Quest Pollen Pollinations gives new accounts.</span></li><li><b>Claude and Gemini</b><span>Paid-only, so they need purchased Pollen.</span></li><li><b>Lyra, GPT-6 Luna, GPT-OSS, Mistral Nemo, Codestral</b><span>Always free, no sign-in.</span></li></ul>
<button class="la-btn" type="button" data-go data-testid="button-pollinations-connect">Sign in with Pollinations</button>
<button class="la-btn ghost" type="button" data-later>Keep using the free models</button></div>`);
    m.body.querySelector("[data-go]").onclick = () => {
      sessionStorage.setItem("lyra.unlockFor", modelLabel || "");
      l.connectPollinations(true);
    };
    m.body.querySelector("[data-later]").onclick = m.close;
  }
  addEventListener("lyra:need-pollinations", (e) => {
    if (!document.querySelector(".la-back")) unlock(e.detail?.model);
  });
  document.addEventListener(
    "click",
    (e) => {
      const item = e.target.closest && e.target.closest("[data-testid^=menu-model-][data-locked]");
      if (!item) return;
      const label = item.querySelector(".font-medium")?.firstChild?.textContent || "";
      setTimeout(() => unlock(label), 120);
    },
    true,
  );
  // After returning from Pollinations, refresh once so the model list shows as unlocked.
  addEventListener("lyra:ai", () => {
    const n = L()?.oauthNotice;
    if (!n || n.pending) return;
    if (n.ok && L().pollinationsConnected && !sessionStorage.getItem("lyra.unlockDone")) {
      sessionStorage.setItem("lyra.unlockDone", "1");
      sessionStorage.setItem("lyra.toast", "Pollinations connected. Your new models are unlocked.");
      location.reload();
    } else if (!n.ok) toast(n.text);
  });

  // ------------------------------------------------------------ welcome email
  addEventListener("lyra:registered", (e) => {
    const u = e.detail;
    if (!u) return;
    sessionStorage.setItem("lyra.toast", `Welcome to Lyra, ${(u.name || "").split(" ")[0]}.`);
    setTimeout(() => {
      const t = sessionStorage.getItem("lyra.toast");
      if (t) sessionStorage.removeItem("lyra.toast"), toast(t);
    }, 700);
    if (emailReady())
      sendEmail({
        to_email: u.email,
        to_name: (u.name || "").split(" ")[0],
        subject: "Welcome to Lyra",
        code: "",
        message: "Your Lyra account is ready. Your chats, projects and memories are saved in this browser, and Lyra will call you by name.\n\nIf you ever forget your password, use \"Forgot password?\" on the sign-in screen and we'll email you a code.",
      }).catch(() => {});
  });

  // ------------------------------------------------------------ settings › account
  function changePassword() {
    const m = modal(`<div class="la-step"><div class="la-ico">${ICONS.lock}</div><div class="la-h">Change password</div><div class="la-p">Use at least 8 characters.</div>
<form><input class="la-in" type="password" required autocomplete="current-password" placeholder="Current password">
<input class="la-in" style="margin-top:10px" type="password" required minlength="8" autocomplete="new-password" placeholder="New password">
<button class="la-btn" type="submit">Change password</button><div class="la-err"></div></form>
<button class="la-link" type="button" data-forgot>I forgot my current password</button></div>`);
    const f = m.body.querySelector("form");
    const [o, n] = f.querySelectorAll("input");
    setTimeout(() => o.focus(), 60);
    m.body.querySelector("[data-forgot]").onclick = () => (m.close(), forgot(A().current()?.email));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector("button");
      busy(btn, true, "Saving…");
      try {
        await A().changePassword(o.value, n.value);
        m.close();
        toast("Password changed.");
      } catch (err) {
        setErr(f, err.message);
        busy(btn, false, "Change password");
      }
    };
  }
  function deleteAccount() {
    const u = A().current();
    const m = modal(`<div class="la-step"><div class="la-ico" style="color:hsl(var(--destructive));background:hsl(var(--destructive)/.12)">${ICONS.lock}</div><div class="la-h">Delete your account?</div>
<div class="la-p">This removes ${esc(u?.first_name || u?.name || "your")} account and all its chats from this browser. It can't be undone.</div>
<form><input class="la-in" type="password" required autocomplete="current-password" placeholder="Password to confirm">
<button class="la-btn" type="submit" style="background:hsl(var(--destructive));color:hsl(var(--destructive-foreground))">Delete account</button><div class="la-err"></div></form></div>`);
    const f = m.body.querySelector("form");
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await A().deleteAccount(f.querySelector("input").value);
        location.hash = "/";
        location.reload();
      } catch (err) {
        setErr(f, err.message);
      }
    };
  }
  function enhanceAccount() {
    const out = document.querySelector("[data-testid=button-logout]");
    const dlg = document.querySelector("[data-testid=dialog-settings]");
    if (!dlg) return;
    const old = dlg.querySelector(".la-rows");
    if (!out || !A()?.current()) return old && old.remove();
    const l = L();
    const prem = localStorage.getItem("lyra.showPremium") === "true";
    const sig = `${l.pollinationsConnected}|${l.pollinationsAccount}|${prem}`;
    if (old && old.dataset.sig === sig) return;
    old?.remove();
    let row = out;
    while (row.parentElement && !row.parentElement.contains(row.parentElement.querySelector("[data-testid=input-profile-name]")) ) row = row.parentElement;
    const anchor = out.closest("div.flex") && out.parentElement?.closest("div") ? out.parentElement : row;
    const rowEl = (anchor.closest(".border-b") || anchor.parentElement?.parentElement || anchor);
    const box = document.createElement("div");
    box.className = "la-rows";
    box.dataset.sig = sig;
    const r = (t, d, b) => `<div class="la-row"><div><div class="t">${t}</div><div class="d">${d}</div></div><div>${b}</div></div>`;
    box.innerHTML =
      r("Password", "Change the password you use to sign in.", '<button class="la-mini" data-a="pw" type="button">Change password</button>') +
      r(
        "Premium models",
        l.pollinationsConnected
          ? `Connected to Pollinations${l.pollinationsAccount ? ` as ${esc(l.pollinationsAccount)}` : ""}. Claude, Gemini, Grok and GPT-5.4 use your Pollen. If it runs out, Lyra's free AI answers instead.`
          : "Claude, Gemini, Grok and GPT-5.4 cost money on every provider, so they're hidden. Show them to use them with your own Pollinations Pollen. All other models stay free with no sign-in.",
        l.pollinationsConnected
          ? '<button class="la-mini" data-a="pdis" type="button">Disconnect</button>'
          : `<button class="la-mini" data-a="ptog" type="button" data-testid="button-premium-toggle">${prem ? "Hide from menu" : "Show in menu"}</button>${prem ? ' <button class="la-mini" data-a="pcon" type="button">Sign in</button>' : ""}`,
      ) +
      r("Delete account", "Remove this account and its chats from this browser.", '<button class="la-mini danger" data-a="del" type="button">Delete</button>');
    box.addEventListener("click", (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (a === "pw") changePassword();
      if (a === "pcon") unlock("");
      if (a === "ptog") {
        localStorage.setItem("lyra.showPremium", prem ? "false" : "true");
        sessionStorage.setItem("lyra.toast", prem ? "Premium models hidden. Every model in the menu is free." : "Premium models added to the menu.");
        location.reload();
      }
      if (a === "pdis") {
        l.disconnectPollinations();
        sessionStorage.removeItem("lyra.unlockDone");
        sessionStorage.setItem("lyra.toast", "Pollinations disconnected.");
        location.reload();
      }
      if (a === "del") deleteAccount();
    });
    rowEl.after(box);
  }

  function start() {
    const t = sessionStorage.getItem("lyra.toast");
    if (t) sessionStorage.removeItem("lyra.toast"), setTimeout(() => toast(t), 900);
    let q = false;
    new MutationObserver(() => {
      if (q) return;
      q = true;
      requestAnimationFrame(() => {
        q = false;
        enhanceAccount();
      });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start();
  else addEventListener("DOMContentLoaded", start);

  window.__LYRA_ACCOUNT__ = { forgot, verify, unlock, toast, confetti, sendEmail, emailReady };
})();
