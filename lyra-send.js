/* Lyra · reliable send
 * ---------------------------------------------------------------------------
 * On a phone the first tap on Send sometimes does nothing: the button is still
 * settling, the tap lands between states, and the message stays in the box.
 * Typing it again "fixes" it, which is no way to live.
 *
 * This watches a send attempt. If the composer still holds exactly the same
 * text a moment later, it presses Send once more on your behalf. It never
 * retries text you have started editing, and never sends twice when the app
 * actually took it.
 */
(() => {
  "use strict";
  if (window.__LYRA_SEND__) return;

  const ATTR = "data-lyra-toast";
  const style = document.createElement("style");
  style.textContent = `
    .ly-toast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
      z-index:9998;max-width:min(92vw,440px);padding:11px 16px;border-radius:14px;font-size:13.5px;line-height:1.4;
      background:hsl(var(--foreground,#f5f5f5));color:hsl(var(--background,#111));box-shadow:0 16px 40px -14px rgba(0,0,0,.55);
      animation:lyIn .2s ease both;text-align:center}
    .ly-toast.out{animation:lyOut .2s ease both}
    @keyframes lyIn{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}
    @keyframes lyOut{to{opacity:0;transform:translate(-50%,8px)}}
  `;
  document.head.appendChild(style);

  let toastEl = null;
  let toastTimer = 0;
  function toast(text, ms = 3200) {
    clearTimeout(toastTimer);
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "ly-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute(ATTR, "");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.remove("out");
    toastTimer = setTimeout(() => {
      toastEl?.classList.add("out");
      setTimeout(() => (toastEl?.remove(), (toastEl = null)), 220);
    }, ms);
  }

  const composer = () =>
    document.querySelector("textarea") ||
    document.querySelector('[contenteditable="true"]') ||
    document.querySelector('[data-testid="input-message"]');

  const valueOf = (el) => {
    if (!el) return "";
    return el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.textContent || "";
  };

  const sendBtn = () =>
    document.querySelector('[data-testid="button-send"]') ||
    [...document.querySelectorAll("button")].find((b) => /send/i.test(b.getAttribute("aria-label") || ""));

  const isEmptyOrTaken = () => {
    const el = composer();
    const v = valueOf(el).trim();
    const b = sendBtn();
    // A visible Stop button means a reply is running: the send did land.
    if (document.querySelector('[data-testid="button-stop"]')) return true;
    return !v || (b && b.disabled);
  };

  function press() {
    const b = sendBtn();
    if (b && !b.disabled) return b.click(), true;
    const el = composer();
    if (!el) return false;
    el.focus();
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
    return true;
  }

  let attempt = null; // { text, tries }

  function watch(text) {
    const snapshot = String(text || "").trim();
    if (!snapshot) return;
    attempt = { text: snapshot, tries: 0 };
    // Give the app a beat to move the text out of the box, then check. Slow
    // phones take longer to re-render, so this errs on the side of patience.
    setTimeout(() => check(), 1500);
  }

  function check() {
    if (!attempt) return;
    if (isEmptyOrTaken()) return void (attempt = null);
    const el = composer();
    // The user kept typing or changed their mind: leave it alone.
    if (String(valueOf(el).trim()) !== attempt.text) return void (attempt = null);
    if (attempt.tries >= 2) {
      attempt = null;
      toast(navigator.onLine === false ? "You look offline — the message is still in the box." : "That tap didn't go through. Press Send once more.");
      return;
    }
    attempt.tries += 1;
    press();
    setTimeout(() => check(), 1600);
  }

  // Capture phase, so it runs even when the app stops propagation.
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Enter" || e.shiftKey || e.altKey) return;
      const el = e.target;
      if (!el || (el.tagName !== "TEXTAREA" && !el.isContentEditable)) return;
      if (el.getAttribute("data-testid") !== "input-message" && el.tagName === "TEXTAREA" && !/lyra|message|ask/i.test(el.getAttribute("placeholder") || ""))
        return;
      watch(valueOf(el));
    },
    true,
  );

  document.addEventListener(
    "click",
    (e) => {
      const b = e.target && e.target.closest && e.target.closest("button");
      if (!b) return;
      const isSend =
        b.getAttribute("data-testid") === "button-send" || /send/i.test(b.getAttribute("aria-label") || "");
      if (!isSend) return;
      watch(valueOf(composer()));
    },
    true,
  );

  addEventListener("offline", () => toast("You're offline. Your message will stay in the box."));
  addEventListener("online", () => toast("Back online."));

  window.__LYRA_SEND__ = { toast };
})();
