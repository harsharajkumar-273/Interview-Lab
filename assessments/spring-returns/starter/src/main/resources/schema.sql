CREATE TABLE IF NOT EXISTS order_line (
  id BIGINT PRIMARY KEY, item VARCHAR(80) NOT NULL, customer VARCHAR(80) NOT NULL,
  quantity INT NOT NULL, unit_cents INT NOT NULL, discount_cents INT NOT NULL,
  returned INT DEFAULT 0 NOT NULL CHECK (returned BETWEEN 0 AND quantity)
);
CREATE TABLE IF NOT EXISTS receipt (
  request_id VARCHAR(64) PRIMARY KEY,
  line_id BIGINT NOT NULL REFERENCES order_line(id),
  units INT NOT NULL CHECK (units > 0), cents INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS receipt_line ON receipt(line_id,created_at);
