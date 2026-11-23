-- Migration: 0004_fayda_identity_core.sql
-- Target System: Identity Verification Subsystem (VeriFayda 2.0 / MOSIP eSignet)

-- 1. Create fayda_identities table
CREATE TABLE IF NOT EXISTS public.fayda_identities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    fayda_sub_hash TEXT NOT NULL,
    hmac_version INTEGER NOT NULL DEFAULT 1,
    fayda_legal_name TEXT NOT NULL,
    fayda_gender TEXT,
    fayda_birthdate TEXT,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    status TEXT NOT NULL DEFAULT 'verified'
        CHECK (status IN ('verified', 'revoked', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uq_fayda_identities_profile_id UNIQUE (profile_id),
    CONSTRAINT uq_fayda_identities_sub_hash UNIQUE (fayda_sub_hash)
);

CREATE INDEX IF NOT EXISTS idx_fayda_identities_profile ON public.fayda_identities(profile_id);
CREATE INDEX IF NOT EXISTS idx_fayda_identities_sub_hash ON public.fayda_identities(fayda_sub_hash);

-- 2. Create fayda_verification_transactions table
CREATE TABLE IF NOT EXISTS public.fayda_verification_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    state TEXT NOT NULL UNIQUE,
    nonce TEXT NOT NULL,
    code_verifier TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'expired', 'failed')),
    error_code TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_fayda_tx_state ON public.fayda_verification_transactions(state);
CREATE INDEX IF NOT EXISTS idx_fayda_tx_profile_status ON public.fayda_verification_transactions(profile_id, status);

-- 3. Update verification_status check constraint on profiles to include 'revoked'
DO $$
BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_verification_status_check;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_verification_status_check
      CHECK (verification_status IN ('not_verified', 'pending', 'verified', 'failed', 'revoked'));
END $$;

-- 4. Enable RLS
ALTER TABLE public.fayda_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fayda_verification_transactions ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fayda_identities' AND policyname = 'own fayda identity read'
  ) THEN
    CREATE POLICY "own fayda identity read" ON public.fayda_identities
      FOR SELECT TO authenticated
      USING (profile_id = auth.uid());
  END IF;
END $$;

-- 6. Role Permissions
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faydarent_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.fayda_identities TO faydarent_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.fayda_verification_transactions TO faydarent_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON public.fayda_identities TO service_role;
    GRANT ALL ON public.fayda_verification_transactions TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT ON public.fayda_identities TO authenticated;
  END IF;
END $$;
