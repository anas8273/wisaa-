-- Add temporary encrypted teacher relay storage.
-- Opaque encrypted envelopes only. No teacher keys, cookies, or form content.
CREATE TABLE IF NOT EXISTS review81_wisaa_relay_rooms (
 room TEXT PRIMARY KEY NOT NULL CHECK(length(room)=32),
 scope TEXT NOT NULL,
 teacher TEXT NOT NULL,
 heartbeat INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_relay_expiry ON review81_wisaa_relay_rooms(expires);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_relay_owner ON review81_wisaa_relay_rooms(teacher,expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_relay_jobs (
 room TEXT NOT NULL REFERENCES review81_wisaa_relay_rooms(room) ON DELETE CASCADE,
 id TEXT NOT NULL CHECK(length(id)=32),
 n INTEGER NOT NULL CHECK(n BETWEEN 1 AND 46),
 touched INTEGER NOT NULL,
 ready INTEGER NOT NULL DEFAULT 0 CHECK(ready IN (0,1)),
 done TEXT CHECK(length(done)<=32768),
 PRIMARY KEY(room,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS review81_wisaa_relay_active ON review81_wisaa_relay_jobs(room) WHERE done IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_relay_parts (
 room TEXT NOT NULL,
 id TEXT NOT NULL,
 idx INTEGER NOT NULL CHECK(idx BETWEEN 0 AND 45),
 data TEXT NOT NULL CHECK(length(data) BETWEEN 1 AND 524288),
 PRIMARY KEY(room,id,idx),
 FOREIGN KEY(room,id) REFERENCES review81_wisaa_relay_jobs(room,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_relay_release AFTER UPDATE OF done ON review81_wisaa_relay_jobs WHEN NEW.done IS NOT NULL
BEGIN
 DELETE FROM review81_wisaa_relay_parts WHERE room=NEW.room AND id=NEW.id;
END;
