ALTER TABLE timed_class_assessments
ADD COLUMN archived_at TEXT;
ALTER TABLE learner_portfolios
ADD COLUMN prototype_html TEXT NOT NULL DEFAULT '';