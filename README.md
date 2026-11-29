# Lyra AI

Lyra is an AI chat app that runs entirely in your browser. Open it and start chatting, with no account, key or setup needed.

Live site: https://gabriel13-gamer.github.io/Lyra-Ai-fixed/

## Features

- Accounts: register, sign in, and reset a forgotten password with a 6-digit code sent to your email. Lyra greets you by name. Each account has its own chats. Passwords are stored only as salted PBKDF2 hashes.
- Lyra Free: a built-in free AI, so there is nothing to configure.
- Free models with no sign-in: Lyra Smart, Fast, Reason, Creative, Code, Tutor and GPT-6 Luna.
- More models through a Pollinations sign-in (uses your own Pollen): Claude Opus 5.5, Claude Sonnet 5.5, Claude Haiku 4.5, GPT-5.4, Gemini 3.1 Pro, Gemini 3 Flash and Grok 4.3.
- Image generation inside the chat, with automatic retries when the image service is busy.
- Lyra Studio (Settings > Appearance): animated backgrounds (aurora, starfield, grid, glow, plain), a custom accent hue, chat bubble styles, glass effect, wide layout, animation levels (Calm, Lively, Extra), sound effects and a "Surprise me" button.
- More accent colors, plus an animated aurora accent.
- Backup and restore of all chats in Settings > Data controls.
- Everything is saved locally in your browser.

## Password reset emails

Reset codes are emailed through EmailJS (free plan). Open `lyra-config.js` and follow the steps at the top to add your EmailJS public key, service ID and template ID. Until then, the reset code is shown on screen.

## Notes

Accounts and chats are stored in the browser on each device; there is no server.

The free AI uses the anonymous Pollinations tier. It handles about one reply every 45 seconds per visitor, so replies can take up to a minute when it is busy. It only answers on the published site, not from localhost.

## Run locally

Serve the folder with any static server, for example `python3 -m http.server`.
