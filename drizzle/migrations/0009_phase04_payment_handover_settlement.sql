-- Migration 0009: Phase 04 - Payment Integration, Handover Evidence, Disputes and Settlement

-- 1. Extend bookings table for handover passcode, check-in/out timestamps, disputes and payout status
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS check_in_passcode_hash TEXT,
  ADD COLUMN IF NOT EXISTS check_in_passcode_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS passcode_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS passcode_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS check_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS check_out_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS return_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispute_period_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispute_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS dispute_raised_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT 'not_eligible',
  ADD COLUMN IF NOT EXISTS deposit_status TEXT NOT NULL DEFAULT 'none';

DO $$
BEGIN
  ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_dispute_status_check;
  ALTER TABLE public.bookings ADD CONSTRAINT bookings_dispute_status_check
    CHECK (dispute_status IN ('none', 'opened', 'in_review', 'resolved', 'dismissed'));

  ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_payout_status_check;
  ALTER TABLE public.bookings ADD CONSTRAINT bookings_payout_status_check
    CHECK (payout_status IN ('not_eligible', 'eligible', 'pending', 'processing', 'transferred', 'failed', 'reversed', 'on_hold'));

  ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_deposit_status_check;
  ALTER TABLE public.bookings ADD CONSTRAINT bookings_deposit_status_check
    CHECK (deposit_status IN ('none', 'held', 'refund_pending', 'refund_eligible', 'refunded', 'disputed', 'partially_retained'));
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- 2. Extend payments table for Chapa and provider transaction details
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS chapa_response JSONB,
  ADD COLUMN IF NOT EXISTS raw_webhook_payload JSONB,
  ADD COLUMN IF NOT EXISTS webhook_received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

DO $$
BEGIN
  ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_idempotency_key_uniq;
  ALTER TABLE public.payments ADD CONSTRAINT payments_idempotency_key_uniq UNIQUE (idempotency_key);
  ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_method_check;
  ALTER TABLE public.payments ADD CONSTRAINT payments_method_check CHECK (method IN ('cash', 'bank_transfer', 'telebirr', 'chapa', 'other'));
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- 3. Create digital handover records table
CREATE TABLE IF NOT EXISTS public.handover_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  stage TEXT NOT NULL CHECK (stage IN ('check_in', 'check_out')),
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  odometer_reading INTEGER,
  fuel_level_percent INTEGER,
  condition_notes TEXT NOT NULL DEFAULT '',
  checklist_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  photo_urls TEXT[] NOT NULL DEFAULT '{}',
  passcode_verified BOOLEAN NOT NULL DEFAULT false,
  damage_reported BOOLEAN NOT NULL DEFAULT false,
  damage_description TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'acknowledged', 'disputed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_handover_booking_stage ON public.handover_records(booking_id, stage);

