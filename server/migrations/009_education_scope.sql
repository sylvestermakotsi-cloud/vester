ALTER TABLE users ADD COLUMN education_sector TEXT NOT NULL DEFAULT 'university';
ALTER TABLE users ADD COLUMN institution_type TEXT NOT NULL DEFAULT 'university';
ALTER TABLE users ADD COLUMN academic_level TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_users_education_sector ON users(education_sector, institution_type);
