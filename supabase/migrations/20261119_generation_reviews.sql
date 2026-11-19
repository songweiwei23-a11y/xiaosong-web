BEGIN;

CREATE TABLE IF NOT EXISTS public.generation_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_task_id uuid NOT NULL REFERENCES public.generation_tasks(id) ON DELETE CASCADE,
  source_version integer NOT NULL CHECK (source_version > 0),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id text,
  task_type text NOT NULL,
  source_result text NOT NULL CHECK (length(btrim(source_result)) > 0),
  source_material text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed')),
  issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text,
  error_code text,
  error_message text,
  run_token uuid,
  heartbeat_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE(generation_task_id, source_version)
);

CREATE INDEX IF NOT EXISTS generation_reviews_queue_idx
  ON public.generation_reviews(status, heartbeat_at, updated_at)
  WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS generation_reviews_task_idx
  ON public.generation_reviews(generation_task_id, source_version DESC);

ALTER TABLE public.generation_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.generation_reviews FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.generation_reviews TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
