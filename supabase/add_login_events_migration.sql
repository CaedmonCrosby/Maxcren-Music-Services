-- Login events table for IP-based new-login alerts
CREATE TABLE IF NOT EXISTS public.login_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  ip_address TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_login_events_user_ip ON public.login_events(user_id, ip_address);

ALTER TABLE public.login_events ENABLE ROW LEVEL SECURITY;

-- Users can only view their own events; service role bypasses RLS
CREATE POLICY "Users can view own login events"
  ON public.login_events FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
