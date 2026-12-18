CREATE TABLE IF NOT EXISTS merchant (code TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sale (
 id INT PRIMARY KEY, merchant TEXT REFERENCES merchant(code), gross INT NOT NULL CHECK(gross>0),
 state TEXT NOT NULL CHECK(state IN ('PENDING','CAPTURED','PAID'))
);
CREATE TABLE IF NOT EXISTS refund (
 id INT PRIMARY KEY, sale_id INT REFERENCES sale(id), cents INT CHECK(cents>0), state TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payout (
 reference TEXT PRIMARY KEY, merchant TEXT REFERENCES merchant(code), cents INT NOT NULL CHECK(cents>0),
 created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sale_batch ON sale(merchant,state);
CREATE OR REPLACE VIEW statement_line AS
 SELECT s.merchant, s.id, s.state,
        SUM(s.gross)::int AS gross,
        COALESCE(SUM(r.cents) FILTER (WHERE r.state='POSTED'),0)::int AS refunded
 FROM sale s LEFT JOIN refund r ON r.sale_id=s.id
 GROUP BY s.id;
