-- Migration: 0003_add_verification_token.sql
-- Purpose: Add verification_token to agreements table for privacy-preserving, backward-compatible QR verification
-- Target Table: public.agreements

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'agreements' 
      AND column_name = 'verification_token'
  ) THEN
    ALTER TABLE public.agreements ADD COLUMN verification_token text;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS agreements_verification_token_idx 
ON public.agreements (verification_token) 
WHERE verification_token IS NOT NULL;
