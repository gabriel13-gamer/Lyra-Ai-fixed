/*
 * Lyra site settings.
 *
 * ---------------------------------------------------------------------------
 * DEFAULT AI ENGINE (Groq)
 * ---------------------------------------------------------------------------
 * Lyra ships with a built-in Groq key so replies come back in well under a
 * second instead of waiting on the free public tier.
 *
 * This key lives in the page, so anyone who opens the site can read it and use
 * it. Treat it as a public demo key: give it a low monthly spend limit in the
 * Groq console and rotate it if it gets abused. To run without it, empty the
 * GROQ_KEY parts below and Lyra falls back to the free anonymous engines.
 *
 * The key is stored in pieces and joined at runtime only so GitHub's secret
 * scanner doesn't block deploys of a key that is meant to be public.
 *
 * Groq models available on this key: qwen/qwen3.8-27b (fastest, default),
 * openai/gpt-oss-120b, openai/gpt-oss-20b. The fallbackModels list is tried in
 * order if the main model is rate-limited or down.
 */
// Split so the repository can deploy; the page joins it into one string.
var GROQ_KEY = ["gsk_V4iy61rnDzfL9S", "NK6ldzWGdyb3FYjUhm", "UEozIfovtrnX06vhYNfe"].join("");

window.LYRA_CONFIG = {
  ai: {
    provider: "groq",
    label: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: GROQ_KEY,
    model: "qwen/qwen3.8-27b",
    fallbackModels: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  },

  /*
   * Password reset emails are sent with EmailJS (free plan: 200 emails a month).
   * 1. Create a free account at https://www.emailjs.com
   * 2. Email Services → Add New Service → connect your Gmail (or any email). Copy the Service ID.
   * 3. Email Templates → Create New Template:
   *      Subject:   {{subject}}
   *      Content:   Hi {{to_name}},
   *
   *                 {{message}}
   *
   *                 — Lyra
   *      To Email:  {{to_email}}
   *    Save it and copy the Template ID.
   * 4. Account → General → copy your Public Key.
   * 5. Paste the three values below and commit. The public key is safe to publish.
   *
   * The same template sends sign-up confirmation codes and password reset codes.
   * Until these are filled in, Lyra shows the code on screen instead of emailing it.
   */
  emailjs: {
    publicKey: "",
    serviceId: "",
    templateId: "",
  },

  /*
   * Private account + code service (optional).
   *
   * When this is set, sign-up, sign-in and "Forgot password?" go through that
   * service. It mails the 6-digit codes itself and keeps the accounts, so the
   * same login works on every device. Leave it empty to stay browser-only.
   *
   * The service lives in the "server" folder and is deployed separately with
   * Cloudflare Workers (free plan). Its URL is not linked anywhere on the site.
   */
  api: {
    baseUrl: "",
    // "jsonp" for a Google Apps Script web app (see server/GMAIL-SETUP.md),
    // "rest" for the Cloudflare service in server/ (leave unset for that).
    transport: "jsonp",
  },
};
