ALTER TABLE curricula
  ADD COLUMN education_framework_id TEXT REFERENCES education_frameworks(id) ON DELETE RESTRICT;

CREATE INDEX idx_curricula_education_framework
  ON curricula(education_framework_id, country_code, status);

UPDATE curricula
SET education_framework_id = 'framework-cbe'
WHERE id = 'kenya-cbe-curriculum'
  AND code = 'KENYA-CBE'
  AND country_code = 'KE'
  AND EXISTS (SELECT 1 FROM education_frameworks WHERE id = 'framework-cbe' AND code = 'CBE');

CREATE TRIGGER practical_catalogue_framework_match_insert
BEFORE INSERT ON practical_catalogues
WHEN NEW.curriculum_id IS NOT NULL
  AND NEW.curriculum_version_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM curricula curriculum
    JOIN education_curriculum_versions version
      ON version.id = NEW.curriculum_version_id
    JOIN education_frameworks framework
      ON framework.id = version.framework_id
    WHERE curriculum.id = NEW.curriculum_id
      AND curriculum.education_framework_id = version.framework_id
      AND curriculum.status IN ('active', 'draft')
      AND version.status IN ('active', 'draft')
      AND (curriculum.country_code = '' OR curriculum.country_code = NEW.country_code)
      AND (curriculum.institution_id IS NULL OR curriculum.institution_id = NEW.institution_id)
      AND CASE WHEN json_valid(framework.metadata_json)
        THEN COALESCE(json_extract(framework.metadata_json, '$.countryCode'), '')
        ELSE 'INVALID' END IN ('', NEW.country_code)
  )
BEGIN
  SELECT RAISE(ABORT, 'Curriculum and framework version must match the catalogue scope.');
END;

CREATE TRIGGER practical_catalogue_framework_match_update
BEFORE UPDATE OF curriculum_id, curriculum_version_id, country_code, institution_id ON practical_catalogues
WHEN NEW.curriculum_id IS NOT NULL
  AND NEW.curriculum_version_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM curricula curriculum
    JOIN education_curriculum_versions version
      ON version.id = NEW.curriculum_version_id
    JOIN education_frameworks framework
      ON framework.id = version.framework_id
    WHERE curriculum.id = NEW.curriculum_id
      AND curriculum.education_framework_id = version.framework_id
      AND curriculum.status IN ('active', 'draft')
      AND version.status IN ('active', 'draft')
      AND (curriculum.country_code = '' OR curriculum.country_code = NEW.country_code)
      AND (curriculum.institution_id IS NULL OR curriculum.institution_id = NEW.institution_id)
      AND CASE WHEN json_valid(framework.metadata_json)
        THEN COALESCE(json_extract(framework.metadata_json, '$.countryCode'), '')
        ELSE 'INVALID' END IN ('', NEW.country_code)
  )
BEGIN
  SELECT RAISE(ABORT, 'Curriculum and framework version must match the catalogue scope.');
END;

CREATE TRIGGER curriculum_framework_link_preserves_catalogues
BEFORE UPDATE OF education_framework_id, country_code, institution_id, status ON curricula
WHEN EXISTS (
  SELECT 1
  FROM practical_catalogues catalogue
  JOIN education_curriculum_versions version
    ON version.id = catalogue.curriculum_version_id
  JOIN education_frameworks framework
    ON framework.id = version.framework_id
  WHERE catalogue.curriculum_id = OLD.id
    AND (
      NEW.education_framework_id IS NOT version.framework_id
      OR NEW.status NOT IN ('active', 'draft')
      OR (NEW.country_code <> '' AND NEW.country_code <> catalogue.country_code)
      OR (NEW.institution_id IS NOT NULL AND NEW.institution_id IS NOT catalogue.institution_id)
      OR CASE WHEN json_valid(framework.metadata_json)
        THEN COALESCE(json_extract(framework.metadata_json, '$.countryCode'), '')
        ELSE 'INVALID' END NOT IN ('', catalogue.country_code)
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Curriculum is linked to a practical catalogue framework version.');
END;

CREATE TRIGGER curriculum_version_framework_preserves_catalogues
BEFORE UPDATE OF framework_id, status ON education_curriculum_versions
WHEN EXISTS (
  SELECT 1
  FROM practical_catalogues catalogue
  JOIN curricula curriculum ON curriculum.id = catalogue.curriculum_id
  WHERE catalogue.curriculum_version_id = OLD.id
    AND (
      curriculum.education_framework_id IS NOT NEW.framework_id
      OR NEW.status NOT IN ('active', 'draft')
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Framework version is linked to a practical catalogue.');
END;
