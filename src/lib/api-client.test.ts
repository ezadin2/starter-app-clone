import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiClient, ApiClientError, getApiBaseUrl } from "./api-client";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
    },
  },
}));

describe("ApiClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the local NestJS API for a local frontend", () => {
    expect(getApiBaseUrl({ hostname: "localhost", origin: "http://localhost:8080" })).toBe("http://localhost:3000");
  });

  it("uses the same-origin hosted API proxy for a preview frontend", () => {
    expect(getApiBaseUrl({ hostname: "id-preview.example.lovable.app", origin: "https://id-preview.example.lovable.app" }))
      .toBe("https://id-preview.example.lovable.app/api/backend");
  });

  it("uses the hosted NestJS API directly during SSR", () => {
    expect(getApiBaseUrl(null)).toBe("https://myre-app-starter.onrender.com");
  });

  it("attaches Authorization header when session token exists", async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { access_token: "mock-jwt-token" } as any },
      error: null,
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue([{ id: "1" }]),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ApiClient("http://localhost:3000");
    await client.get("/api/v1/listings");

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3000/api/v1/listings",
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );

    const calledHeaders: Headers = (mockFetch.mock.calls[0]?.[1] as any)?.headers;
    expect(calledHeaders.get("Authorization")).toBe("Bearer mock-jwt-token");
    expect(calledHeaders.get("Accept")).toBe("application/json");
  });

  it("skips auth header when skipAuth is true", async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { access_token: "mock-jwt-token" } as any },
      error: null,
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ status: "ok" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ApiClient("http://localhost:3000");
    await client.health();

    const calledHeaders: Headers = (mockFetch.mock.calls[0]?.[1] as any)?.headers;
    expect(calledHeaders.get("Authorization")).toBeNull();
  });

  it("appends query parameters cleanly", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue([]),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ApiClient("http://localhost:3000");
    await client.getListings({ kind: "property", minPrice: 5000, empty: "" });

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3000/api/v1/listings?kind=property&minPrice=5000",
      expect.anything(),
    );
  });

  it("throws ApiClientError with 404 status and error message", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: vi.fn().mockResolvedValue({ message: "Listing with ID '123' not found" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ApiClient("http://localhost:3000");
    try {
      await client.getListingById("123");
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(404);
      expect(apiErr.isNotFound()).toBe(true);
      expect(apiErr.message).toBe("Listing with ID '123' not found");
    }
  });

  it("throws ApiClientError with 401 status for unauthorized requests", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: vi.fn().mockResolvedValue({ message: "Invalid or expired token" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ApiClient("http://localhost:3000");
    try {
      await client.get("/api/v1/protected");
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(401);
      expect(apiErr.isUnauthorized()).toBe(true);
    }
  });
});
