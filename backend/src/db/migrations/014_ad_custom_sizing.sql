ALTER TABLE advertisements
  ADD COLUMN IF NOT EXISTS max_width_px INTEGER,
  ADD COLUMN IF NOT EXISTS aspect_ratio VARCHAR(16) NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS align VARCHAR(10) NOT NULL DEFAULT 'center';

ALTER TABLE advertisements DROP CONSTRAINT IF EXISTS advertisements_display_width_check;
ALTER TABLE advertisements ADD CONSTRAINT advertisements_display_width_check
  CHECK (display_width BETWEEN 10 AND 100);

ALTER TABLE advertisements DROP CONSTRAINT IF EXISTS advertisements_max_height_check;
ALTER TABLE advertisements ADD CONSTRAINT advertisements_max_height_check
  CHECK (max_height IS NULL OR max_height BETWEEN 40 AND 1600);

ALTER TABLE advertisements DROP CONSTRAINT IF EXISTS advertisements_max_width_px_check;
ALTER TABLE advertisements ADD CONSTRAINT advertisements_max_width_px_check
  CHECK (max_width_px IS NULL OR max_width_px BETWEEN 120 AND 1600);

ALTER TABLE advertisements DROP CONSTRAINT IF EXISTS advertisements_aspect_ratio_check;
ALTER TABLE advertisements ADD CONSTRAINT advertisements_aspect_ratio_check
  CHECK (aspect_ratio IN ('auto', '16/9', '4/3', '1/1', '4/5', '9/16', '21/9'));

ALTER TABLE advertisements DROP CONSTRAINT IF EXISTS advertisements_align_check;
ALTER TABLE advertisements ADD CONSTRAINT advertisements_align_check
  CHECK (align IN ('left', 'center', 'right'));
