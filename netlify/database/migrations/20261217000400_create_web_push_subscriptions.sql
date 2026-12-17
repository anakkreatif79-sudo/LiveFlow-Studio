-- Universal Web Push subscriptions for Android, iOS Home Screen web apps, and desktop browsers.
CREATE TABLE IF NOT EXISTS web_push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS web_push_subscriptions_user_updated_idx
  ON web_push_subscriptions(user_id, updated_at DESC);

UPDATE workspaces
SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
  'webPushEnabled', false,
  'webPushEvents', jsonb_build_object('comment', false, 'gift', true, 'follow', true, 'share', true, 'like', false, 'join', false)
);
