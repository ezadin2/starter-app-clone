/** Statuses after which a request no longer holds the item. */
const CLOSED = new Set(["cancelled", "canceled", "declined", "rejected", "completed", "expired"]);

type BookingLike = Record<string, unknown>;

/** Owners can act only after admin screening forwards the request. */
export function isPendingOwnerRequest(booking: BookingLike): boolean {
  return booking["status"] === "pending_owner_approval";
}

function str(b: BookingLike, ...keys: string[]): string {
  for (const k of keys) {
    const v = b[k];
    if (typeof v === "string" && v) return v;
  }
  return "";
}

/** The renter's own open request for this listing, if any (PUB-08: no duplicate requests). */
export function findOpenRequest(bookings: BookingLike[], listingId: string): BookingLike | undefined {
  return bookings.find((b) => {
    const id = str(b, "listing_id", "listingId") || str((b["listing"] ?? {}) as BookingLike, "id");
    const status = str(b, "status").toLowerCase();
    return id === listingId && !CLOSED.has(status);
  });
}

/** True when [start, end] (inclusive ISO dates) touches any reserved range (PUB-10). */
export function overlapsReserved(ranges: { startDate: string; endDate: string }[], start: string, end: string): boolean {
  if (!start || !end) return false;
  return ranges.some((r) => r.startDate.slice(0, 10) <= end && r.endDate.slice(0, 10) >= start);
}
