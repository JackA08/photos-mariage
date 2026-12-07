CREATE INDEX photos_original_inventory_idx ON photos (id)
  WHERE original_object_key IS NOT NULL;
