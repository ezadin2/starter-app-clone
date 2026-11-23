-- Migration 0008: Align database triggers and RLS policies with Phase 03 Admin-Controlled rental workflow

-- 1. Update public.booking_guard() to support decoupled statuses and prevent premature status overrides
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

    -- Ensure initial status defaults to pending_admin_review in admin-controlled flow
    IF NEW.status IS NULL OR NEW.status = '' OR NEW.status = 'pending' THEN
      NEW.status := 'pending_admin_review';
    END IF;
    NEW.owner_note := coalesce(NEW.owner_note, '');

    IF l.price_unit = 'day' THEN
      NEW.units := (NEW.end_date - NEW.start_date) + 1;
    ELSE
      NEW.units := greatest(NEW.units, l.min_term);
    END IF;

    -- Authoritative server pricing calculation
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
          NEW.status = 'cancelled' AND OLD.status IN (
            'pending',
            'pending_admin_review',
            'pending_owner_approval',
            'accepted_awaiting_payment',
            'payment_submitted',
            'payment_rejected',
            'confirmed',
            'approved'
          )
        ) THEN
          RAISE EXCEPTION 'Renters can only cancel an active, pending, or awaiting payment request';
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
            -- Owner completes from confirmed, active, or approved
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

-- 2. Update public.booking_notify() to eliminate direct owner notifications on insertion
CREATE OR REPLACE FUNCTION public.booking_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text;
BEGIN
  SELECT title INTO t FROM public.listings WHERE id = NEW.listing_id;
  IF TG_OP = 'INSERT' THEN
    -- Admin-controlled workflow: DO NOT notify owner on insert. Owner should only be notified when admin approves.
    NULL;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'cancelled' THEN
      PERFORM public.notify(NEW.owner_id, 'Request cancelled', coalesce(t,'Listing') || ' — cancelled by renter', '/owner');
    ELSIF NEW.status IN ('declined_by_owner', 'declined') THEN
      PERFORM public.notify(NEW.renter_id, 'Rental Request Declined', coalesce(t,'Listing') || CASE WHEN NEW.owner_note <> '' THEN ' — ' || NEW.owner_note ELSE '' END, '/renter');
    ELSIF NEW.status IN ('accepted_awaiting_payment', 'approved') THEN
      PERFORM public.notify(NEW.renter_id, 'Rental Request Accepted', coalesce(t,'Listing') || ' — owner accepted. Please complete payment.', '/renter');
    ELSIF NEW.status = 'confirmed' THEN
      PERFORM public.notify(NEW.renter_id, 'Payment Verified', coalesce(t,'Listing') || ' — your booking is confirmed.', '/renter');
      PERFORM public.notify(NEW.owner_id, 'Payment Received & Verified', coalesce(t,'Listing') || ' — payment confirmed. Ready for handover.', '/owner');
    END IF;

    IF public.has_role(auth.uid(),'admin') AND auth.uid() NOT IN (NEW.owner_id, NEW.renter_id) THEN
      PERFORM public.log_audit('booking.' || NEW.status, 'booking', NEW.id::text, '{}'::jsonb);
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- 3. Update public.payment_guard() and payments table RLS policies
CREATE OR REPLACE FUNCTION public.payment_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings; r numeric;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = NEW.booking_id;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  -- Allow admin, owner, or renter (who is paying)
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') AND b.owner_id <> auth.uid() AND b.renter_id <> auth.uid() THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF b.status NOT IN ('accepted_awaiting_payment', 'payment_submitted', 'payment_rejected', 'confirmed', 'active', 'approved', 'completed') THEN
    RAISE EXCEPTION 'Payments can only be recorded for accepted rentals';
  END IF;
  SELECT commission_rate INTO r FROM public.platform_settings WHERE id = 1;
  NEW.owner_id := b.owner_id;
  NEW.renter_id := b.renter_id;
  NEW.commission_rate := coalesce(r, 3);
  NEW.commission_amount := round(NEW.amount * NEW.commission_rate / 100, 2);
  NEW.recorded_by := coalesce(auth.uid(), b.renter_id);
  IF public.has_role(auth.uid(),'admin') THEN
    PERFORM public.log_audit('payment.record', 'payment', NEW.id::text, jsonb_build_object('amount', NEW.amount));
  END IF;
  RETURN NEW;
END $$;

DROP POLICY IF EXISTS "owner or admin records payment" ON public.payments;
CREATE POLICY "parties or admin records payment" ON public.payments FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid() OR renter_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "payment parties read" ON public.payments;
CREATE POLICY "payment parties read" ON public.payments FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR renter_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

-- 4. Update agreement_guard() to allow drafting agreements for accepted/confirmed rentals
CREATE OR REPLACE FUNCTION public.agreement_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO b FROM public.bookings WHERE id = NEW.booking_id;
    IF b.id IS NULL OR b.owner_id <> auth.uid() THEN RAISE EXCEPTION 'Not allowed'; END IF;
    IF b.status NOT IN ('accepted_awaiting_payment', 'payment_submitted', 'confirmed', 'active', 'approved', 'completed') THEN
      RAISE EXCEPTION 'Accept the request before drafting an agreement';
    END IF;
    NEW.listing_id := b.listing_id;
    NEW.owner_id := b.owner_id;
    NEW.renter_id := b.renter_id;
    NEW.status := 'draft';
    NEW.shared_at := NULL;
    NEW.accepted_at := NULL;
    RETURN NEW;
  END IF;
  IF OLD.status = 'accepted' AND NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'An accepted agreement cannot be changed';
  END IF;
  IF auth.uid() = OLD.owner_id THEN
    IF NEW.status NOT IN ('draft','shared','cancelled') THEN RAISE EXCEPTION 'Only the renter can accept'; END IF;
    IF NEW.status = 'shared' AND OLD.status <> 'shared' THEN NEW.shared_at := now(); END IF;
  ELSIF auth.uid() = OLD.renter_id THEN
    IF NEW.terms <> OLD.terms THEN RAISE EXCEPTION 'Renters cannot edit agreement terms'; END IF;
    IF NOT (OLD.status = 'shared' AND NEW.status = 'accepted') THEN RAISE EXCEPTION 'You can only accept a shared agreement'; END IF;
    NEW.accepted_at := now();
    NEW.shared_at := OLD.shared_at;
  ELSIF NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN NEW;
END $$;
