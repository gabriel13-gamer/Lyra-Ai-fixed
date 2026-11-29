# Lyra code service

A small private service that Lyra talks to for accounts and 6-digit codes. It is
not linked anywhere on the site and visitors never see it: the page just calls it
when someone signs up, signs in or asks for a password reset.

What it does:

- makes a random 6-digit code for sign-up confirmation and password resets
- emails that code from your own address (15 minute life, 5 tries, one use)
- keeps the accounts, so the same login works on every device
- rate limits: 30 seconds between codes per address, 20 codes per hour per IP
- replies the same way whether or not an address exists, so nobody can probe for accounts
- never receives a password — the browser sends only a salted PBKDF2 hash

Runs on Cloudflare Workers with D1, free plan.

## 1. Create the mailbox that sends the codes

Use any address you control (a new Gmail is fine).

Sign up at [brevo.com](https://www.brevo.com) — free plan, 300 emails a day — and
verify that address as a sender (Transactional → Settings → Senders). Then copy an
API key from SMTP & API → API Keys.

Resend works too: set `RESEND_API_KEY` instead of `BREVO_API_KEY`. Its free plan is
3,000 emails a month but sending to arbitrary recipients needs a verified domain.

## 2. Deploy

```bash
cd server
npm install -g wrangler          # once
wrangler login

wrangler d1 create lyra-auth     # copy the database_id it prints into wrangler.toml
wrangler d1 execute lyra-auth --remote --file=./schema.sql

wrangler secret put BREVO_API_KEY
wrangler secret put TOKEN_PEPPER  # any long random string

# edit wrangler.toml: MAIL_FROM_EMAIL, ALLOWED_ORIGINS
wrangler deploy
```

The deploy prints a URL like `https://lyra-auth.your-name.workers.dev`. Put it in
`lyra-config.js`:

```js
api: { baseUrl: "https://lyra-auth.your-name.workers.dev" },
```

Bump `?v=` in `index.html` and `version.json`, then push. That is the whole switch —
with `baseUrl` empty the site stays browser-only.

## 3. Check it

```bash
curl https://lyra-auth.your-name.workers.dev/api/health
```

Then sign up on the site. The code should arrive in the inbox and the "code on
screen" note should be gone.

## Local development

```bash
wrangler d1 execute lyra-auth --local --file=./schema.sql
wrangler dev --local --port 8787 --var DEV_MODE:1 --var ALLOWED_ORIGINS:http://localhost:8123
```

With `DEV_MODE=1` nothing is emailed; the code is printed in the terminal instead.
Point `api.baseUrl` at `http://127.0.0.1:8787` while testing, and back to the
deployed URL before publishing.

## API

| Route | Body | Notes |
| --- | --- | --- |
| `POST /api/salt` | `email` | salt for the browser's hash (fake one for unknown addresses) |
| `POST /api/register` | `name, email, salt, hash` | creates a pending account, emails a code |
| `POST /api/verify` | `email, code` | confirms the account, returns a token |
| `POST /api/resend` | `email` | new confirmation code |
| `POST /api/login` | `email, hash` | returns a token; 428 if the email is unconfirmed |
| `POST /api/reset/request` | `email` | emails a reset code (same reply either way) |
| `POST /api/reset/check` | `email, code` | checks the code, returns a 15 minute reset permit |
| `POST /api/reset/confirm` | `grant, salt, hash` | sets the new password, returns a token |
| `POST /api/password` | `currentHash, salt, hash` | signed in: change password |
| `POST /api/delete` | `currentHash` | signed in: delete the account |
| `GET /api/me` | — | signed in: current account |
