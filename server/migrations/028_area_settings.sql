-- Area units: one land unit and one marla size for the whole company.
-- Square yards is the default land unit; the marla size stays at the old
-- 272.25 sq ft until it is changed in Settings. Migrations 001-027 stay unchanged.
ALTER TABLE accounting_settings
 ADD COLUMN land_unit text NOT NULL DEFAULT 'Sq yard'
  CHECK (land_unit IN ('Sq yard','Marla','Kanal','Sq ft','Acre')),
 ADD COLUMN marla_sqft numeric NOT NULL DEFAULT 272.25
  CHECK (marla_sqft IN (225,250,272.25));
