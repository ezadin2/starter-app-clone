import { supabase } from "@/integrations/supabase/client";

/**
 * Standard HTTP Error class for centralized backend communication.
 */
export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly data?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }

  isNotFound(): boolean {
    return this.status === 404;
  }

  isUnauthorized(): boolean {
    return this.status === 401;
  }

  isForbidden(): boolean {
    return this.status === 403;
  }

  isServerError(): boolean {
    return this.status >= 500;
  }
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  params?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  timeoutMs?: number;
  skipAuth?: boolean;
}

export interface BackendHealthResponse {
  status: "ok" | "degraded";
  timestamp: string;
  uptime: number;
  environment: string;
  version: string;
  database: string;
}

export interface CategoryDto {
  id: string;
  kind: string;
  label: string;
  blurb: string;
  active: boolean;
  sort: number;
}

export const HOSTED_API_URL = "https://myre-app-starter.onrender.com";
export const LOCAL_API_URL = "http://localhost:3000";

/**
 * Local frontends call the local NestJS API directly. Hosted frontends use the
 * same-origin proxy because the API currently allows only localhost origins.
 * SSR calls the hosted API directly. Set VITE_LOCAL_API_URL to the hosted URL
 * when running a local frontend against the hosted backend.
 */
export function getApiBaseUrl(
  location: Pick<Location, "hostname" | "origin"> | null =
    typeof window === "undefined" ? null : window.location,
): string {
  const hostedUrl =
    (typeof import.meta !== "undefined" && import.meta.env?.["VITE_API_URL"]) ||
    (typeof process !== "undefined" && process.env?.["VITE_API_URL"]) ||
    HOSTED_API_URL;
  const localUrl =
    (typeof import.meta !== "undefined" && import.meta.env?.["VITE_LOCAL_API_URL"]) ||
    (typeof process !== "undefined" && process.env?.["VITE_LOCAL_API_URL"]) ||
    LOCAL_API_URL;

  if (location) {
    if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      return localUrl.replace(/\/+$/, "");
    }
    return `${location.origin}/api/backend`;
  }

  return hostedUrl.replace(/\/+$/, "");
}

/**
 * Centralized API Client for FaydaRent Frontend.
 */
