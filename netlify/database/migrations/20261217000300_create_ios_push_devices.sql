CREATE TABLE IF NOT EXISTS ios_push_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_token TEXT NOT NULL UNIQUE,
  device_name VARCHAR(120) NOT NULL DEFAULT 'iPhone',
  environment VARCHAR(16) NOT NULL DEFAULT 'production' CHECK (environment IN ('sandbox', 'production')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ios_push_devices_user_updated_idx
  ON ios_push_devices(user_id, updated_at DESC);
