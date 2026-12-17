ALTER TABLE slides ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX slide_room_source_idx ON slides(room,source_key);
