INSERT OR IGNORE INTO laboratory_definitions
  (id, institution_id, discipline, code, title, description, engine_key, version, status, config_json)
VALUES
  ('lab-electronics-v1', NULL, 'electronics', 'electronics', 'Electronics', 'Circuits and Ohm’s Law', 'ohms-law-circuit-v1', 1, 'active', '{}'),
  ('lab-programming-v1', NULL, 'programming', 'programming', 'Programming', 'C and other runnable languages', 'remote-code-runner-v1', 1, 'active', '{}'),
  ('lab-statistics-v1', NULL, 'statistics', 'statistics', 'Statistics', 'Data and distributions', 'descriptive-statistics-v1', 1, 'active', '{}'),
  ('lab-chemistry-v1', NULL, 'chemistry', 'chemistry', 'Chemistry', 'Acid-base investigation and titration', 'acid-base-titration-v1', 1, 'active', '{}'),
  ('lab-biology-v1', NULL, 'biology', 'biology', 'Biology', 'Microscope and genetics practicals', 'microscope-genetics-v1', 1, 'active', '{}'),
  ('lab-physics-v1', NULL, 'physics', 'physics', 'Physics', 'Projectile motion', 'projectile-motion-v1', 1, 'active', '{}'),
  ('lab-mathematics-v1', NULL, 'mathematics', 'mathematics', 'Mathematics', 'Quadratics and graphing', 'quadratic-graph-v1', 1, 'active', '{}'),
  ('lab-engineering-v1', NULL, 'engineering', 'engineering', 'Engineering', 'Voltage and power analysis', 'voltage-divider-v1', 1, 'active', '{}');
