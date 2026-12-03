-- Team Formation table for the Aerovate Neon project.
-- Run once in the Neon SQL Editor (or: psql "$DATABASE_URL" -f db/team_formation.sql).
--
-- The API (api/team-formation/*) is the only thing that talks to this table,
-- using DATABASE_URL on the server. The browser never sees the connection string.
--
-- Constraint names matter: the API reads them to tell the form which field clashed.
--   team_formation_team_name_key  -> Team Name already taken
--   team_formation_leader_reg_key -> Leader registration number already in a team

CREATE TABLE IF NOT EXISTS team_formation (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_name            TEXT        NOT NULL,
  team_size            SMALLINT    NOT NULL,
  leader_name          TEXT        NOT NULL,
  leader_reg_number    TEXT        NOT NULL,
  leader_email         TEXT        NOT NULL,
  leader_phone         TEXT        NOT NULL,
  teammate_reg_numbers TEXT[]      NOT NULL DEFAULT '{}',
  confirmed            BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- A team name and a leader can each appear only once. The API stores both upper-cased.
  CONSTRAINT team_formation_team_name_key  UNIQUE (team_name),
  CONSTRAINT team_formation_leader_reg_key UNIQUE (leader_reg_number),

  -- Same rules the form and the API enforce, repeated here as a last line of defence.
  CONSTRAINT team_formation_name_len     CHECK (char_length(team_name) BETWEEN 1 AND 60),
  CONSTRAINT team_formation_size_range   CHECK (team_size BETWEEN 1 AND 5),
  CONSTRAINT team_formation_leader_name_len CHECK (char_length(leader_name) BETWEEN 1 AND 100),
  CONSTRAINT team_formation_leader_reg_len  CHECK (char_length(leader_reg_number) BETWEEN 1 AND 30),
  CONSTRAINT team_formation_email_vit     CHECK (leader_email ~* '^[^[:space:]@]+@(vitstudent\.ac\.in|vit\.ac\.in)$'),
  CONSTRAINT team_formation_phone_10      CHECK (leader_phone ~ '^[0-9]{10}$'),
  CONSTRAINT team_formation_teammate_count
    CHECK (COALESCE(cardinality(teammate_reg_numbers), 0) = team_size - 1),
  CONSTRAINT team_formation_confirmed    CHECK (confirmed IS TRUE)
);

-- Fast "is this registration number already in a team?" lookups for teammates
-- (leaders are covered by the unique constraint above).
CREATE INDEX IF NOT EXISTS team_formation_teammates_gin
  ON team_formation USING GIN (teammate_reg_numbers);

-- Optional: lock the table down so only the server's role can use it.
-- REVOKE ALL ON team_formation FROM PUBLIC;
