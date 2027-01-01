-- Aggregate counters only. No player ids, so nothing here describes a person.
CREATE TABLE metric (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name)
) WITHOUT ROWID;
