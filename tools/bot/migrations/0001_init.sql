-- Nukvah bot: one profile per player, reached from a Discord account, a Telegram account or a device of theirs.
-- Times are milliseconds since 1970 (UTC).

-- a player: what the bot keeps exists only under a profile, and deleting the profile deletes all of it
CREATE TABLE profile (
  id TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  -- the last push or command: a profile idle for 12 months is deleted
  seen INTEGER NOT NULL
);

-- a messenger account that reaches the profile: Discord or Telegram user id, and the name to show its owner in /me
CREATE TABLE account (
  platform TEXT NOT NULL CHECK (platform IN ('discord', 'telegram')),
  uid TEXT NOT NULL,
  profile TEXT NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  added INTEGER NOT NULL,
  PRIMARY KEY (platform, uid)
);
CREATE INDEX account_profile ON account(profile);

-- a device that may push to the profile without a code: the SHA-256 of its key (the key itself stays on the device)
CREATE TABLE device (
  hash TEXT PRIMARY KEY,
  profile TEXT NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  added INTEGER NOT NULL,
  pushed INTEGER NOT NULL
);
CREATE INDEX device_profile ON device(profile);

-- the copy a player sent: slot 0 is the current one, slot 1 the one before it (kept 7 days for /undo).
-- head: the small JSON the commands read (counts, site version, the site's results for teams and builds);
-- the full data (the site's transfer payload, gzipped, never read by the bot) sits in copy_part, cut to fit D1 rows
CREATE TABLE copy (
  profile TEXT NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot IN (0, 1)),
  got INTEGER NOT NULL,
  head TEXT NOT NULL,
  size INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  PRIMARY KEY (profile, slot)
);
CREATE TABLE copy_part (
  profile TEXT NOT NULL,
  slot INTEGER NOT NULL,
  n INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (profile, slot, n),
  FOREIGN KEY (profile, slot) REFERENCES copy(profile, slot) ON DELETE CASCADE ON UPDATE CASCADE
);

-- a push waiting for its code (10 minutes): what the site sent before the player gave the code to a bot
CREATE TABLE inbox (
  code TEXT PRIMARY KEY,
  exp INTEGER NOT NULL,
  head TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL,
  parts INTEGER NOT NULL
);
CREATE TABLE inbox_part (
  code TEXT NOT NULL REFERENCES inbox(code) ON DELETE CASCADE,
  n INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (code, n)
);

-- counters that slow down guessing codes and flooding: key = what is counted (an account, an address), per window
CREATE TABLE hits (
  key TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  n INTEGER NOT NULL
);
