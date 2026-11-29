# Turn on email codes for lyraainoreply@gmail.com

Five minutes, no other accounts, no hosting bill. Google sends the mail and keeps
the codes; the site only asks it to.

## 1. Create the script

1. Sign in to Google as **lyraainoreply@gmail.com**.
2. Open [script.google.com](https://script.google.com) → **New project**.
3. Delete whatever is in the editor, then paste the whole of `apps-script.gs`
   from this folder.
4. Rename the project to `Lyra codes` (top left) and save.

## 2. Deploy it

1. **Deploy** → **New deployment** → gear icon → **Web app**.
2. Description: `Lyra codes`.
3. **Execute as: Me**.
4. **Who has access: Anyone** (this is what lets the public site ask for a code;
   nothing inside is readable, it only accepts the actions listed below).
5. **Deploy**, then **Authorize access** → choose the account → Google shows
   "Google hasn't verified this app" → **Advanced** → **Go to Lyra codes (unsafe)**
   → **Allow**. That warning is normal for your own script.
6. Copy the **Web app URL**. It ends in `/exec`.

## 3. Point Lyra at it

In `lyra-config.js`:

```js
api: {
  baseUrl: "https://script.google.com/macros/s/AKfy.../exec",
  transport: "jsonp",
},
```

Then bump `?v=` in `index.html` and `version.json` and push. Done: sign-up codes
and password resets arrive from lyraainoreply@gmail.com, nothing appears on screen,
and the same account works on any device.

## Checking it works

Open the URL in a browser with `?action=ping` on the end — it should answer
`{"ok":true,"service":"lyra-codes"}`.

## Good to know

- A free @gmail.com account sends up to ~100 emails a day (Google Workspace: ~1,500);
  the script also allows 6 codes an hour per address, 40 an hour overall, and
  30 seconds between codes for the same address.
- Codes live in the script's own storage: 15 minutes, 5 tries, one use.
- Passwords are never sent to Google — the browser sends only a PBKDF2 hash.
- If you change the code later, **Deploy → Manage deployments → Edit → Deploy**
  (a "New deployment" gives a different URL).
- Deleting the deployment turns the feature off; the site falls back to showing the
  code on screen.
