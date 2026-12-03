-- Certificates table for the Aerovate Neon project.
-- Run once in the Neon SQL Editor (or: psql "$DATABASE_URL" -f db/certificates.sql).
--
-- One row per certificate, tied to the Google account email that owns it.
-- certificate_path is the exact key of the PDF inside the private bucket, e.g.
--   aerovate/name@vitstudent.ac.in.pdf   (keys are case- and space-sensitive)

CREATE TABLE IF NOT EXISTS certificate (
  id               SERIAL PRIMARY KEY,
  event_name       TEXT NOT NULL,
  email            TEXT NOT NULL,
  certificate_path TEXT NOT NULL,
  issued_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS certificate_email_event_key
  ON certificate (LOWER(email), event_name);
