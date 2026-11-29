# Lyra Parallel Mind — backend contract

Parallel Mind sends one request through Lyra's normal API client, so it uses the same API base (`window.__API_BASE__`) and the same `Authorization: Bearer <token>` header as the rest of the app.

`POST /api/parallel-mind` (JSON)

```json
{
  "prompt": "user's prompt",
  "perspectives": ["Inventor", "Analyst", "Builder", "Critic", "Synthesizer"]
}
```

Expected successful response:

```json
{
  "result": "Markdown synthesis…",
  "drafts": [{ "perspective": "Inventor", "text": "…" }],
  "critique": "Markdown critique…"
}
```

Only `result` is required. When `drafts` and `critique` are present, the panel shows them in collapsible sections under the final answer. Errors should return a non-2xx status with `{ "detail": "message" }` or `{ "error": "message" }`.

## Suggested backend workflow

1. Validate the prompt and the authenticated user's quotas.
2. Generate independent drafts from Inventor, Analyst and Builder (in parallel if possible).
3. Have Critic evaluate the drafts and name assumptions, weaknesses and disagreements.
4. Have Synthesizer write the final answer from the drafts and critique, keeping uncertainty and unresolved disagreements visible.
5. Return `{ "result", "drafts", "critique" }`.

In local mode (no server), `lyra-local.js` implements this endpoint in the browser with the connected AI provider.
