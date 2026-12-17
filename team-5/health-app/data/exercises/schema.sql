PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS catalog_releases (
  version TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  canonical_sha256 TEXT NOT NULL CHECK (length(canonical_sha256) = 64),
  checked_on TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json))
);
CREATE TABLE IF NOT EXISTS sources (
  version TEXT NOT NULL REFERENCES catalog_releases(version),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  checked_on TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  PRIMARY KEY (version, id)
);
CREATE TABLE IF NOT EXISTS muscles (
  version TEXT NOT NULL REFERENCES catalog_releases(version),
  id TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_zh TEXT NOT NULL,
  region TEXT NOT NULL,
  PRIMARY KEY (version, id)
);
CREATE TABLE IF NOT EXISTS equipment (
  version TEXT NOT NULL REFERENCES catalog_releases(version),
  id TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_zh TEXT NOT NULL,
  category TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  PRIMARY KEY (version, id)
);
CREATE TABLE IF NOT EXISTS energy_references (
  version TEXT NOT NULL REFERENCES catalog_releases(version),
  id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  activity_code TEXT NOT NULL CHECK (length(activity_code) = 5),
  met REAL NOT NULL CHECK (met > 0 AND met < 100),
  population TEXT NOT NULL CHECK (population = 'adults_19_59'),
  scope TEXT NOT NULL CHECK (scope = 'activity_session'),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  PRIMARY KEY (version, id),
  UNIQUE (version, activity_code),
  FOREIGN KEY (version, source_id) REFERENCES sources(version, id)
);
CREATE TABLE IF NOT EXISTS exercises (
  version TEXT NOT NULL REFERENCES catalog_releases(version),
  id TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_zh TEXT NOT NULL,
  search_text TEXT NOT NULL,
  training_mode TEXT NOT NULL CHECK (training_mode IN ('strength','cardio','mobility','mixed')),
  movement_pattern TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner','intermediate','advanced')),
  review_status TEXT NOT NULL CHECK (review_status = 'editorial_reviewed'),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  PRIMARY KEY (version, id)
);
CREATE INDEX IF NOT EXISTS exercises_mode ON exercises(version, training_mode);
CREATE INDEX IF NOT EXISTS exercises_pattern ON exercises(version, movement_pattern);
CREATE TABLE IF NOT EXISTS exercise_equipment (
  version TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  equipment_id TEXT NOT NULL,
  PRIMARY KEY (version, exercise_id, equipment_id),
  FOREIGN KEY (version, exercise_id) REFERENCES exercises(version, id),
  FOREIGN KEY (version, equipment_id) REFERENCES equipment(version, id)
);
CREATE INDEX IF NOT EXISTS equipment_exercises ON exercise_equipment(version, equipment_id, exercise_id);
CREATE TABLE IF NOT EXISTS exercise_muscles (
  version TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  muscle_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('primary','secondary')),
  PRIMARY KEY (version, exercise_id, muscle_id),
  FOREIGN KEY (version, exercise_id) REFERENCES exercises(version, id),
  FOREIGN KEY (version, muscle_id) REFERENCES muscles(version, id)
);
CREATE INDEX IF NOT EXISTS muscle_exercises ON exercise_muscles(version, muscle_id, role, exercise_id);
CREATE TABLE IF NOT EXISTS exercise_sources (
  version TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  PRIMARY KEY (version, exercise_id, source_id),
  FOREIGN KEY (version, exercise_id) REFERENCES exercises(version, id),
  FOREIGN KEY (version, source_id) REFERENCES sources(version, id)
);
CREATE TABLE IF NOT EXISTS equipment_sources (
  version TEXT NOT NULL,
  equipment_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  PRIMARY KEY (version, equipment_id, source_id),
  FOREIGN KEY (version, equipment_id) REFERENCES equipment(version, id),
  FOREIGN KEY (version, source_id) REFERENCES sources(version, id)
);
CREATE TABLE IF NOT EXISTS exercise_energy (
  version TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  energy_id TEXT NOT NULL,
  PRIMARY KEY (version, exercise_id, energy_id),
  FOREIGN KEY (version, exercise_id) REFERENCES exercises(version, id),
  FOREIGN KEY (version, energy_id) REFERENCES energy_references(version, id)
);
CREATE TABLE IF NOT EXISTS exercise_cues (
  version TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('technique','safety')),
  ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
  en TEXT NOT NULL,
  zh TEXT NOT NULL,
  PRIMARY KEY (version, exercise_id, kind, ordinal),
  FOREIGN KEY (version, exercise_id) REFERENCES exercises(version, id)
);
