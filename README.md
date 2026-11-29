# Lyra AI

Lyra is an AI assistant that chats, searches the web, reads your files, writes code, generates images and remembers what matters.

Live: https://gabriel13-gamer.github.io/Lyra-Ai-fixed/

## Layout

```
index.html              app entry
lyra-local.js           local mode (runs Lyra in the browser when no server is reachable)
local-mode-panel.js     "Connect AI" / Local mode settings panel
parallel-mind.js        Parallel Mind (multi-perspective answers)
assets/                 built app bundles, CSS and KaTeX fonts
```

## Local mode

GitHub Pages can't run Lyra's backend, so when `/api/bootstrap` isn't reachable Lyra switches to local mode automatically:

- Chats, projects, project files, memories, settings and search are stored in this browser (IndexedDB).
- Answers come from an AI provider you connect with the **Connect AI** chip:
  - **Connect with Pollinations**: one-click sign-in (OAuth + PKCE, no server needed). Gives chat and image generation.
  - **Your own key**: OpenRouter, Groq, Google Gemini, OpenAI, Ollama on your computer, or any OpenAI-compatible endpoint.
- Keys are kept for the current tab only unless you tick "Remember on this device", and are only sent to the provider you picked.
- Web search (Wikipedia), file reading (text, code, PDF, DOCX, images), memories, exports (Markdown, text, JSON) and Parallel Mind all work locally.
- Back up, restore or erase your local data from the same panel.

### Using a real server

Enter its URL under **Lyra server** in the panel (saved as `lyra.apiBase`), or set `window.__API_BASE__` in `index.html`. To force a mode: `localStorage.setItem("lyra.mode", '"local"')` or `'"server"'`.
