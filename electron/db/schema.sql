PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS players (
  short_id      TEXT PRIMARY KEY,
  cfn           TEXT,
  display_name  TEXT,
  is_self       INTEGER NOT NULL DEFAULT 0,
  last_synced   INTEGER,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  replay_id     TEXT NOT NULL,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  opponent_id   TEXT,
  opponent_name TEXT,
  my_char       TEXT,
  opp_char      TEXT,
  result        TEXT NOT NULL CHECK (result IN ('win','loss','draw')),
  my_mr         INTEGER,
  opp_mr        INTEGER,
  my_lp         INTEGER,
  opp_lp        INTEGER,
  played_at     INTEGER NOT NULL,
  season        TEXT,
  created_at    INTEGER NOT NULL,
  mode          TEXT,
  round_results TEXT,
  my_rank       INTEGER,
  opp_rank      INTEGER,
  PRIMARY KEY (short_id, replay_id)
);
CREATE INDEX IF NOT EXISTS idx_matches_short_time
  ON matches(short_id, played_at DESC);

CREATE TABLE IF NOT EXISTS match_favorites (
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  replay_id     TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (short_id, replay_id)
);

CREATE TABLE IF NOT EXISTS match_tags (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  replay_id     TEXT NOT NULL,
  tag           TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  UNIQUE (short_id, replay_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_match_tags_short_tag
  ON match_tags(short_id, tag);

CREATE TABLE IF NOT EXISTS rating_points (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  character     TEXT,
  kind          TEXT NOT NULL CHECK (kind IN ('LP','MR')),
  value         INTEGER NOT NULL,
  source        TEXT NOT NULL,
  estimated     INTEGER NOT NULL DEFAULT 0,
  observed_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rating_short_kind_time
  ON rating_points(short_id, kind, observed_at);

CREATE TABLE IF NOT EXISTS sessions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  started_at    INTEGER NOT NULL,
  ended_at      INTEGER,
  character     TEXT,
  start_rating  INTEGER,
  end_rating    INTEGER,
  start_lp      INTEGER,
  end_lp        INTEGER
);

CREATE TABLE IF NOT EXISTS session_marks (
  short_id      TEXT PRIMARY KEY REFERENCES players(short_id),
  started_at    INTEGER NOT NULL,
  character     TEXT,
  start_mr      INTEGER,
  start_lp      INTEGER,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key           TEXT PRIMARY KEY,
  value         TEXT NOT NULL
);
