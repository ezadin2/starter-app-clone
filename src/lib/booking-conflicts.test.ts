import { describe, expect, it } from "vitest";
import { findOpenRequest, isPendingOwnerRequest, overlapsReserved } from "./booking-conflicts";

describe("isPendingOwnerRequest", () => {
  it("counts requests forwarded to the owner", () => {
    expect(isPendingOwnerRequest({ status: "pending_owner_approval" })).toBe(true);
  });

  it("does not count requests still awaiting admin review", () => {
    expect(isPendingOwnerRequest({ status: "pending_admin_review" })).toBe(false);
    expect(isPendingOwnerRequest({ status: "pending" })).toBe(false);
  });
});

describe("findOpenRequest", () => {
  it("blocks a second request while one is still open for the same item", () => {
    expect(findOpenRequest([{ listing_id: "a", status: "pending_admin_review" }], "a")).toBeTruthy();
  });
  it("allows a new request once the earlier one was cancelled or declined", () => {
    expect(findOpenRequest([{ listingId: "a", status: "cancelled" }, { listing_id: "a", status: "declined" }], "a")).toBeUndefined();
  });
  it("ignores requests for other items", () => {
    expect(findOpenRequest([{ listing_id: "b", status: "pending" }], "a")).toBeUndefined();
  });
});

describe("overlapsReserved", () => {
  const r = [{ startDate: "2026-12-10", endDate: "2026-12-15T00:00:00Z" }];
  it("rejects dates that overlap an existing reservation", () => {
    expect(overlapsReserved(r, "2026-12-14", "2026-12-20")).toBe(true);
    expect(overlapsReserved(r, "2026-12-05", "2026-12-10")).toBe(true);
  });
  it("accepts dates outside every reservation", () => {
    expect(overlapsReserved(r, "2026-12-16", "2026-12-20")).toBe(false);
  });
});
