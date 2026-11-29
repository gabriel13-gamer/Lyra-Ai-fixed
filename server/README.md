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

## 1. Use your own mailbox

No email provider needed: the service signs in to your mailbox over SMTP and sends
the codes itself, so they come from your address.

Gmail: turn on 2-Step Verification, then create an App Password
(Google Account → Security → App passwords). Use that 16-character password, not
your normal one. Gmail then allows about 500 messages a day.

Other providers work too — put the host in `SMTP_HOST` / `SMTP_PORT`:

| Mailbox | Host | Port |
| --- | --- | --- |
| Gmail | smtp.gmail.com | 465 |
| Outlook / Hotmail | smtp-mail.outlook.com | 587 |
| Fastmail | smtp.fastmail.com | 465 |
| Your own domain | mail.yourdomain.com | 465 or 587 |

Port 465 is encrypted from the start, 587 upgrades with STARTTLS, both automatic.

Brevo and Resend also still work if you'd rather use a key (`BREVO_API_KEY` or
`RESEND_API_KEY`); SMTP is simply checked first.

## 2. Deploy

```bash
cd server
npm install -g wrangler          # once
wrangler login

wrangler d1 create lyra-auth     # copy the database_id it prints into wrangler.toml
wrangler d1 execute lyra-auth --remote --file=./schema.sql

wrangler secret put SMTP_USER     # the mailbox address
wrangler secret put SMTP_PASS     # Gmail app password
wrangler secret put TOKEN_PEPPER  # any long random string

# edit wrangler.toml: MAIL_FROM_EMAIL, SMTP_HOST, SMTP_PORT, ALLOWED_ORIGINS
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

# To exercise real SMTP against a throwaway server on port 2525:
#   SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_TLS=off SMTP_USER=you@example.com SMTP_PASS=x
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
