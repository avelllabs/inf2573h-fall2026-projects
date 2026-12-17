PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS source_releases (
  release_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  version TEXT NOT NULL,
  publisher TEXT NOT NULL,
  market_country TEXT NOT NULL,
  published_on TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  source_url TEXT NOT NULL,
  download_url TEXT NOT NULL,
  license_url TEXT NOT NULL,
  attribution TEXT NOT NULL,
  archive_sha256 TEXT NOT NULL UNIQUE CHECK(length(archive_sha256)=64)
);
CREATE TABLE IF NOT EXISTS source_files (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  row_count INTEGER NOT NULL CHECK(row_count>=0),
  PRIMARY KEY(release_id,filename)
);
CREATE TABLE IF NOT EXISTS cnf_food_groups (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  code INTEGER NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  PRIMARY KEY(release_id,code)
);
CREATE TABLE IF NOT EXISTS cnf_food_sources (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  code INTEGER NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  PRIMARY KEY(release_id,code)
);
CREATE TABLE IF NOT EXISTS cnf_nutrient_sources (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  code INTEGER NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  PRIMARY KEY(release_id,code)
);
CREATE TABLE IF NOT EXISTS cnf_foods (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  food_code INTEGER NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  alternate_en TEXT,
  alternate_fr TEXT,
  food_source_code INTEGER NOT NULL,
  usda_ndb_code TEXT,
  food_group_code INTEGER NOT NULL,
  comment_en TEXT,
  comment_fr TEXT,
  scientific_name TEXT,
  last_updated_on TEXT NOT NULL,
  PRIMARY KEY(release_id,food_code),
  FOREIGN KEY(release_id,food_source_code) REFERENCES cnf_food_sources(release_id,code),
  FOREIGN KEY(release_id,food_group_code) REFERENCES cnf_food_groups(release_id,code)
);
CREATE INDEX IF NOT EXISTS cnf_food_name ON cnf_foods(release_id,name_en COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS cnf_food_group ON cnf_foods(release_id,food_group_code);
CREATE TABLE IF NOT EXISTS cnf_nutrients (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  nutrient_code INTEGER NOT NULL,
  symbol TEXT NOT NULL,
  source_unit TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  tagname TEXT,
  display_decimals INTEGER NOT NULL,
  PRIMARY KEY(release_id,nutrient_code)
);
CREATE TABLE IF NOT EXISTS cnf_amounts (
  release_id TEXT NOT NULL,
  food_code INTEGER NOT NULL,
  nutrient_code INTEGER NOT NULL,
  amount_text TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount>=0),
  basis_g INTEGER NOT NULL DEFAULT 100 CHECK(basis_g=100),
  basis_description TEXT NOT NULL DEFAULT 'edible portion' CHECK(basis_description='edible portion'),
  standard_error_text TEXT,
  observations_text TEXT,
  nutrient_source_code INTEGER NOT NULL,
  last_updated_on TEXT NOT NULL,
  PRIMARY KEY(release_id,food_code,nutrient_code),
  FOREIGN KEY(release_id,food_code) REFERENCES cnf_foods(release_id,food_code),
  FOREIGN KEY(release_id,nutrient_code) REFERENCES cnf_nutrients(release_id,nutrient_code),
  FOREIGN KEY(release_id,nutrient_source_code) REFERENCES cnf_nutrient_sources(release_id,code)
);
CREATE TABLE IF NOT EXISTS cnf_measure_types (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  code INTEGER NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  PRIMARY KEY(release_id,code)
);
CREATE TABLE IF NOT EXISTS cnf_measures (
  release_id TEXT NOT NULL REFERENCES source_releases(release_id),
  code INTEGER NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  PRIMARY KEY(release_id,code)
);
CREATE TABLE IF NOT EXISTS cnf_measure_weights (
  release_id TEXT NOT NULL,
  food_code INTEGER NOT NULL,
  measure_type_code INTEGER NOT NULL,
  measure_code INTEGER NOT NULL,
  source_value_text TEXT NOT NULL,
  source_value REAL NOT NULL CHECK(source_value>=0),
  last_updated_on TEXT NOT NULL,
  PRIMARY KEY(release_id,food_code,measure_type_code,measure_code),
  FOREIGN KEY(release_id,food_code) REFERENCES cnf_foods(release_id,food_code),
  FOREIGN KEY(release_id,measure_type_code) REFERENCES cnf_measure_types(release_id,code)
  -- Source 2026 references measure 1116 without a definition. Preserve its code without
  -- inventing a label; the import audit reports it and the serving view excludes it.
);
-- Only type 6 represents a user-defined edible measure. Refuse/yield remain source data.
CREATE VIEW IF NOT EXISTS cnf_edible_measures AS
 SELECT w.release_id,w.food_code,w.measure_code,m.name_en,m.name_fr,
        w.source_value_text AS grams_text,w.source_value AS grams,w.last_updated_on
 FROM cnf_measure_weights w JOIN cnf_measures m
 ON w.release_id=m.release_id AND w.measure_code=m.code
 WHERE w.measure_type_code=6 AND w.source_value>0;
CREATE TABLE IF NOT EXISTS canadian_daily_values (
  reference_version TEXT NOT NULL,
  population TEXT NOT NULL CHECK(population='adults_and_children_4_plus'),
  nutrient_key TEXT NOT NULL,
  name_en TEXT NOT NULL,
  amount_text TEXT NOT NULL,
  unit TEXT NOT NULL,
  cnf_codes_json TEXT NOT NULL,
  source_url TEXT NOT NULL,
  PRIMARY KEY(reference_version,population,nutrient_key)
);
