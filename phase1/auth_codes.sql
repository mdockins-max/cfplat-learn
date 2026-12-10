-- auth_codes: one-time codes that survive zone-challenge interception of POST responses
CREATE TABLE IF NOT EXISTS auth_codes (
  code TEXT PRIMARY KEY,
  token TEXT NOT NULL REFERENCES sessions(token),
  used INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_authcodes_expiry ON auth_codes(expires_at);