GRANT SELECT, INSERT, UPDATE ON public.handover_records TO authenticated;
GRANT ALL ON public.handover_records TO service_role;
ALTER TABLE public.handover_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "handover participants read" ON public.handover_records;
CREATE POLICY "handover participants read" ON public.handover_records FOR SELECT TO authenticated
  USING (
    recorded_by = auth.uid()
    OR confirmed_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND (b.owner_id = auth.uid() OR b.renter_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "handover participants create" ON public.handover_records;
CREATE POLICY "handover participants create" ON public.handover_records FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND (b.owner_id = auth.uid() OR b.renter_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "handover participants update" ON public.handover_records;
CREATE POLICY "handover participants update" ON public.handover_records FOR UPDATE TO authenticated
  USING (
    recorded_by = auth.uid()
    OR confirmed_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND (b.owner_id = auth.uid() OR b.renter_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin')
  );

-- 4. Create payout records table (Protected accounting & settlement)
CREATE TABLE IF NOT EXISTS public.payout_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'ETB',
  status TEXT NOT NULL DEFAULT 'not_eligible' CHECK (status IN ('not_eligible', 'eligible', 'pending', 'processing', 'transferred', 'failed', 'reversed', 'on_hold')),
  payout_method TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (payout_method IN ('bank_transfer', 'telebirr', 'cbe_birr')),
  account_bank_name TEXT NOT NULL DEFAULT '',
  account_holder_name TEXT NOT NULL DEFAULT '',
  account_number_masked TEXT NOT NULL DEFAULT '',
  account_details_encrypted TEXT,
  idempotency_key TEXT UNIQUE,
  provider_tx_reference TEXT,
  eligible_at TIMESTAMPTZ,
  transferred_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payout_booking_owner ON public.payout_records(booking_id, owner_id);

GRANT SELECT ON public.payout_records TO authenticated;
GRANT ALL ON public.payout_records TO service_role;
ALTER TABLE public.payout_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payout owner read" ON public.payout_records;
CREATE POLICY "payout owner read" ON public.payout_records FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 5. Create owner payout methods table
CREATE TABLE IF NOT EXISTS public.owner_payout_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  bank_name TEXT NOT NULL,
  account_holder_name TEXT NOT NULL,
  account_number_masked TEXT NOT NULL,
  encrypted_account_number TEXT NOT NULL,
  payout_method TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (payout_method IN ('bank_transfer', 'telebirr', 'cbe_birr')),
  is_default BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_owner_payout_methods ON public.owner_payout_methods(owner_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_payout_methods TO authenticated;
GRANT ALL ON public.owner_payout_methods TO service_role;
ALTER TABLE public.owner_payout_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner payout methods self" ON public.owner_payout_methods;
CREATE POLICY "owner payout methods self" ON public.owner_payout_methods FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 6. Update booking_guard() trigger to permit check-in, check-out, and dispute transitions
CREATE OR REPLACE FUNCTION public.booking_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l public.listings;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO l FROM public.listings WHERE id = NEW.listing_id;
    IF l.id IS NULL OR l.status <> 'approved' OR NOT l.available THEN
      RAISE EXCEPTION 'This listing is not available for booking';
    END IF;
    IF l.owner_id = NEW.renter_id THEN
      RAISE EXCEPTION 'You cannot book your own listing';
    END IF;
    IF NEW.end_date < NEW.start_date THEN
      RAISE EXCEPTION 'End date must be after start date';
    END IF;
    IF NEW.start_date < current_date THEN
      RAISE EXCEPTION 'Start date cannot be in the past';
    END IF;

    NEW.owner_id := l.owner_id;

    IF NEW.status IS NULL OR NEW.status = '' OR NEW.status = 'pending' THEN
      NEW.status := 'pending_admin_review';
    END IF;
    NEW.owner_note := coalesce(NEW.owner_note, '');

    IF l.price_unit = 'day' THEN
      NEW.units := (NEW.end_date - NEW.start_date) + 1;
    ELSE
      NEW.units := greatest(NEW.units, l.min_term);
    END IF;

    NEW.total := NEW.units * l.price;
    SELECT coalesce(nullif(full_name,''), NEW.renter_name) INTO NEW.renter_name FROM public.profiles WHERE id = NEW.renter_id;
  ELSE
    -- UPDATE branch
    IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN
      IF NEW.listing_id <> OLD.listing_id OR NEW.renter_id <> OLD.renter_id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.total <> OLD.total
         OR NEW.start_date <> OLD.start_date OR NEW.end_date <> OLD.end_date THEN
        RAISE EXCEPTION 'Not allowed';
      END IF;

      -- Renter transitions
      IF auth.uid() = OLD.renter_id AND auth.uid() IS DISTINCT FROM OLD.owner_id THEN
        IF NEW.status <> OLD.status AND NOT (
          (NEW.status = 'cancelled' AND OLD.status IN (
            'pending',
            'pending_admin_review',
            'pending_owner_approval',
            'accepted_awaiting_payment',
            'payment_submitted',
            'payment_rejected',
            'confirmed',
            'approved'
          ))
          OR
          (NEW.status = 'disputed' AND OLD.status IN ('active', 'completed', 'confirmed'))
        ) THEN
          RAISE EXCEPTION 'Renters can only cancel an eligible request or dispute an active rental';
        END IF;
        NEW.owner_note := OLD.owner_note;
      END IF;

      -- Owner transitions
      IF auth.uid() = OLD.owner_id THEN
        IF NEW.status <> OLD.status THEN
          IF NOT (
            -- Owner accepts or declines from pending_owner_approval or legacy pending
            (OLD.status IN ('pending', 'pending_owner_approval') AND NEW.status IN ('accepted_awaiting_payment', 'declined_by_owner', 'approved', 'declined'))
            OR
            -- Check-in (confirmed -> active)
            (OLD.status = 'confirmed' AND NEW.status = 'active')
            OR
            -- Check-out (active -> completed)
            (OLD.status = 'active' AND NEW.status = 'completed')
            OR
            -- Owner opens dispute
            (OLD.status IN ('active', 'completed', 'confirmed') AND NEW.status = 'disputed')
            OR
            -- Legacy completion from approved
            (OLD.status IN ('confirmed', 'active', 'approved') AND NEW.status = 'completed')
          ) THEN
            RAISE EXCEPTION 'Invalid status change';
          END IF;
        END IF;
      END IF;
    END IF;

    -- Overlap prevention check when booking is confirmed or active
    IF NEW.status IN ('approved', 'confirmed', 'active') AND OLD.status NOT IN ('approved', 'confirmed', 'active') AND NEW.kind = 'rental' THEN
      IF EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.listing_id = NEW.listing_id
          AND b.id <> NEW.id
          AND b.kind = 'rental'
          AND b.status IN ('accepted_awaiting_payment', 'payment_submitted', 'confirmed', 'active', 'approved', 'completed')
          AND daterange(b.start_date, b.end_date, '[]') && daterange(NEW.start_date, NEW.end_date, '[]')
      ) THEN
        RAISE EXCEPTION 'These dates overlap another accepted rental for this listing';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END $$;
