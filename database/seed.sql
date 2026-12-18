-- NagarSeva PostgreSQL Reference Seed (Idempotent)

INSERT INTO departments (id, code, name_key, name_en) VALUES
  ('dept-water', 'WATER', 'dept.water', 'Water & Drainage'),
  ('dept-sanitation', 'SANITATION', 'dept.sanitation', 'Sanitation & Solid Waste'),
  ('dept-roads', 'ROADS', 'dept.roads', 'Roads & Streetlights'),
  ('dept-electricity', 'ELECTRIC', 'dept.electricity', 'Electricity & Power'),
  ('dept-enforce', 'ENFORCE', 'dept.enforce', 'Encroachment & Enforcement'),
  ('dept-safety', 'SAFETY', 'dept.safety', 'Public Safety & Hazards')
ON CONFLICT (id) DO NOTHING;

INSERT INTO categories (id, code, name_key, name_en, department_id, default_sla_hours, base_points) VALUES
  ('cat-water', 'WATER_DRAINAGE', 'cat.water', 'Water Supply & Drainage', 'dept-water', 24, 30),
  ('cat-sanitation', 'SANITATION', 'cat.sanitation', 'Sanitation & Garbage', 'dept-sanitation', 18, 25),
  ('cat-roads', 'ROADS_LIGHTS', 'cat.roads', 'Roads & Streetlights', 'dept-roads', 48, 25),
  ('cat-electric', 'ELECTRICITY', 'cat.electricity', 'Power Cut & Wiring', 'dept-electricity', 12, 30),
  ('cat-encroach', 'ENCROACHMENT', 'cat.encroach', 'Illegal Encroachment', 'dept-enforce', 72, 20),
  ('cat-safety', 'PUBLIC_SAFETY', 'cat.safety', 'Open Manhole & Hazard', 'dept-safety', 6, 40)
ON CONFLICT (id) DO NOTHING;

INSERT INTO badges (id, code, track, tier, name_key, threshold) VALUES
  ('bdg-rep-1', 'REPORTER_BRONZE', 'reporter', 'bronze', 'badge.reporter_bronze', 1),
  ('bdg-rep-2', 'REPORTER_SILVER', 'reporter', 'silver', 'badge.reporter_silver', 5),
  ('bdg-rep-3', 'REPORTER_GOLD', 'reporter', 'gold', 'badge.reporter_gold', 15),
  ('bdg-rep-4', 'REPORTER_DIAMOND', 'reporter', 'diamond', 'badge.reporter_diamond', 25),
  ('bdg-sup-1', 'SUPPORTER_BRONZE', 'supporter', 'bronze', 'badge.supporter_bronze', 5),
  ('bdg-wat-1', 'WATER_WARRIOR_BRONZE', 'water_warrior', 'bronze', 'badge.water_warrior', 2),
  ('bdg-str-1', 'STREAK_7', 'streak', 'silver', 'badge.streak_7', 7)
ON CONFLICT (id) DO NOTHING;

INSERT INTO helplines (id, city, category, name_key, name_en, number, is_24x7) VALUES
  ('hlp-1', 'All India', 'emergency', 'helpline.national', 'National Emergency', '112', 1),
  ('hlp-2', 'All India', 'police', 'helpline.police', 'Police Control Room', '100', 1),
  ('hlp-3', 'All India', 'fire', 'helpline.fire', 'Fire Brigade', '101', 1),
  ('hlp-4', 'All India', 'medical', 'helpline.ambulance', 'Ambulance & Medical', '108', 1),
  ('hlp-5', 'All India', 'women', 'helpline.women', 'Women Helpline', '1091', 1),
  ('hlp-6', 'All India', 'child', 'helpline.child', 'Childline India', '1098', 1),
  ('hlp-7', 'Indore', 'water', 'helpline.water', 'IMC Water & Tanker Desk', '1916', 1)
ON CONFLICT (id) DO NOTHING;
