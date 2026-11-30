CREATE TABLE IF NOT EXISTS home_members (
  id smallint PRIMARY KEY CHECK (id IN (1, 2)),
  session_hash bytea UNIQUE,
  expires_at timestamptz
);
INSERT INTO home_members (id) VALUES (1), (2) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS home_conversation (
  id boolean PRIMARY KEY CHECK (id),
  position integer NOT NULL DEFAULT 0
);
INSERT INTO home_conversation (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS home_messages (
  position integer PRIMARY KEY,
  author smallint NOT NULL REFERENCES home_members(id),
  operation uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (author, operation)
);
