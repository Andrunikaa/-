CREATE TABLE rooms (
 id TEXT PRIMARY KEY, host TEXT NOT NULL, invite TEXT, guest TEXT, dest TEXT NOT NULL,
 code TEXT, aok INTEGER DEFAULT 0, bok INTEGER DEFAULT 0,
 a TEXT, b TEXT, atime INTEGER, btime INTEGER, expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX expiry ON rooms(expires);
--> statement-breakpoint
CREATE TABLE slots (name TEXT PRIMARY KEY, until_ms INTEGER NOT NULL);