export class ApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl ?? getApiBaseUrl();
  }

  /**
   * Retrieves active Supabase Auth access token if session exists.
   * Never transmits service-role keys to client.
   */
  private async getAccessToken(): Promise<string | null> {
    try {
      const { data } = await supabase.auth.getSession();
      return data?.session?.access_token ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Core request dispatcher with automatic auth, timeouts, query formatting, and error handling.
   */
  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const {
      params,
      body,
      timeoutMs = 60000, // Render free tier can take ~50s to wake up
      skipAuth = false,
      headers: customHeaders,
      ...customInit
    } = options;

    // 1. Construct target URL with query params
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${normalizedPath}`);

    if (params) {
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== "") {
          url.searchParams.append(key, String(val));
        }
      });
    }

    // 2. Setup Headers
    const headers = new Headers(customHeaders);
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }

    if (body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    // 3. Attach Supabase Bearer Token if available
    if (!skipAuth && !headers.has("Authorization")) {
      const token = await this.getAccessToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    // 4. Setup Timeout via AbortController
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const init: RequestInit = {
        ...customInit,
        headers,
        signal: controller.signal,
      };
      if (body !== undefined) {
        init.body = JSON.stringify(body);
      }
      const response = await fetch(url.toString(), init);

      clearTimeout(timeoutId);

      // Handle 204 No Content
      if (response.status === 204) {
        return null as T;
      }

      // Handle HTTP error responses (401, 403, 404, 500, etc.)
      if (!response.ok) {
        let errData: unknown;
        let errorMessage = `Request failed with status ${response.status}`;

        try {
          errData = await response.json();
          if (typeof errData === "object" && errData !== null) {
            const maybeMsg = (errData as { message?: string | string[] }).message;
            if (Array.isArray(maybeMsg)) {
              errorMessage = maybeMsg.join(", ");
            } else if (typeof maybeMsg === "string") {
              errorMessage = maybeMsg;
            }
          }
        } catch {
          // Response body was not JSON
          try {
            const text = await response.text();
            if (text) errorMessage = text;
          } catch {
            // Keep default message
          }
        }

        throw new ApiClientError(response.status, errorMessage, errData);
      }

      return (await response.json()) as T;
    } catch (err: unknown) {
      clearTimeout(timeoutId);

      if (err instanceof ApiClientError) {
        throw err;
      }

      if (err instanceof Error && err.name === "AbortError") {
        throw new ApiClientError(408, `Request timed out after ${timeoutMs}ms`);
      }

      const msg = err instanceof Error ? err.message : String(err);
      throw new ApiClientError(0, `Network error: ${msg}`);
    }
  }

  // Convenience HTTP methods
  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "GET" });
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "POST", body });
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "PUT", body });
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "PATCH", body });
  }

  delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "DELETE" });
  }

  // Domain-specific endpoints
  async health(): Promise<BackendHealthResponse> {
    return this.get<BackendHealthResponse>("/api/v1/health", { skipAuth: true });
  }

  async getCategories(): Promise<CategoryDto[]> {
    return this.get<CategoryDto[]>("/api/v1/categories");
  }

  async getListings(params?: Record<string, string | number | boolean | undefined | null>): Promise<any[]> {
    return this.get<any[]>("/api/v1/listings", params ? { params } : {});
  }

  async getListingById(id: string): Promise<any> {
    return this.get<any>(`/api/v1/listings/${id}`);
  }

  async getOwnerListings(): Promise<any[]> {
    return this.get<any[]>("/api/v1/listings/owner");
  }

  async createListing(data: any): Promise<any> {
    return this.post<any>("/api/v1/listings", data);
  }

  async updateListing(id: string, data: any): Promise<any> {
    return this.patch<any>(`/api/v1/listings/${id}`, data);
  }

  async deleteListing(id: string): Promise<{ success: boolean; message?: string }> {
    return this.delete<{ success: boolean; message?: string }>(`/api/v1/listings/${id}`);
  }

  async toggleListingAvailability(id: string, available: boolean): Promise<any> {
    return this.patch<any>(`/api/v1/listings/${id}/availability`, { available });
  }

  async submitListingChangeRequest(id: string, requestedChanges: Record<string, any>): Promise<any> {
    return this.post<any>(`/api/v1/listings/${id}/change-request`, { requestedChanges });
  }

  async getPendingChangeRequests(): Promise<any[]> {
    return this.get<any[]>("/api/v1/listings/change-requests/pending");
  }

  async getListingChangeRequests(listingId: string): Promise<any[]> {
    return this.get<any[]>(`/api/v1/listings/${listingId}/change-requests`);
  }

  async reviewListingChangeRequest(id: string, action: "approve" | "reject", feedback?: string): Promise<any> {
    return this.patch<any>(`/api/v1/listings/change-requests/${id}/review`, { action, feedback });
  }

  async moderateListing(id: string, status: "approved" | "rejected", rejectionReason?: string): Promise<any> {
    return this.patch<any>(`/api/v1/listings/${id}/moderate`, { status, rejectionReason });
  }

  async getFavorites(): Promise<string[]> {
    return this.get<string[]>("/api/v1/favorites");
  }

  async addFavorite(listingId: string): Promise<void> {
    return this.post<void>(`/api/v1/favorites/${listingId}`);
  }

  async removeFavorite(listingId: string): Promise<void> {
    return this.delete<void>(`/api/v1/favorites/${listingId}`);
  }

  async createBooking(data: {
    listingId?: string;
    listing_id?: string;
    startDate?: string;
    start_date?: string;
    endDate?: string;
    end_date?: string;
    units?: number;
    total?: number;
    message?: string;
    phone?: string;
    renterName?: string;
    renter_name?: string;
    kind?: string;
  }): Promise<any> {
    return this.post<any>("/api/v1/bookings", data);
  }

  async getRenterBookings(): Promise<any[]> {
    return this.get<any[]>("/api/v1/bookings/renter");
  }

  async getOwnerBookings(): Promise<any[]> {
    const list = await this.get<any[]>("/api/v1/bookings/owner");
    // The owner projection hides renter IDs; agreements require one, so fill them in.
    const missing = (list ?? []).filter((b) => b && !(b.renter_id ?? b.renterId)).map((b) => b.id).filter(Boolean);
    if (!missing.length) return list;
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data } = await supabase.from("bookings").select("id, renter_id").in("id", missing);
      const byId = new Map((data ?? []).map((r: any) => [r.id, r.renter_id]));
      return list.map((b) => (b.renter_id ?? b.renterId) || !byId.get(b.id) ? b : { ...b, renter_id: byId.get(b.id), renterId: byId.get(b.id) });
    } catch {
      return list;
    }
  }

  async getListingUnavailableDates(listingId: string): Promise<{ startDate: string; endDate: string }[]> {
    return this.get<{ startDate: string; endDate: string }[]>(`/api/v1/bookings/listing/${listingId}/unavailable-dates`);
  }

  async updateBookingStatus(id: string, update: { status: string; ownerNote?: string; owner_note?: string } | string, ownerNote?: string): Promise<any> {
    const payload = typeof update === "string" ? { status: update, ownerNote } : update;
    return this.patch<any>(`/api/v1/bookings/${id}/status`, payload);
  }

  async getAdminBookings(status?: string): Promise<any[]> {
    return this.get<any[]>("/api/v1/bookings/admin", status ? { params: { status } } : {});
  }

  async adminReviewBooking(id: string, action: "approve" | "reject", rejectionReason?: string): Promise<any> {
    return this.patch<any>(`/api/v1/bookings/${id}/admin-review`, { action, rejectionReason });
  }

  async ownerDecisionBooking(id: string, action: "accept" | "decline", declineReason?: string): Promise<any> {
    return this.patch<any>(`/api/v1/bookings/${id}/owner-decision`, { action, declineReason });
  }

  async submitBookingPayment(id: string, data: { method: string; reference?: string; tx_ref?: string; proofUrl?: string; proof_url?: string }): Promise<any> {
    return this.post<any>(`/api/v1/bookings/${id}/payment`, data);
  }

  async verifyBookingPayment(id: string, action: "verify" | "reject", notes?: string): Promise<any> {
    return this.patch<any>(`/api/v1/bookings/${id}/verify-payment`, { action, notes });
  }

  async getBookingMessages(bookingId: string): Promise<any[]> {
    return this.get<any[]>(`/api/v1/bookings/${bookingId}/messages`);
  }

  async sendBookingMessage(bookingId: string, message: string): Promise<any> {
    return this.post<any>(`/api/v1/bookings/${bookingId}/messages`, { message });
  }

  async getListingReviews(listingId: string): Promise<any[]> {
    return this.get<any[]>(`/api/v1/reviews/listing/${listingId}`);
  }

  async createReview(data: {
    bookingId?: string;
    booking_id?: string;
    listingId?: string;
    listing_id?: string;
    rating: number;
    comment?: string;
    reviewer_id?: string;
  }): Promise<any> {
    return this.post<any>("/api/v1/reviews", data);
  }

  async getRenterReports(): Promise<any[]> {
    return this.get<any[]>("/api/v1/reports/renter");
  }

  async createReport(data: {
    kind?: string;
    reason: string;
    details?: string;
    listingId?: string | null;
    listing_id?: string | null;
    bookingId?: string | null;
    booking_id?: string | null;
    reporter_id?: string;
  }): Promise<any> {
    return this.post<any>("/api/v1/reports", data);
  }

  async getRenterAgreements(): Promise<any[]> {
    return this.get<any[]>("/api/v1/agreements/renter");
  }

  async getOwnerAgreements(): Promise<any[]> {
    return this.get<any[]>("/api/v1/agreements/owner");
  }

  async getAgreementById(id: string): Promise<any> {
    return this.get<any>(`/api/v1/agreements/${id}`);
  }

  async createAgreement(data: {
    bookingId?: string;
    booking_id?: string;
    listingId?: string;
    listing_id?: string;
    renterId?: string;
    renter_id?: string;
    terms: string;
  }): Promise<any> {
    return this.post<any>("/api/v1/agreements", data);
  }

  async updateAgreement(id: string, data: { terms?: string; status?: string }): Promise<any> {
    return this.patch<any>(`/api/v1/agreements/${id}`, data);
  }

  async acceptAgreement(id: string): Promise<any> {
    return this.patch<any>(`/api/v1/agreements/${id}/accept`);
  }

  // --- Fayda Identity Verification ---
  async initiateFaydaVerification(): Promise<{ authorizationUrl: string; expiresAt: string }> {
    return this.post<{ authorizationUrl: string; expiresAt: string }>("/api/v1/auth/fayda/initiate");
  }

  async getFaydaStatus(): Promise<{
    verificationStatus: "not_verified" | "pending" | "verified" | "failed" | "revoked";
    verified: boolean;
    legalName?: string;
    verifiedAt?: string;
  }> {
    return this.get<{
      verificationStatus: "not_verified" | "pending" | "verified" | "failed" | "revoked";
      verified: boolean;
      legalName?: string;
      verifiedAt?: string;
    }>("/api/v1/auth/fayda/status");
  }

  // --- Phase 04: Chapa, Handover & Payout Settlement ---
  async initializeChapaPayment(bookingId: string, returnUrl?: string): Promise<{
    checkoutUrl: string;
    txRef: string;
    amount: string;
    currency: string;
    isSandbox: boolean;
  }> {
    return this.post("/api/v1/payments/chapa/initialize", {
      bookingId,
      returnUrl,
    });
  }

  async verifyChapaPayment(txRef: string): Promise<{
    txRef: string;
    status: string;
    bookingStatus: string;
    amount: string;
    paymentMethod: string;
  }> {
    return this.get(`/api/v1/payments/chapa/verify/${txRef}`);
  }

  async getHandoverPasscode(bookingId: string): Promise<{
    passcode: string;
    attempts_left: number;
  }> {
    return this.get(`/api/v1/bookings/${bookingId}/handover-passcode`);
  }

  async checkInHandover(bookingId: string, data: {
    passcode: string;
    odometerReading?: number;
    fuelLevelPercent?: number;
    conditionNotes: string;
    photoUrls: string[];
    checklistAnswers?: Record<string, any>;
  }): Promise<any> {
    return this.post(`/api/v1/bookings/${bookingId}/handover/check-in`, data);
  }

  async checkOutHandover(bookingId: string, data: {
    odometerReading?: number;
    fuelLevelPercent?: number;
    conditionNotes: string;
    photoUrls: string[];
    damageReported?: boolean;
    damageDescription?: string;
    checklistAnswers?: Record<string, any>;
  }): Promise<any> {
    return this.post(`/api/v1/bookings/${bookingId}/handover/check-out`, data);
  }

  async getHandoverRecords(bookingId: string): Promise<any[]> {
    return this.get<any[]>(`/api/v1/bookings/${bookingId}/handover`);
  }

  async openDispute(bookingId: string, data: {
    reason: string;
    details: string;
    evidenceUrls?: string[];
  }): Promise<any> {
    return this.post(`/api/v1/bookings/${bookingId}/dispute`, data);
  }

  async resolveDispute(bookingId: string, data: {
    action: "resolve" | "dismiss";
    notes: string;
    payoutAction?: "release" | "hold";
    depositAction?: "refund" | "retain" | "partial";
  }): Promise<any> {
    return this.patch(`/api/v1/bookings/${bookingId}/resolve-dispute`, data);
  }

  async getOwnerPayoutMethods(): Promise<any[]> {
    return this.get<any[]>("/api/v1/owner/payout-methods");
  }

  async saveOwnerPayoutMethod(data: {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    payoutMethod?: "bank_transfer" | "telebirr" | "cbe_birr";
    isDefault?: boolean;
  }): Promise<any> {
    return this.post("/api/v1/owner/payout-methods", data);
  }

  async getOwnerPayouts(): Promise<any[]> {
    return this.get<any[]>("/api/v1/owner/payouts");
  }

  async getAdminPayouts(status?: string): Promise<any[]> {
    return this.get<any[]>("/api/v1/admin/payouts", status ? { params: { status } } : {});
  }

  async disbursePayout(payoutId: string): Promise<any> {
    return this.post(`/api/v1/admin/payouts/${payoutId}/disburse`);
  }

  async approveHandoverPayout(bookingId: string): Promise<any> {
    return this.post(`/api/v1/admin/bookings/${bookingId}/approve-handover`);
  }
}

export const api = new ApiClient();
