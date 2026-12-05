ALTER TABLE assignments ADD COLUMN subject_name TEXT NOT NULL DEFAULT '';

CREATE TABLE institution_class_subject_teachers (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  subject_name TEXT NOT NULL CHECK(length(trim(subject_name)) BETWEEN 1 AND 120),
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'ended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_class_subject_teachers_user
  ON institution_class_subject_teachers(teacher_user_id, status, class_id);
CREATE UNIQUE INDEX idx_class_subject_teachers_unique
  ON institution_class_subject_teachers(class_id, lower(subject_name), teacher_user_id);

CREATE TRIGGER validate_class_subject_teacher_insert
BEFORE INSERT ON institution_class_subject_teachers
WHEN NOT EXISTS (
  SELECT 1 FROM institution_classes class
  JOIN institution_memberships membership
    ON membership.institution_id = class.institution_id
    AND membership.user_id = NEW.teacher_user_id
    AND membership.role IN ('teacher', 'lecturer', 'tutor')
  WHERE class.id = NEW.class_id AND class.institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'class subject teacher must belong to the same institution');
END;

CREATE TRIGGER validate_class_subject_teacher_update
BEFORE UPDATE OF institution_id, class_id, teacher_user_id ON institution_class_subject_teachers
WHEN NOT EXISTS (
  SELECT 1 FROM institution_classes class
  JOIN institution_memberships membership
    ON membership.institution_id = class.institution_id
    AND membership.user_id = NEW.teacher_user_id
    AND membership.role IN ('teacher', 'lecturer', 'tutor')
  WHERE class.id = NEW.class_id AND class.institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'class subject teacher must belong to the same institution');
END;

CREATE TABLE institution_teacher_subscription_seats (
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seat_amount_minor INTEGER NOT NULL CHECK(seat_amount_minor > 0),
  teacher_email_snapshot TEXT NOT NULL,
  teacher_name_snapshot TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(subscription_id, teacher_user_id)
);

CREATE INDEX idx_institution_teacher_subscription_seats_teacher
  ON institution_teacher_subscription_seats(teacher_user_id, subscription_id);

CREATE TRIGGER validate_institution_teacher_seat_insert
BEFORE INSERT ON institution_teacher_subscription_seats
WHEN NOT EXISTS (
  SELECT 1 FROM subscriptions subscription
  JOIN institution_memberships membership
    ON membership.institution_id = subscription.institution_id
    AND membership.user_id = NEW.teacher_user_id
    AND membership.role IN ('teacher', 'lecturer', 'tutor')
  WHERE subscription.id = NEW.subscription_id
    AND subscription.institution_id IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'paid teacher seat must belong to the subscribed institution');
END;
