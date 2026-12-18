CREATE TABLE IF NOT EXISTS workshop (
 code TEXT PRIMARY KEY, title TEXT NOT NULL, capacity INT NOT NULL CHECK(capacity>0)
);
CREATE TABLE IF NOT EXISTS booking (
 id INT PRIMARY KEY, workshop TEXT REFERENCES workshop(code), name TEXT NOT NULL,
 priority INT NOT NULL, queued_at TIMESTAMPTZ NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('WAITING','CONFIRMED','CANCELLED'))
);
CREATE TABLE IF NOT EXISTS audit (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 booking_id INT NOT NULL REFERENCES booking(id), action TEXT NOT NULL, recorded TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS queue_order ON booking(workshop,priority DESC,queued_at,id) WHERE status='WAITING';
CREATE OR REPLACE VIEW occupancy AS
 SELECT w.code,w.title,w.capacity,
  count(b.id) FILTER (WHERE b.status <> 'WAITING')::int AS occupied,
  count(b.id) FILTER (WHERE b.status = 'WAITING')::int AS waiting
 FROM workshop w LEFT JOIN booking b ON w.code=b.workshop GROUP BY w.code;
