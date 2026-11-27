import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFavorites } from "./favorites";

const mocks = vi.hoisted(() => ({
  userId: null as string | null,
  navigate: vi.fn(),
  info: vi.fn(),
  getFavorites: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ userId: mocks.userId }) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("sonner", () => ({ toast: { info: mocks.info, success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api-client", () => ({ api: mocks }));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.userId = null;
  mocks.getFavorites.mockResolvedValue([]);
  mocks.addFavorite.mockResolvedValue(undefined);
  mocks.removeFavorite.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("PUB-04: account-only favorites", () => {
  it("does not save a listing for an unsigned user", async () => {
    const { result } = renderHook(() => useFavorites(), { wrapper });
    await act(async () => { await result.current.toggle("rental-1"); });
    expect(result.current.has("rental-1")).toBe(false);
    expect(localStorage.getItem("faydarent:favorites")).toBeNull();
    expect(mocks.addFavorite).not.toHaveBeenCalled();
    expect(mocks.removeFavorite).not.toHaveBeenCalled();
    const action = mocks.info.mock.calls[0]?.[1]?.action;
    expect(action).toBeDefined();
    action?.onClick();
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/signin" });
  });

  it("does not expose legacy local favorites when signed out", () => {
    localStorage.setItem("faydarent:favorites", JSON.stringify(["rental-1"]));
    const { result } = renderHook(() => useFavorites(), { wrapper });
    expect(result.current.ids).toEqual([]);
    expect(mocks.getFavorites).not.toHaveBeenCalled();
  });

  it("saves to the account and reads back the saved listing after sign-in", async () => {
    mocks.userId = "signed-in-renter";
    mocks.addFavorite.mockImplementation(async () => { mocks.getFavorites.mockResolvedValue(["rental-1"]); });
    const { result } = renderHook(() => useFavorites(), { wrapper });
    await waitFor(() => expect(mocks.getFavorites).toHaveBeenCalled());
    await act(async () => { await result.current.toggle("rental-1"); });
    expect(mocks.addFavorite).toHaveBeenCalledWith("rental-1");
    await waitFor(() => expect(result.current.has("rental-1")).toBe(true));
  });

  it("removes an existing account favorite", async () => {
    mocks.userId = "signed-in-renter";
    mocks.getFavorites.mockResolvedValue(["rental-1"]);
    mocks.removeFavorite.mockImplementation(async () => { mocks.getFavorites.mockResolvedValue([]); });
    const { result } = renderHook(() => useFavorites(), { wrapper });
    await waitFor(() => expect(result.current.has("rental-1")).toBe(true));
    await act(async () => { await result.current.toggle("rental-1"); });
    expect(mocks.removeFavorite).toHaveBeenCalledWith("rental-1");
    await waitFor(() => expect(result.current.has("rental-1")).toBe(false));
  });
});