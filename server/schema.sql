-- Lyra account + code service schema (Cloudflare D1)
-- Run once:  npx wrangler d1 execute lyra-auth --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS accounts (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  salt        TEXT NOT NULL,
  hash        TEXT NOT NULL,
  pending     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  verified_at INTEGER
);

CREATE TABLE IF NOT EXISTS codes (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  purpose    TEXT NOT NULL,            -- 'verify' | 'reset'
  hash       TEXT NOT NULL,            -- sha256(code)
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);

CREATE INDEX IF NOT EXISTS codes_email ON codes (email, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account_id);

CREATE TABLE IF NOT EXISTS throttle (
  key        TEXT PRIMARY KEY,         -- ip:<addr>:<hour-bucket>
  hits       INTEGER NOT NULL DEFAULT 0
);
