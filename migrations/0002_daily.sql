-- One row per day. Prompts are a snapshot, so old results survive changes to the prompt files.
CREATE TABLE daily_day (
  day TEXT PRIMARY KEY,
  prompts TEXT NOT NULL,
  players INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

-- The next two tables link a random player id to answers. Both are deleted after 90 days.
CREATE TABLE daily_play (
  day TEXT NOT NULL,
  player TEXT NOT NULL,
  PRIMARY KEY (day, player)
) WITHOUT ROWID;
CREATE INDEX daily_play_player ON daily_play (player, day);

CREATE TABLE daily_answer (
  day TEXT NOT NULL,
  prompt TEXT NOT NULL,
  player TEXT NOT NULL,
  text TEXT NOT NULL,
  key TEXT NOT NULL,
  valid INTEGER NOT NULL,
  PRIMARY KEY (player, day, prompt)
) WITHOUT ROWID;
CREATE INDEX daily_answer_day ON daily_answer (day);

-- Totals, kept for good. They hold no player ids.
CREATE TABLE daily_total (
  day TEXT NOT NULL,
  prompt TEXT NOT NULL,
  answers INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, prompt)
) WITHOUT ROWID;
CREATE TABLE daily_tally (
  day TEXT NOT NULL,
  prompt TEXT NOT NULL,
  key TEXT NOT NULL,
  variant TEXT NOT NULL,
  valid INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, prompt, key, variant)
) WITHOUT ROWID;

-- Answers the owner has chosen never to show, and reports waiting for a person to read.
CREATE TABLE hidden_answer (key TEXT PRIMARY KEY) WITHOUT ROWID;
CREATE TABLE report (
  id INTEGER PRIMARY KEY,
  day TEXT NOT NULL,
  prompt TEXT NOT NULL,
  key TEXT NOT NULL,
  reported TEXT NOT NULL
);
