-- NagarSeva PostgreSQL Schema (Idempotent)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  email TEXT,
  password_hash TEXT,
  role TEXT NOT NULL CHECK(role IN ('citizen','worker','dept_officer','admin','super_admin')),
  account_state TEXT NOT NULL CHECK(account_state IN ('pending_verification','approved','rejected','suspended','deactivated')),
  preferred_lang TEXT NOT NULL DEFAULT 'en',
  ward_id TEXT,
  department_id TEXT,
  employee_id TEXT,
  bio TEXT DEFAULT '',
  saved_addresses_json TEXT DEFAULT '[]',
  strikes_count INTEGER NOT NULL DEFAULT 0,
  restricted_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,
  user_agent TEXT,
  ip_address TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name_key TEXT NOT NULL,
  name_en TEXT NOT NULL,
  head_user_id TEXT
);

CREATE TABLE IF NOT EXISTS wards (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Indore',
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  polygon_json TEXT NOT NULL,
  officer_user_id TEXT
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name_key TEXT NOT NULL,
  name_en TEXT NOT NULL,
  department_id TEXT NOT NULL REFERENCES departments(id),
  default_sla_hours INTEGER NOT NULL,
  base_points INTEGER NOT NULL DEFAULT 25
);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  ticket_id TEXT UNIQUE NOT NULL,
  client_request_key TEXT UNIQUE,
  citizen_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  subcategory TEXT,
  ward_id TEXT REFERENCES wards(id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  address TEXT NOT NULL,
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  supporters_count INTEGER NOT NULL DEFAULT 1,
  priority_score DOUBLE PRECISION NOT NULL DEFAULT 50,
  priority_band TEXT NOT NULL DEFAULT 'medium',
  sla_hours INTEGER NOT NULL DEFAULT 24,
  sla_due_at TEXT NOT NULL,
  sla_paused INTEGER NOT NULL DEFAULT 0,
  sla_pause_reason TEXT,
  delay_reason TEXT,
  assigned_worker_id TEXT,
  assigned_officer_id TEXT,
  master_complaint_id TEXT,
  escalation_level INTEGER NOT NULL DEFAULT 0,
  is_fake INTEGER NOT NULL DEFAULT 0,
  unconfirmed_auto_resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS complaint_media (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK(media_type IN ('image','voice')),
  data_url TEXT NOT NULL,
  transcript TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS complaint_supports (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(complaint_id, user_id)
);

CREATE TABLE IF NOT EXISTS complaint_events (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  actor_id TEXT,
  event_type TEXT NOT NULL,
  message_key TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proofs (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL,
  photo_data_url TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  distance_meters DOUBLE PRECISION NOT NULL,
  captured_at TEXT NOT NULL,
  device_info TEXT,
  ai_advisory_verdict TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tankers (
  id TEXT PRIMARY KEY,
  registration_no TEXT UNIQUE NOT NULL,
  driver_name TEXT NOT NULL,
  driver_phone TEXT NOT NULL,
  capacity_litres INTEGER NOT NULL,
  depot_lat DOUBLE PRECISION NOT NULL,
  depot_lng DOUBLE PRECISION NOT NULL,
  current_lat DOUBLE PRECISION NOT NULL,
  current_lng DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('available','on_trip','maintenance'))
);

CREATE TABLE IF NOT EXISTS tanker_trips (
  id TEXT PRIMARY KEY,
  trip_code TEXT UNIQUE NOT NULL,
  tanker_id TEXT NOT NULL REFERENCES tankers(id),
  total_litres INTEGER NOT NULL,
  is_batched INTEGER NOT NULL DEFAULT 0,
  stops_count INTEGER NOT NULL DEFAULT 1,
  estimated_distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tanker_orders (
  id TEXT PRIMARY KEY,
  order_code TEXT UNIQUE NOT NULL,
  citizen_id TEXT NOT NULL REFERENCES users(id),
  citizen_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  ward_id TEXT REFERENCES wards(id),
  quantity_litres INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  urgency TEXT NOT NULL CHECK(urgency IN ('normal','urgent','emergency')),
  preferred_slot TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  address TEXT NOT NULL,
  landmark TEXT,
  floor_notes TEXT,
  payment_mode TEXT NOT NULL DEFAULT 'free_municipal',
  amount_inr INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  trip_id TEXT REFERENCES tanker_trips(id),
  stop_sequence INTEGER,
  eta_minutes INTEGER,
  delivery_otp TEXT NOT NULL,
  delivery_proof_url TEXT,
  batched_neighbors_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS water_crisis_scores (
  id TEXT PRIMARY KEY,
  ward_id TEXT UNIQUE NOT NULL REFERENCES wards(id),
  wci DOUBLE PRECISION NOT NULL,
  level TEXT NOT NULL,
  complaints_30d INTEGER NOT NULL,
  tanker_demand_30d INTEGER NOT NULL,
  rainfall_deficit_pct DOUBLE PRECISION NOT NULL,
  groundwater_depth_m DOUBLE PRECISION NOT NULL,
  trend TEXT NOT NULL DEFAULT 'stable',
  top_issue TEXT NOT NULL,
  computed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS helplines (
  id TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  category TEXT NOT NULL,
  name_key TEXT NOT NULL,
  name_en TEXT NOT NULL,
  number TEXT NOT NULL,
  is_24x7 INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS badges (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  track TEXT NOT NULL,
  tier TEXT NOT NULL CHECK(tier IN ('bronze','silver','gold','diamond')),
  name_key TEXT NOT NULL,
  threshold INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_complaints_status_ward ON complaints(status, ward_id);
CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON complaints(citizen_id);
CREATE INDEX IF NOT EXISTS idx_complaints_worker ON complaints(assigned_worker_id);
CREATE INDEX IF NOT EXISTS idx_tanker_orders_citizen ON tanker_orders(citizen_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked);

-- Haversine distance helper (meters) without requiring PostGIS
CREATE OR REPLACE FUNCTION haversine_meters(lat1 DOUBLE PRECISION, lng1 DOUBLE PRECISION, lat2 DOUBLE PRECISION, lng2 DOUBLE PRECISION)
RETURNS DOUBLE PRECISION AS $$
  SELECT 6371000 * 2 * ASIN(SQRT(
    POWER(SIN(RADIANS(lat2 - lat1) / 2), 2) +
    COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * POWER(SIN(RADIANS(lng2 - lng1) / 2), 2)
  ));
$$ LANGUAGE SQL IMMUTABLE;

-- Integrity trigger: prevent moving a complaint to resolved/closed without a proof row
CREATE OR REPLACE FUNCTION enforce_proof_before_close() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IN ('resolved', 'closed') AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.unconfirmed_auto_resolved = 0 AND NOT EXISTS (
      SELECT 1 FROM proofs p WHERE p.complaint_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'proof_required_before_close';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_proof_before_close ON complaints;
CREATE TRIGGER trg_enforce_proof_before_close
  BEFORE UPDATE ON complaints
  FOR EACH ROW EXECUTE FUNCTION enforce_proof_before_close();
