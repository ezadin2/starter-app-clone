import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { HOSTED_API_URL } from "@/lib/api-client";
import { agreementRef, parseAgreementDetails } from "@/lib/agreements";
import type { Database } from "@/types/supabase";

export interface AgreementCheck {
  id: string;
  ref: string;
  status: string;
  ownerName: string;
  renterName: string;
  listing: string;
  city: string;
  startDate: string;
  endDate: string;
  duration: string;
  rentalPrice: string;
  createdAt: string;
  sharedAt: string | null;
  acceptedAt: string | null;
  verifiedAt: string;
}

type Raw = Record<string, unknown>;
const pick = (o: Raw | undefined, ...keys: string[]): string | null => {
  for (const k of keys) {
    const v = o?.[k];
    if (typeof v === "string" && v) return v;
  }
  return null;
};

function toAgreementCheck(a: Raw, fallbackId: string): AgreementCheck | null {
  const id = pick(a, "id", "agreement_id") ?? fallbackId;
  const status = (pick(a, "status", "agreement_status") ?? "").toLowerCase();
  if (!status || status === "draft") return null;

  const terms = pick(a, "terms") ?? "";
  const parsed = parseAgreementDetails(terms);
  const listing = (a["listing"] ?? a["listings"]) as Raw | undefined;

  return {
    id,
    ref: agreementRef(id),
    status,
    ownerName: pick(a, "owner_name", "ownerName") ?? parsed.ownerName,
    renterName: pick(a, "renter_name", "renterName") ?? parsed.renterName,
    listing: pick(listing, "title") ?? pick(a, "rental_item_name", "listing_title", "listingTitle") ?? parsed.rentalItemName,
    city: pick(listing, "city") ?? pick(a, "city") ?? "",
    startDate: pick(a, "rental_start_date", "start_date", "startDate") ?? parsed.startDate,
    endDate: pick(a, "rental_end_date", "end_date", "endDate") ?? parsed.endDate,
    duration: pick(a, "rental_duration", "duration") ?? parsed.duration,
    rentalPrice: pick(a, "rental_price") ?? parsed.rentalPrice,
    createdAt: pick(a, "created_at", "createdAt") ?? "",
    sharedAt: pick(a, "shared_at", "sharedAt"),
    acceptedAt: pick(a, "accepted_at", "acceptedAt"),
    verifiedAt: new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
  };
}


const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function lookupFromSupabase(id: string): Promise<Raw | null> {
  if (!UUID_RE.test(id)) return null;

  const url =
    process.env["SUPABASE_URL"] ??
    process.env["VITE_SUPABASE_URL"] ??
    import.meta.env["VITE_SUPABASE_URL"];

  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (!url || !key) return null;

  const supabasePublic = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);

        if (
          key.startsWith("sb_") &&
          h.get("Authorization") === `Bearer ${key}`
        ) {
          h.delete("Authorization");
        }

        h.set("apikey", key);

        return fetch(input, { ...init, headers: h });
      },
    },
  });

  const { data, error } = await (supabasePublic.rpc as any)(
    "verify_agreement_public",
    { p_id: id }
  );

  if (error || !Array.isArray(data) || !data[0]) {
    console.error("Supabase agreement verification failed:", error);
    return null;
  }

  const row = data[0] as Raw;

  return {
    ...row,
    city: row["listing_city"] ?? "",
  };
}

export const verifyAgreement = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z.object({ id: z.string().min(8).max(200) }).parse(input)
  )
  .handler(async ({ data }): Promise<AgreementCheck | null> => {
    const sbRow = await lookupFromSupabase(data.id);

    return sbRow ? toAgreementCheck(sbRow, data.id) : null;
  });

export { agreementRef };
