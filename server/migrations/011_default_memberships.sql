INSERT OR IGNORE INTO institutions (id, name, country_code, timezone)
VALUES ('default-tutor-community', 'Tutor AI Community', 'KE', 'Africa/Nairobi');

INSERT OR IGNORE INTO institution_memberships (institution_id, user_id, role)
SELECT 'default-tutor-community', u.id, 'student'
FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM institution_memberships m WHERE m.user_id = u.id
);
