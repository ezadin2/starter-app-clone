-- Migration: 0005_owner_listing_governance.sql
-- Target System: Asset Listing & Owner Governance Subsystem (Phase 02)

-- 1. Alter listings table with specifications, change_request_pending and updated status check
ALTER TABLE public.listings
ADD COLUMN IF NOT EXISTS specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS change_request_pending BOOLEAN NOT NULL DEFAULT false;

-- Update status constraint to include 'archived'
DO $$
BEGIN
  ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_status_check;
  ALTER TABLE public.listings ADD CONSTRAINT listings_status_check
      CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'archived'));
END $$;

CREATE INDEX IF NOT EXISTS idx_listings_specifications ON public.listings USING gin (specifications);
CREATE INDEX IF NOT EXISTS idx_listings_available ON public.listings(available);

-- 2. Create listing_change_requests table
CREATE TABLE IF NOT EXISTS public.listing_change_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    requested_changes JSONB NOT NULL,
    admin_feedback TEXT,
    reviewed_by UUID REFERENCES public.profiles(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_change_requests_listing ON public.listing_change_requests(listing_id);
CREATE INDEX IF NOT EXISTS idx_change_requests_status ON public.listing_change_requests(status);
CREATE INDEX IF NOT EXISTS idx_change_requests_owner ON public.listing_change_requests(owner_id);

-- Enforce a single pending change request per listing at database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_pending_change_request 
ON public.listing_change_requests(listing_id) 
WHERE status = 'pending';

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.listing_change_requests ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'listing_change_requests' AND policyname = 'own change requests read'
  ) THEN
    CREATE POLICY "own change requests read" ON public.listing_change_requests
      FOR SELECT TO authenticated
      USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'listing_change_requests' AND policyname = 'owner insert change requests'
  ) THEN
    CREATE POLICY "owner insert change requests" ON public.listing_change_requests
      FOR INSERT TO authenticated
      WITH CHECK (owner_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'listing_change_requests' AND policyname = 'admin review change requests'
  ) THEN
    CREATE POLICY "admin review change requests" ON public.listing_change_requests
      FOR UPDATE TO authenticated
      USING (public.has_role(auth.uid(), 'admin'));
  END IF;
END $$;

-- 5. Role Grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faydarent_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.listing_change_requests TO faydarent_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON public.listing_change_requests TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE ON public.listing_change_requests TO authenticated;
  END IF;
END $$;
