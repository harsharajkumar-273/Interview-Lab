CREATE TABLE IF NOT EXISTS room (
 id VARCHAR(20) PRIMARY KEY, name VARCHAR(60) NOT NULL, floor INT NOT NULL, seats INT NOT NULL
);
CREATE TABLE IF NOT EXISTS meeting (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, room_id VARCHAR(20) REFERENCES room(id),
 start_minute INT NOT NULL, end_minute INT NOT NULL, CHECK(end_minute > start_minute)
);
CREATE INDEX IF NOT EXISTS by_room ON meeting(room_id,start_minute);
