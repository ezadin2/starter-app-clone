import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }), limit: async () => ({ data: [] }) }) }) }) },
}));
import {
  agreementRef,
  buildAutomatedAgreementTerms,
  buildVerificationUrl,
  ensureAutomatedAgreement,
  parseAgreementDetails,
} from "./agreements";
import { api } from "./api-client";

describe("automated rental agreements", () => {
  it("populates all required template fields with actual booking data and no placeholders", () => {
    const terms = buildAutomatedAgreementTerms({
      agreementId: "FR-12345678",
      agreementDate: "2026-11-27T10:00:00Z",
      ownerName: "Abebe Bikila",
      renterName: "Tigist Assefa",
      rentalItemName: "Toyota RAV4 2024",
      rentalDescription: "Bole, Addis Ababa",
      startDate: "2026-12-01",
      endDate: "2026-12-06",
      rentalPrice: 25000,
      paymentReference: "CHAPA-TX-9981",
    });

    expect(terms).toContain("RENTAL AGREEMENT");
    expect(terms).toContain("Agreement ID: FR-12345678");
    expect(terms).toContain("Owner Full Name: Abebe Bikila");
    expect(terms).toContain("Renter Full Name: Tigist Assefa");
    expect(terms).toContain("Rental Item or Property: Toyota RAV4 2024");
    expect(terms).toContain("Rental Duration: 5 days");
    expect(terms).toContain("Payment Status: Paid");
    expect(terms).toContain("Payment Reference: CHAPA-TX-9981");
    expect(terms).not.toContain("[");
  });

  it("parses public verification fields from agreement terms", () => {
    const terms = buildAutomatedAgreementTerms({
      agreementId: "FR-AABBCCDD",
      agreementDate: "2026-11-27T10:00:00Z",
      ownerName: "Dawit Mekonnen",
      renterName: "Sara Tadesse",
      rentalItemName: "2BR Apartment in Kazanchis",
      rentalDescription: "Furnished apartment",
      startDate: "2026-12-10",
      endDate: "2026-12-13",
      rentalPrice: 18000,
      paymentReference: "PAY-771",
    });

    const parsed = parseAgreementDetails(terms);
    expect(parsed.ownerName).toBe("Dawit Mekonnen");
    expect(parsed.renterName).toBe("Sara Tadesse");
    expect(parsed.rentalItemName).toBe("2BR Apartment in Kazanchis");
    expect(parsed.duration).toBe("3 days");
    expect(parsed.paymentStatus).toBe("Paid");
  });

  it("builds a permanent /verify-agreement/:id URL", () => {
    const url = buildVerificationUrl("9f8e7d6c-1111-2222-3333-444455556666");
    expect(url).toContain("/verify-agreement/9f8e7d6c-1111-2222-3333-444455556666");
    expect(agreementRef("9f8e7d6c-1111-2222-3333-444455556666")).toBe("FR-9F8E7D6C");
  });

  it("is idempotent and does not create duplicate agreements for the same booking", async () => {
    const createSpy = vi.spyOn(api, "createAgreement").mockResolvedValue({ id: "new-ag-id" });
    const existing = { id: "existing-ag-1", booking_id: "booking-123", status: "accepted", terms: "RENTAL AGREEMENT" };

    const res = await ensureAutomatedAgreement({
      booking: { id: "booking-123", listing_id: "list-1", renter_id: "renter-1" },
      existingAgreements: [existing],
    });

    expect(res.created).toBe(false);
    expect(res.agreement.id).toBe("existing-ag-1");
    expect(createSpy).not.toHaveBeenCalled();
    createSpy.mockRestore();
  });

  it("looks up a missing renter ID and sends it when saving the agreement", async () => {
    const createSpy = vi.spyOn(api, "createAgreement").mockResolvedValue({ id: "11111111-2222-3333-4444-555555555555" });
    const handoverSpy = vi.spyOn(api, "getHandoverRecords").mockResolvedValue([{ renter_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }]);
    const updateSpy = vi.spyOn(api, "updateAgreement").mockResolvedValue({ id: "11111111-2222-3333-4444-555555555555", status: "accepted" });

    await ensureAutomatedAgreement({
      booking: { id: "7dd50a19-aa1b-4fa4-8979-9f2ae4dc0c46", listing_id: "list-1", renter_display_name: "Ezadin", base_amount: 7500, duration_units: 3, duration_unit: "day" },
      existingAgreements: [],
    });

    const payload = createSpy.mock.calls[0]?.[0];
    expect(payload?.renterId).toBe("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    expect(payload?.terms).toContain("Renter Full Name: Ezadin");
    expect(payload?.terms).toContain("Total Rental Price: ETB 7,500");
    expect(payload?.terms).toContain("Rental Duration: 3 days");
    expect(updateSpy).toHaveBeenCalledWith("11111111-2222-3333-4444-555555555555", expect.objectContaining({ status: "shared" }));
    createSpy.mockRestore();
    updateSpy.mockRestore();
    handoverSpy.mockRestore();
  });

  it("moves an existing draft agreement past draft so the renter can see it", async () => {
    const updateSpy = vi.spyOn(api, "updateAgreement").mockResolvedValue({ id: "c36441e2-450d-458b-ae47-656b91df9d3a", status: "shared" });
    const createSpy = vi.spyOn(api, "createAgreement");
    await ensureAutomatedAgreement({
      booking: { id: "booking-9", listing_id: "l-1", renter_id: "r-1" },
      existingAgreements: [{ id: "c36441e2-450d-458b-ae47-656b91df9d3a", booking_id: "booking-9", status: "draft", terms: "Agreement ID: FR-AAAAAAAA" } as any],
    });
    expect(createSpy).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledWith("c36441e2-450d-458b-ae47-656b91df9d3a", expect.objectContaining({ status: "shared", terms: "Agreement ID: FR-C36441E2" }));
    updateSpy.mockRestore(); createSpy.mockRestore();
  });

  it("does not send the agreement when the renter cannot be found", async () => {
    const createSpy = vi.spyOn(api, "createAgreement").mockResolvedValue({ id: "x" });
    const h = vi.spyOn(api, "getHandoverRecords").mockResolvedValue([]);
    const m = vi.spyOn(api, "getBookingMessages").mockResolvedValue([]);
    await expect(ensureAutomatedAgreement({ booking: { id: "b-1", listing_id: "l-1" }, existingAgreements: [] })).rejects.toThrow();
    expect(createSpy).not.toHaveBeenCalled();
    createSpy.mockRestore(); h.mockRestore(); m.mockRestore();
  });
});