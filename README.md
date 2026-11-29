# Lyra AI

Lyra is an AI chat app that runs entirely in your browser. Open it and start chatting, with no account, key or setup needed.

Live site: https://gabriel13-gamer.github.io/Lyra-Ai-fixed/

## Features

- Accounts: register, sign in, and reset a forgotten password with a 6-digit code sent to your email. Lyra greets you by name. Each account has its own chats. Passwords are stored only as salted PBKDF2 hashes.
- Built-in Groq engine: replies usually arrive in under a second, so there is nothing to configure.
- Free models with no sign-in: Lyra Smart, Fast, Reason, Creative, Code, Tutor and GPT-6 Luna.
- More models through a Pollinations sign-in (uses your own Pollen): Claude Opus 5.5, Claude Sonnet 5.5, Claude Haiku 4.5, GPT-5.4, Gemini 3.1 Pro, Gemini 3 Flash and Grok 4.3.
- Image generation inside the chat, on the fast free model, with short retries instead of long waits when the service is busy.
- Lyra Studio (Settings > Appearance): animated backgrounds (aurora, starfield, grid, glow, plain), a custom accent hue, chat bubble styles, glass effect, wide layout, animation levels (Calm, Lively, Extra), sound effects and a "Surprise me" button.
- More accent colors, plus an animated aurora accent.
- Backup and restore of all chats in Settings > Data controls.
- Everything is saved locally in your browser.

## Password reset emails

Reset codes are emailed through EmailJS (free plan). Open `lyra-config.js` and follow the steps at the top to add your EmailJS public key, service ID and template ID. Until then, the reset code is shown on screen.

## Notes

Accounts and chats are stored in the browser on each device; there is no server.

Lyra ships with a Groq key in `lyra-config.js`, which is what makes replies feel instant. Because the key is in the page it is public: anyone can read it, so give it a low spend limit in the Groq console and rotate it if it gets abused. Empty the `apiKey` in `lyra-config.js` to fall back to the free anonymous engines, which handle about one reply every 45 seconds per visitor and only answer on the published site, not from localhost.

Images come from the anonymous free studio on its fast `turbo` model. That tier allows roughly one image per visitor every few seconds and, like the free chat tier, only answers on the published site.

## Run locally

Serve the folder with any static server, for example `python3 -m http.server`.
